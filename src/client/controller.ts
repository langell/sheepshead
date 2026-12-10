'use client';
// A TableController is what the table UI talks to. Local (vs computer) and online rooms both implement it.
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Action, BotLevel, GameState, RuleSet, SEATS, act, botAction, callLastRound, cancelLastRound, newGame, nextHand, viewFor, SeatView,
} from '@/engine';
import type { ChatMessage, ClientCommand, PlayerInfo, RoomSnapshot } from '@/shared/protocol';
import { PUSH_PREF, getSubscription, sendSubscription } from './push';
import { getAvatar } from './avatar';

export interface TableController {
  mode: 'local' | 'online';
  code?: string;
  status: 'lobby' | 'playing' | 'loading' | 'error';
  view: SeatView | null;
  players: PlayerInfo[];
  chat: ChatMessage[];
  mySeat: number;
  /** Joined mid-hand: watching until the next deal. */
  waiting?: boolean;
  rules: RuleSet | null;
  nextHandAt: number | null;
  error: string | null;
  isHost: boolean;
  act(a: Action): void;
  say(text: string, emote?: boolean): void;
  nextHand(): void;
  start?(): void;
  leave?(): void;
  /** Host only: call or cancel the last round. */
  lastRound?(on: boolean): void;
  /** Seats that have tapped Deal the next hand. */
  readySeats: number[];
  /** Local-clock time the current turn's clock runs out, if there is one. */
  turnDeadline: number | null;
  locked: boolean;
  /** People who declined the invite (online tables). */
  declined?: string[];
  /** Host only. */
  kick?(seat: number): void;
  lock?(on: boolean): void;
  rematch?(): void;
  /** Practice only: what the computer would do in your seat. */
  hint?(): Action | null;
  /** Change my picture (preset id, photo data URL, or '' for my initial). */
  setAvatar?(v: string): void;
}

const rnd = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
const BOT_NAMES = ['Ole', 'Lena', 'Sven', 'Inga'];

// ---------------------------------------------------------------- local game vs bots

export function useLocalGame(rules: RuleSet, name: string, level: BotLevel = 'normal'): TableController {
  const [game, setGame] = useState<GameState>(() =>
    newGame(rules, [{ name, bot: false }, ...BOT_NAMES.map((n) => ({ name: n, bot: true }))], rnd, Math.floor(rnd() * SEATS)));
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [myAvatar, setMyAvatar] = useState('');
  useEffect(() => { setMyAvatar(getAvatar()); }, []);

  // Bots move on a timer so you can follow along; pause briefly after each trick.
  useEffect(() => {
    const h = game.hand;
    if (h.phase === 'done' || h.turn === 0) return;
    const trickJustEnded = h.phase === 'playing' && h.current?.plays.length === 0 && h.tricks.length > 0;
    const id = setTimeout(() => setGame((g) => (g.hand.turn === h.turn ? act(g, h.turn!, botAction(viewFor(g, h.turn!), level)) : g)),
      trickJustEnded ? 1500 : 750);
    return () => clearTimeout(id);
  }, [game]);

  const players: PlayerInfo[] = game.seats.map((s, i) => ({ seat: i, name: s.name, bot: s.bot, away: false, host: i === 0, avatar: i === 0 && myAvatar ? myAvatar : undefined }));
  return {
    mode: 'local', status: 'playing', view: viewFor(game, 0), players, chat, mySeat: 0, rules, nextHandAt: null, error, isHost: true,
    readySeats: [], turnDeadline: null, locked: false,
    setAvatar: (v) => setMyAvatar(v),
    rematch: () => setGame((g) => (g.over ? newGame(rules, g.seats, rnd, Math.floor(rnd() * SEATS)) : g)),
    hint: () => { const v = viewFor(game, 0); return v.turn === 0 && v.phase !== 'done' ? botAction(v) : null; },
    act: (a) => {
      try { setGame(act(game, 0, a)); setError(null); } catch (e) { setError((e as Error).message); }
    },
    say: (text, emote) => setChat((c) => [...c.slice(-40), { id: Date.now(), seat: 0, name, text, emote, at: Date.now() }]),
    nextHand: () => setGame((g) => (g.hand.phase === 'done' && !g.over ? nextHand(g, rnd) : g)),
    lastRound: (on) => setGame((g) => (on ? callLastRound(g) : cancelLastRound(g))),
  };
}

// ---------------------------------------------------------------- online room (polling)

export const tokenKey = (code: string) => `ss:room:${code.toUpperCase()}`;

/**
 * Polls the room. Vercel functions can't hold WebSockets, so the client polls (~1s while it's
 * someone's turn). Swap this hook for Ably/Pusher later without touching the UI.
 */
export function useOnlineRoom(code: string): TableController {
  const [snap, setSnap] = useState<RoomSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fatal, setFatal] = useState(false);
  const offset = useRef(0); // serverNow - local now
  const token = useRef<string>('');
  const inflight = useRef(false);

  useEffect(() => { token.current = localStorage.getItem(tokenKey(code)) ?? ''; }, [code]);

  const call = useCallback(async (method: 'GET' | 'POST', body?: ClientCommand) => {
    const res = await fetch(`/api/rooms/${code}`, {
      method, headers: { 'content-type': 'application/json', 'x-seat-token': token.current, 'x-visible': document.hidden ? '0' : '1' },
      body: body ? JSON.stringify(body) : undefined, cache: 'no-store',
    });
    const data = await res.json();
    if (!res.ok) {
      if (res.status === 403 || res.status === 404) setFatal(true);
      if (res.status === 403 && /not seated/.test(data.error ?? '')) throw new Error('You’re no longer seated at this table. The host may have removed you.');
      throw new Error(data.error ?? 'Request failed');
    }
    if (typeof data.serverNow === 'number') offset.current = data.serverNow - Date.now();
    if (typeof data.version === 'number') setSnap((prev) => (prev && prev.version > data.version ? prev : data));
    return data as RoomSnapshot;
  }, [code]);

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const loop = async () => {
      if (stop) return;
      if (!inflight.current && !document.hidden) {
        inflight.current = true;
        try { await call('GET'); setError(null); } catch (e) { setError((e as Error).message); }
        inflight.current = false;
      }
      if (!fatal) timer = setTimeout(loop, document.hidden ? 5000 : 1000);
    };
    loop();
    const onVis = () => {
      if (!document.hidden) { clearTimeout(timer); loop(); return; }
      // Tell the server we went to the background, so it can send a turn alert instead.
      fetch(`/api/rooms/${code}`, { headers: { 'x-seat-token': token.current, 'x-visible': '0' }, keepalive: true, cache: 'no-store' }).catch(() => {});
    };
    document.addEventListener('visibilitychange', onVis);
    return () => { stop = true; clearTimeout(timer); document.removeEventListener('visibilitychange', onVis); };
  }, [call, fatal, code]);

  // If turn alerts are on, register this device for this table too.
  useEffect(() => {
    if (localStorage.getItem(PUSH_PREF) !== '1') return;
    const tok = localStorage.getItem(tokenKey(code)) ?? '';
    getSubscription(false).then((sub) => { if (sub && tok) sendSubscription(code, tok, sub); }).catch(() => {});
  }, [code]);

  const send = (c: ClientCommand) => call('POST', c).then(() => setError(null), (e) => setError((e as Error).message));

  const mySeat = snap?.mySeat ?? 0;
  return {
    mode: 'online', code,
    status: fatal ? 'error' : !snap ? 'loading' : snap.status,
    view: snap?.view ?? null, players: snap?.players ?? [], chat: snap?.chat ?? [], mySeat, waiting: !!snap?.waiting,
    rules: snap?.rules ?? null, nextHandAt: snap?.nextHandAt ? snap.nextHandAt - offset.current : null, error,
    isHost: !!snap?.players[mySeat]?.host,
    act: (a) => { send({ kind: 'action', action: a }); },
    say: (text, emote) => { send({ kind: 'chat', text, emote }); },
    nextHand: () => { send({ kind: 'nextHand' }); },
    start: () => { send({ kind: 'start' }); },
    lastRound: (on) => { send({ kind: 'lastRound', on }); },
    kick: (seat) => { send({ kind: 'kick', seat }); },
    setAvatar: (v) => { send({ kind: 'avatar', avatar: v || null }); },
    lock: (on) => { setSnap((x) => (x ? { ...x, locked: on } : x)); send({ kind: 'lock', on }); },
    rematch: () => { send({ kind: 'rematch' }); },
    readySeats: snap?.readySeats ?? [],
    turnDeadline: snap?.turnDeadline ? snap.turnDeadline - offset.current : null,
    locked: !!snap?.locked,
    declined: snap?.declined ?? [],
    leave: () => { send({ kind: 'leave' }).finally(() => localStorage.removeItem(tokenKey(code))); },
  };
}
