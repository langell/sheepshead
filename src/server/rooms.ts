// Server-authoritative rooms. Serverless-friendly: there is no game loop — every request "ticks" the
// room, which lets bots (and bots covering for away players) take their turn when it is due.
import {
  Action, GameState, RuleSet, DEFAULT_RULES, SEATS, act, botAction, callLastRound, cancelLastRound, newGame, nextHand, viewFor,
} from '@/engine';
import { avatarById, type ChatMessage, type ClientCommand, type PlayerInfo, type PushSubscriptionJSONLike, type RoomSnapshot } from '@/shared/protocol';
import { store } from './store';
import { sendPushes, type PushJob } from './push';

export interface PlayerSlot {
  name: string; token: string; bot: boolean; lastSeen: number;
  /** App is in the background (reported by the client). */
  hidden?: boolean;
  push?: PushSubscriptionJSONLike | null;
  /** Last turn we sent a push for, so each turn alerts once. */
  notifiedKey?: string;
  /** Preset avatar id, or an uploaded photo (small JPEG data URL) with its hash. */
  avatar?: string | null;
  photo?: string | null;
  photoHash?: string | null;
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
  /** People who joined mid-hand: they take over a bot seat when the next hand is dealt. */
  waiting?: WaitingPlayer[];
  /** Host has locked the table to new players. */
  locked?: boolean;
  /** Seat whose turn ran out on the clock (so it's announced once). */
  timedOutKey?: string;
  /** Names of people who declined the invite (most recent last). */
  declined?: string[];
}

export interface WaitingPlayer { seat: number; name: string; token: string; lastSeen: number; push?: PushSubscriptionJSONLike | null; avatar?: string | null; photo?: string | null; photoHash?: string | null }

/** Max size of an uploaded avatar (base64 data URL). The phone shrinks photos to ~128px first. */
const MAX_PHOTO = 40_000;

function hashText(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16);
}

/** Validate an avatar from the client: a known preset, a small JPEG/PNG/WebP photo, or nothing. */
export function parseAvatar(a: unknown): { avatar: string | null; photo: string | null; photoHash: string | null } {
  if (typeof a !== 'string' || !a) return { avatar: null, photo: null, photoHash: null };
  if (avatarById(a)) return { avatar: a, photo: null, photoHash: null };
  if (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(a)) {
    if (a.length > MAX_PHOTO) throw new RoomError('That picture is too large', 413);
    return { avatar: null, photo: a, photoHash: hashText(a) };
  }
  return { avatar: null, photo: null, photoHash: null };
}

export const AWAY_AFTER_MS = 20_000;
/** A player with turn alerts on gets this long to come back before a bot plays for them. */
const NOTIFIED_GRACE_MS = 60_000;
const BOT_MOVE_MS = 850;
const AFTER_TRICK_MS = 1_700;
/** If not everyone taps Deal, the next hand deals anyway after this long. */
const AUTO_NEXT_HAND_MS = 60_000;
const TURN_CHOICES = [0, 30, 45, 60, 90];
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
    noPick: r?.noPick === 'doublers' ? 'doublers' : 'leaster',
    turnSeconds: TURN_CHOICES.includes(Number(r?.turnSeconds)) ? Number(r?.turnSeconds) : 45,
  };
}

// ---------------------------------------------------------------- public API

export async function createRoom(name: string, rules?: Partial<RuleSet>, avatar?: unknown) {
  const now = Date.now();
  const t = token();
  const av = parseAvatar(avatar);
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = newCode();
    const state: RoomState = {
      code, createdAt: now, rules: sanitizeRules(rules), status: 'lobby', hostToken: t,
      players: [{ name: cleanName(name), token: t, bot: false, lastSeen: now, ...av }, null, null, null, null],
      game: null, chat: [], chatSeq: 0, nextAutoAt: 0, handDoneAt: null, nextReady: [],
    };
    if (await store().create(code, state)) return { code, token: t, seat: 0 };
  }
  throw new RoomError('Could not allocate a room code, try again', 503);
}

/** Someone opened the invite and said they can't make it: tell the table. */
export async function declineInvite(codeIn: string, name: unknown) {
  const nm = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Someone';
  await mutate(codeIn.toUpperCase(), (s, now) => {
    s.declined = [...(s.declined ?? []).filter((n) => n !== nm), nm].slice(-10);
    s.chat.push({ id: ++s.chatSeq, seat: -1, name: nm, text: 'can’t make it this time', at: now });
    if (s.chat.length > CHAT_KEEP) s.chat = s.chat.slice(-CHAT_KEEP);
  });
  const row = await store().get(codeIn.toUpperCase());
  const host = row?.state.players.find((p) => p && !p.bot && p.token === row.state.hostToken);
  return { ok: true, host: host?.name ?? null };
}

/** Public, token-free summary for the invite screen. */
export async function roomInfo(codeIn: string) {
  const code = codeIn.toUpperCase();
  const row = await store().get(code);
  if (!row) throw new RoomError('Room not found', 404);
  const s = row.state;
  const host = s.players.find((p) => p && !p.bot && p.token === s.hostToken);
  const humans = s.players.filter((p) => p && !p.bot).map((p) => p!.name);
  const people = s.players.map((p, i) => (p && !p.bot ? { seat: i, name: p.name, avatar: avatarKey(p) } : null)).filter(Boolean);
  const waitingSeats = new Set((s.waiting ?? []).map((w) => w.seat));
  const open = s.status === 'lobby'
    ? s.players.filter((p) => p === null).length
    : s.players.filter((p, i) => p?.bot && !waitingSeats.has(i)).length;
  return {
    code, status: s.status, rules: s.rules, host: host?.name ?? null, players: humans, people,
    openSeats: open, handInProgress: !!s.game && s.game.hand.phase !== 'done', over: !!s.game?.over, locked: !!s.locked,
  };
}

export async function joinRoom(codeIn: string, name: string, existing?: string, rejoinOnly = false, avatar?: unknown) {
  const code = codeIn.toUpperCase();
  let result: { token: string; seat: number } | null = null;
  await mutate(code, (s, now) => {
    if (existing) {
      const seat = s.players.findIndex((p) => p && !p.bot && p.token === existing);
      if (seat >= 0) { s.players[seat]!.lastSeen = now; result = { token: existing, seat }; return; }
      const w = (s.waiting ?? []).find((x) => x.token === existing);
      if (w) { w.lastSeen = now; result = { token: existing, seat: w.seat }; return; }
    }
    // A stale saved seat must never quietly create a new one: the player has to say who they are.
    if (rejoinOnly) throw new RoomError('Your seat at this table is gone', 404);
    if (s.locked) throw new RoomError('The host has locked this table', 423);
    if (!String(name ?? '').trim()) throw new RoomError('Enter your name to take a seat', 400);
    if (s.game?.over) throw new RoomError('This match is over', 409);
    const t = token();
    const nm = cleanName(name);
    const av = parseAvatar(avatar);
    if (s.status === 'lobby') {
      const seat = s.players.findIndex((p) => p === null);
      if (seat < 0) throw new RoomError('This table is full', 409);
      s.players[seat] = { name: nm, token: t, bot: false, lastSeen: now, ...av };
      pushChat(s, seat, `${nm} joined`, now, true);
      result = { token: t, seat };
      return;
    }
    // In play: claim a computer player's seat. Mid-hand, the computer finishes the hand first.
    const taken = new Set((s.waiting ?? []).map((w) => w.seat));
    const seat = s.players.findIndex((p, i) => p?.bot && !taken.has(i));
    if (seat < 0) throw new RoomError('This table is full', 409);
    if (s.game!.hand.phase === 'done') {
      seatPlayer(s, { seat, name: nm, token: t, lastSeen: now, ...av }, now);
    } else {
      s.waiting = [...(s.waiting ?? []), { seat, name: nm, token: t, lastSeen: now, ...av }];
      pushChat(s, seat, `${nm} joined and takes ${s.players[seat]!.name}’s seat next hand`, now, true, nm);
    }
    result = { token: t, seat };
  });
  return { code, ...result! };
}

export async function getSnapshot(code: string, tok: string, visible = true): Promise<RoomSnapshot> {
  const { state, version } = await mutate(code.toUpperCase(), (s, now) => { touch(s, tok, now, visible); }, { lazy: true });
  return snapshot(state, version, seatOf(state, tok), tok);
}

export async function command(code: string, tok: string, cmd: Exclude<ClientCommand, { kind: 'leave' }>, visible?: boolean): Promise<RoomSnapshot>;
export async function command(code: string, tok: string, cmd: ClientCommand, visible?: boolean): Promise<RoomSnapshot | { left: true }>;
export async function command(code: string, tok: string, cmd: ClientCommand, visible = true): Promise<RoomSnapshot | { left: true }> {
  const { state, version } = await mutate(code.toUpperCase(), (s, now) => {
    const seat = touch(s, tok, now, visible);
    const w = waitingOf(s, tok);
    if (w) {
      if (cmd.kind === 'chat') { const text = String(cmd.text ?? '').trim().slice(0, 200); if (text) pushChat(s, seat, text, now, !!cmd.emote, w.name); return; }
      if (cmd.kind === 'push') { w.push = validSub(cmd.subscription); return; }
      if (cmd.kind === 'avatar') { Object.assign(w, parseAvatar(cmd.avatar)); return; }
      if (cmd.kind === 'leave') { s.waiting = (s.waiting ?? []).filter((x) => x !== w); pushChat(s, seat, `${w.name} left`, now, true, w.name); return; }
      if (cmd.kind === 'action') throw new RoomError('You’ll start playing when the next hand is dealt', 409);
      return;
    }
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
      case 'lastRound': {
        if (s.hostToken !== tok) throw new RoomError('Only the host can call the last round', 403);
        if (!s.game) return;
        s.game = cmd.on ? callLastRound(s.game) : cancelLastRound(s.game);
        pushChat(s, seat, cmd.on ? 'Last round called' : 'Last round cancelled', now, true);
        return;
      }
      case 'kick': {
        if (s.hostToken !== tok) throw new RoomError('Only the host can remove players', 403);
        const target = Number(cmd.seat);
        if (!(target >= 0 && target < SEATS) || target === seat) return;
        const w = (s.waiting ?? []).find((x) => x.seat === target);
        if (w) { s.waiting = (s.waiting ?? []).filter((x) => x !== w); pushChat(s, target, `${w.name} was removed`, now, true, w.name); }
        const p = s.players[target];
        if (p && !p.bot) {
          pushChat(s, target, `${p.name} was removed`, now, true);
          if (s.status === 'lobby') s.players[target] = null;
          else {
            s.players[target] = { name: BOT_NAMES[target], token: '', bot: true, lastSeen: 0 };
            s.game = { ...s.game!, seats: s.game!.seats.map((x, i) => (i === target ? { name: BOT_NAMES[target], bot: true } : x)) };
          }
        }
        return;
      }
      case 'lock': {
        if (s.hostToken !== tok) throw new RoomError('Only the host can lock the table', 403);
        s.locked = !!cmd.on;
        pushChat(s, seat, cmd.on ? 'Table locked' : 'Table unlocked', now, true);
        return;
      }
      case 'rematch': {
        if (s.hostToken !== tok) throw new RoomError('Only the host can start a rematch', 403);
        if (!s.game?.over) return;
        for (const w of [...(s.waiting ?? [])]) seatPlayer(s, w, now);
        s.game = newGame(s.rules, s.players.map((p) => ({ name: p!.name, bot: p!.bot })), rnd, Math.floor(rnd() * SEATS));
        s.handDoneAt = null; s.nextReady = []; s.nextAutoAt = now + BOT_MOVE_MS; s.turnSince = now;
        pushChat(s, seat, 'Rematch! Fresh scores.', now, true);
        return;
      }
      case 'nextHand': {
        if (!s.game || s.game.hand.phase !== 'done') return;
        if (!s.nextReady.includes(seat)) s.nextReady.push(seat);
        return;
      }
      case 'avatar': {
        Object.assign(s.players[seat]!, parseAvatar(cmd.avatar));
        return;
      }
      case 'push': {
        s.players[seat]!.push = validSub(cmd.subscription);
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
  if (cmd.kind === 'leave') return { left: true };
  return snapshot(state, version, seatOf(state, tok), tok);
}

// ---------------------------------------------------------------- internals

function validSub(sub: PushSubscriptionJSONLike | null | undefined): PushSubscriptionJSONLike | null {
  const ok = sub && typeof sub.endpoint === 'string' && sub.endpoint.startsWith('https://') && sub.keys?.p256dh && sub.keys?.auth;
  return ok ? { endpoint: sub.endpoint, keys: { p256dh: String(sub.keys.p256dh), auth: String(sub.keys.auth) } } : null;
}

const waitingOf = (s: RoomState, tok: string) => (tok ? (s.waiting ?? []).find((w) => w.token === tok) : undefined);

function seatOf(s: RoomState, tok: string) {
  const seat = s.players.findIndex((p) => p && !p.bot && p.token === tok);
  if (seat >= 0) return seat;
  const w = waitingOf(s, tok);
  if (w) return w.seat;
  throw new RoomError('You are not seated at this table', 403);
}

function touch(s: RoomState, tok: string, now: number, visible = true) {
  const w = waitingOf(s, tok);
  if (w) { w.lastSeen = now; return w.seat; }
  const seat = seatOf(s, tok);
  s.players[seat]!.lastSeen = now;
  s.players[seat]!.hidden = !visible;
  return seat;
}

/** A waiting player takes over their bot seat (between hands). */
function seatPlayer(s: RoomState, w: WaitingPlayer, now: number) {
  s.players[w.seat] = { name: w.name, token: w.token, bot: false, lastSeen: w.lastSeen, push: w.push ?? null, avatar: w.avatar ?? null, photo: w.photo ?? null, photoHash: w.photoHash ?? null };
  if (s.game) s.game = { ...s.game, seats: s.game.seats.map((x, i) => (i === w.seat ? { name: w.name, bot: false } : x)) };
  s.waiting = (s.waiting ?? []).filter((x) => x.token !== w.token);
  pushChat(s, w.seat, `${w.name} sat down`, now, true);
}

function pushChat(s: RoomState, seat: number, text: string, now: number, emote: boolean, nameOverride?: string) {
  s.chat.push({ id: ++s.chatSeq, seat, name: nameOverride ?? s.players[seat]?.name ?? '', text, emote, at: now });
  if (s.chat.length > CHAT_KEEP) s.chat = s.chat.slice(-CHAT_KEEP);
}

const turnLimitMs = (s: RoomState) => (s.rules.turnSeconds ?? 45) * 1000;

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
    if (s.waiting?.length) { for (const w of [...s.waiting]) seatPlayer(s, w, now); return true; }
    if (s.game.over) return false;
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
  const elapsed = now - (s.turnSince ?? 0);
  const coverAway = isAway(p, now) && elapsed >= grace;
  const limit = turnLimitMs(s);
  const outOfTime = !!p && !p.bot && limit > 0 && elapsed >= Math.max(limit, isAway(p, now) ? grace : 0);
  if (!(p?.bot || coverAway || outOfTime) || now < s.nextAutoAt) return false;
  if (outOfTime && !coverAway) pushChat(s, seat, `${p!.name} ran out of time, so the computer played for them`, now, true);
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

function snapshot(s: RoomState, version: number, seat: number, tok = ''): RoomSnapshot {
  const now = Date.now();
  const players: PlayerInfo[] = s.players.map((p, i) => ({
    seat: i, name: p?.name ?? '', bot: !p || p.bot, away: isAway(p, now), host: !!p && p.token === s.hostToken,
    joining: (s.waiting ?? []).find((w) => w.seat === i)?.name,
    avatar: avatarKey(p),
  }));
  return {
    code: s.code, version, status: s.status, rules: s.rules, mySeat: seat, players, chat: s.chat,
    waiting: !!waitingOf(s, tok),
    view: s.game ? (waitingOf(s, tok) ? watcherView(s.game, seat) : viewFor(s.game, seat)) : null,
    nextHandAt: s.handDoneAt !== null && !s.game?.over ? s.handDoneAt + AUTO_NEXT_HAND_MS : null,
    readySeats: s.nextReady,
    declined: s.declined ?? [],
    turnDeadline: turnDeadline(s),
    locked: !!s.locked,
    serverNow: now,
  };
}

const avatarKey = (p: { bot?: boolean; avatar?: string | null; photoHash?: string | null } | null | undefined) =>
  !p || p.bot ? undefined : p.photoHash ? `photo:${p.photoHash}` : p.avatar ? `p:${p.avatar}` : undefined;

/** The uploaded photo for a seat (the table code is the access key, like the invite link). */
export async function seatPhoto(codeIn: string, seat: number) {
  const row = await store().get(codeIn.toUpperCase());
  if (!row) throw new RoomError('Room not found', 404);
  const p = row.state.players[seat];
  const photo = p && !p.bot ? p.photo : (row.state.waiting ?? []).find((w) => w.seat === seat)?.photo;
  if (!photo) throw new RoomError('No picture', 404);
  const [meta, b64] = photo.split(',');
  return { type: meta.slice(5, meta.indexOf(';')), bytes: Buffer.from(b64, 'base64') };
}

function turnDeadline(s: RoomState): number | null {
  const h = s.game?.hand;
  if (s.status !== 'playing' || !h || h.phase === 'done' || h.turn === null) return null;
  const p = s.players[h.turn];
  const limit = turnLimitMs(s);
  if (!p || p.bot || limit <= 0) return null;
  return (s.turnSince ?? 0) + limit;
}

/** Delete tables nobody has touched for a while (run nightly). */
export async function cleanupRooms(maxIdleMs = 7 * 24 * 3600 * 1000) {
  return store().cleanup(maxIdleMs);
}

/** What a mid-hand joiner sees: the table, but none of the seat's private information. */
function watcherView(g: GameState, seat: number) {
  const v = viewFor(g, seat);
  const revealed = v.partnerRevealed || v.call?.kind === 'alone' || v.phase === 'done';
  return {
    ...v, myHand: [], myUnder: null, legal: [], calls: [], canCrack: false, canRecrack: false,
    iAmPartner: false, bury: v.phase === 'done' ? v.bury : null, partner: revealed ? v.partner : null,
  };
}

export const __test = { tick };
