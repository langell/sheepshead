// Server-authoritative rooms. Serverless-friendly: there is no game loop — every request "ticks" the
// room, which lets bots (and bots covering for away players) take their turn when it is due.
import {
  Action, GameState, RuleSet, DEFAULT_RULES, SEATS, act, botAction, newGame, nextHand, viewFor,
} from '@/engine';
import type { ChatMessage, ClientCommand, PlayerInfo, PushSubscriptionJSONLike, RoomSnapshot } from '@/shared/protocol';
import { store } from './store';
import { sendPushes, type PushJob } from './push';

export interface PlayerSlot {
  name: string; token: string; bot: boolean; lastSeen: number;
  /** App is in the background (reported by the client). */
  hidden?: boolean;
  push?: PushSubscriptionJSONLike | null;
  /** Last turn we sent a push for, so each turn alerts once. */
  notifiedKey?: string;
}

export interface RoomState {
  code: string;
  createdAt: number;
  rules: RuleSet;
  status: 'lobby' | 'playing';
  hostToken: string;
  players: (PlayerSlot | null)[];
  game: GameState | null;
  chat: ChatMessage[];
  chatSeq: number;
  /** Earliest time the next automatic (bot) move may happen — paces bots so humans can follow. */
  nextAutoAt: number;
  handDoneAt: number | null;
  nextReady: number[];
  /** When the current turn began (for the grace period before a bot covers a notified player). */
  turnSince?: number;
}

export const AWAY_AFTER_MS = 20_000;
/** A player with turn alerts on gets this long to come back before a bot plays for them. */
const NOTIFIED_GRACE_MS = 60_000;
const BOT_MOVE_MS = 850;
const AFTER_TRICK_MS = 1_700;
const AUTO_NEXT_HAND_MS = 25_000;
const CHAT_KEEP = 60;
const BOT_NAMES = ['Ole', 'Lena', 'Sven', 'Inga', 'Gus', 'Elsie'];

export class RoomError extends Error { constructor(msg: string, public status = 400) { super(msg); } }

const rnd = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
const token = () => Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(16).padStart(2, '0')).join('');
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const newCode = () => Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(rnd() * CODE_CHARS.length)]).join('');

const cleanName = (n: unknown) => String(n ?? '').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Player';

function sanitizeRules(r: Partial<RuleSet> | undefined): RuleSet {
  return {
    variant: r?.variant === 'ace' ? 'ace' : 'jack',
    centsPerPoint: Math.max(0, Math.min(500, Math.round(Number(r?.centsPerPoint ?? DEFAULT_RULES.centsPerPoint)))) || 0,
    cracking: r?.cracking ?? true,
    doubleOnBump: !!r?.doubleOnBump,
  };
}

// ---------------------------------------------------------------- public API

export async function createRoom(name: string, rules?: Partial<RuleSet>) {
  const now = Date.now();
  const t = token();
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = newCode();
    const state: RoomState = {
      code, createdAt: now, rules: sanitizeRules(rules), status: 'lobby', hostToken: t,
      players: [{ name: cleanName(name), token: t, bot: false, lastSeen: now }, null, null, null, null],
      game: null, chat: [], chatSeq: 0, nextAutoAt: 0, handDoneAt: null, nextReady: [],
    };
    if (await store().create(code, state)) return { code, token: t, seat: 0 };
  }
  throw new RoomError('Could not allocate a room code, try again', 503);
}

export async function joinRoom(codeIn: string, name: string, existing?: string) {
  const code = codeIn.toUpperCase();
  let result: { token: string; seat: number } | null = null;
  await mutate(code, (s, now) => {
    if (existing) {
      const seat = s.players.findIndex((p) => p && !p.bot && p.token === existing);
      if (seat >= 0) { s.players[seat]!.lastSeen = now; result = { token: existing, seat }; return; }
    }
    const t = token();
    // Lobby: first open seat. In play: take over a bot seat.
    let seat = s.players.findIndex((p) => p === null);
    if (s.status === 'playing') seat = s.players.findIndex((p) => p?.bot);
    if (seat < 0) throw new RoomError('This table is full', 409);
    s.players[seat] = { name: cleanName(name), token: t, bot: false, lastSeen: now };
    if (s.game) s.game = { ...s.game, seats: s.game.seats.map((x, i) => (i === seat ? { name: cleanName(name), bot: false } : x)) };
    pushChat(s, seat, `${cleanName(name)} joined`, now, true);
    result = { token: t, seat };
  });
  return { code, ...result! };
}

export async function getSnapshot(code: string, tok: string, visible = true): Promise<RoomSnapshot> {
  const { state, version } = await mutate(code.toUpperCase(), (s, now) => { touch(s, tok, now, visible); }, { lazy: true });
  return snapshot(state, version, seatOf(state, tok));
}

export async function command(code: string, tok: string, cmd: ClientCommand, visible = true): Promise<RoomSnapshot> {
  const { state, version } = await mutate(code.toUpperCase(), (s, now) => {
    const seat = touch(s, tok, now, visible);
    switch (cmd.kind) {
      case 'chat': {
        const text = String(cmd.text ?? '').trim().slice(0, 200);
        if (text) pushChat(s, seat, text, now, !!cmd.emote);
        return;
      }
      case 'start': {
        if (s.hostToken !== tok) throw new RoomError('Only the host can start', 403);
        if (s.status !== 'lobby') return;
        let b = 0;
        s.players = s.players.map((p) => p ?? { name: BOT_NAMES[b++ % BOT_NAMES.length], token: '', bot: true, lastSeen: 0 });
        s.game = newGame(s.rules, s.players.map((p) => ({ name: p!.name, bot: p!.bot })), rnd, Math.floor(rnd() * SEATS));
        s.status = 'playing';
        s.nextAutoAt = now + BOT_MOVE_MS;
        s.turnSince = now;
        return;
      }
      case 'action': {
        if (!s.game) throw new RoomError('Game has not started');
        s.game = act(s.game, seat, cmd.action as Action);
        afterMove(s, now);
        return;
      }
      case 'nextHand': {
        if (!s.game || s.game.hand.phase !== 'done') return;
        if (!s.nextReady.includes(seat)) s.nextReady.push(seat);
        return;
      }
      case 'push': {
        const sub = cmd.subscription;
        const ok = sub && typeof sub.endpoint === 'string' && sub.endpoint.startsWith('https://') && sub.keys?.p256dh && sub.keys?.auth;
        s.players[seat]!.push = ok ? { endpoint: sub.endpoint, keys: { p256dh: String(sub.keys.p256dh), auth: String(sub.keys.auth) } } : null;
        return;
      }
      case 'leave': {
        const p = s.players[seat]!;
        pushChat(s, seat, `${p.name} left`, now, true);
        if (s.status === 'lobby') s.players[seat] = null;
        else {
          s.players[seat] = { name: BOT_NAMES[seat], token: '', bot: true, lastSeen: 0 };
          s.game = { ...s.game!, seats: s.game!.seats.map((x, i) => (i === seat ? { name: BOT_NAMES[seat], bot: true } : x)) };
        }
        if (s.hostToken === tok) s.hostToken = s.players.find((x) => x && !x.bot)?.token ?? '';
        return;
      }
    }
  });
  return snapshot(state, version, seatOf(state, tok));
}

// ---------------------------------------------------------------- internals

function seatOf(s: RoomState, tok: string) {
  const seat = s.players.findIndex((p) => p && !p.bot && p.token === tok);
  if (seat < 0) throw new RoomError('You are not seated at this table', 403);
  return seat;
}

function touch(s: RoomState, tok: string, now: number, visible = true) {
  const seat = seatOf(s, tok);
  s.players[seat]!.lastSeen = now;
  s.players[seat]!.hidden = !visible;
  return seat;
}

function pushChat(s: RoomState, seat: number, text: string, now: number, emote: boolean) {
  s.chat.push({ id: ++s.chatSeq, seat, name: s.players[seat]?.name ?? '', text, emote, at: now });
  if (s.chat.length > CHAT_KEEP) s.chat = s.chat.slice(-CHAT_KEEP);
}

const isAway = (p: PlayerSlot | null, now: number) => !!p && !p.bot && now - p.lastSeen > AWAY_AFTER_MS;

function afterMove(s: RoomState, now: number) {
  const h = s.game!.hand;
  s.turnSince = now;
  const trickJustEnded = h.phase === 'playing' && h.current?.plays.length === 0 && h.tricks.length > 0;
  s.nextAutoAt = now + (trickJustEnded ? AFTER_TRICK_MS : BOT_MOVE_MS);
  if (h.phase === 'done' && s.handDoneAt === null) { s.handDoneAt = now; s.nextReady = []; }
}

/** Advance the room by at most one automatic move. Returns true if anything changed. */
function tick(s: RoomState, now: number): boolean {
  if (s.status !== 'playing' || !s.game) return false;
  const h = s.game.hand;
  if (h.phase === 'done') {
    const humans = s.players.map((p, i) => (p && !p.bot && !isAway(p, now) ? i : -1)).filter((i) => i >= 0);
    const allReady = humans.length > 0 && humans.every((i) => s.nextReady.includes(i));
    if (allReady || (s.handDoneAt !== null && now - s.handDoneAt > AUTO_NEXT_HAND_MS)) {
      s.game = nextHand(s.game, rnd);
      s.handDoneAt = null;
      s.nextReady = [];
      s.nextAutoAt = now + BOT_MOVE_MS;
      s.turnSince = now;
      return true;
    }
    return false;
  }
  const seat = h.turn!;
  const p = s.players[seat];
  const grace = p?.push ? NOTIFIED_GRACE_MS : 0;
  const coverAway = isAway(p, now) && now - (s.turnSince ?? 0) >= grace;
  if (!(p?.bot || coverAway) || now < s.nextAutoAt) return false;
  s.game = act(s.game, seat, botAction(viewFor(s.game, seat)));
  afterMove(s, now);
  return true;
}

async function mutate(code: string, fn: (s: RoomState, now: number) => void, opts: { lazy?: boolean } = {}) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const row = await store().get(code);
    if (!row) throw new RoomError('Room not found', 404);
    const s = row.state;
    const now = Date.now();
    const prevSeen = s.players.map((p) => p?.lastSeen ?? 0);
    const prevHidden = s.players.map((p) => !!p?.hidden);
    fn(s, now);
    const ticked = tick(s, now);
    const jobs = collectPushes(s, now);
    if (opts.lazy && !ticked && jobs.length === 0) {
      // Polls only need to persist presence occasionally; skip the write otherwise.
      const stale = s.players.some((p, i) => p && !p.bot && (p.lastSeen - prevSeen[i] > 5_000 || !!p.hidden !== prevHidden[i]));
      if (!stale) return { state: s, version: row.version };
    }
    if (await store().update(code, s, row.version)) {
      if (jobs.length) await sendPushes(jobs);
      return { state: s, version: row.version + 1 };
    }
  }
  throw new RoomError('The table is busy, try again', 409);
}

/** Turn alerts: the player whose turn it is gets one push if their app is in the background. */
function collectPushes(s: RoomState, now: number): PushJob[] {
  if (s.status !== 'playing' || !s.game) return [];
  const h = s.game.hand;
  if (h.phase === 'done' || h.turn === null) return [];
  const seat = h.turn;
  const p = s.players[seat];
  if (!p || p.bot || !p.push) return [];
  if (!(p.hidden || isAway(p, now))) return [];
  const key = `${s.game.handNo}:${h.phase}:${h.tricks.length}:${h.current?.plays.length ?? 0}`;
  if (p.notifiedKey === key) return [];
  p.notifiedKey = key;
  const what = { picking: 'pick or pass', calling: 'choose your partner', burying: 'bury', cracking: 'crack or pass', playing: 'play' }[h.phase];
  return [{
    subscription: p.push,
    payload: { title: 'Your turn at Sheepshead', body: `Table ${s.code}: time to ${what}.`, url: `/room/${s.code}`, tag: `turn-${s.code}` },
  }];
}

function snapshot(s: RoomState, version: number, seat: number): RoomSnapshot {
  const now = Date.now();
  const players: PlayerInfo[] = s.players.map((p, i) => ({
    seat: i, name: p?.name ?? '', bot: !p || p.bot, away: isAway(p, now), host: !!p && p.token === s.hostToken,
  }));
  return {
    code: s.code, version, status: s.status, rules: s.rules, mySeat: seat, players, chat: s.chat,
    view: s.game ? viewFor(s.game, seat) : null,
    nextHandAt: s.handDoneAt !== null ? s.handDoneAt + AUTO_NEXT_HAND_MS : null,
  };
}

export const __test = { tick };
