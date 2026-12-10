// Match-level state: seats, dealer rotation, running totals, and per-seat views that hide secrets.
import { Card, fullDeck } from './cards';
import {
  Action, Call, HandResult, HandState, RuleSet, SEATS, Trick, applyAction, dealHand, legalCalls, legalPlays, nextSeat,
} from './rules';

export type Random = () => number;

export function shuffle<T>(arr: T[], rnd: Random): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Small seeded PRNG (mulberry32) for tests and simulations. */
export function seeded(seed: number): Random {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Seat { name: string; bot: boolean }

export interface GameState {
  rules: RuleSet;
  seats: Seat[];
  handNo: number;
  hand: HandState;
  totals: number[];
  centsTotals: number[];
  history: HandResult[];
  /** Set when the last round is called: the match ends after this hand number. */
  endAfterHand?: number | null;
  /** The last round has been played; no more hands are dealt. */
  over?: boolean;
  /** Doublers: multiplier the next hand is dealt with. */
  carry?: number;
}

export function newGame(rules: RuleSet, seats: Seat[], rnd: Random, firstDealer = 0): GameState {
  if (seats.length !== SEATS) throw new Error('Sheepshead needs 5 seats');
  return {
    rules, seats, handNo: 1,
    hand: dealHand(shuffle(fullDeck(), rnd), firstDealer, rules),
    totals: Array(SEATS).fill(0), centsTotals: Array(SEATS).fill(0), history: [],
  };
}

export function act(g: GameState, seat: number, a: Action): GameState {
  const hand = applyAction(g.hand, seat, a);
  const next: GameState = { ...g, hand };
  if (hand.phase === 'done' && hand.result) {
    next.totals = g.totals.map((t, i) => t + hand.result!.score[i]);
    next.centsTotals = g.centsTotals.map((t, i) => t + hand.result!.cents[i]);
    next.history = [...g.history, hand.result];
    next.carry = hand.result.mode === 'doubler' ? hand.multiplier * 2 : 1;
    if (g.endAfterHand && g.handNo >= g.endAfterHand) next.over = true;
  }
  return next;
}

/**
 * Call the last round: play until every seat has dealt the same number of times
 * (a multiple of five hands), finishing the current hand at minimum.
 */
export function callLastRound(g: GameState): GameState {
  if (g.over) return g;
  const end = Math.ceil(g.handNo / SEATS) * SEATS;
  const next = { ...g, endAfterHand: end };
  if (g.hand.phase === 'done' && g.handNo >= end) next.over = true;
  return next;
}

export function cancelLastRound(g: GameState): GameState {
  return g.over ? g : { ...g, endAfterHand: null };
}

/** Hands still to be dealt after the current one, once the last round is called. */
export const handsLeft = (g: GameState) => (g.endAfterHand ? Math.max(0, g.endAfterHand - g.handNo) : null);

export function nextHand(g: GameState, rnd: Random): GameState {
  if (g.hand.phase !== 'done') throw new Error('Hand still in progress');
  if (g.over) throw new Error('The match is over');
  return { ...g, handNo: g.handNo + 1, hand: dealHand(shuffle(fullDeck(), rnd), nextSeat(g.hand.dealer), g.rules, g.carry ?? 1) };
}

// ---------------------------------------------------------------- views

export interface SeatView {
  seat: number;
  rules: RuleSet;
  seats: Seat[];
  handNo: number;
  dealer: number;
  mode: HandState['mode'];
  phase: HandState['phase'];
  turn: number | null;
  myHand: Card[];
  /** My face-down "under" card, if I'm the picker on an unknown call. */
  myUnder: Card | null;
  handCounts: number[];
  blindCount: number;
  /** Visible to the picker only (and everyone once the hand is over). */
  bury: Card[] | null;
  picker: number | null;
  passed: number[];
  call: Call | null;
  /** Revealed partner, or my own seat if I hold the partner card. Null when unknown. */
  partner: number | null;
  partnerRevealed: boolean;
  /** True if I am secretly the partner. */
  iAmPartner: boolean;
  hasUnder: boolean;
  crackedBy: number | null;
  recracked: boolean;
  multiplier: number;
  current: Trick | null;
  lastTrick: Trick | null;
  trickNo: number;
  /** Every card played in completed tricks (public information). */
  played: Card[];
  /** Tricks taken so far per seat. */
  trickCounts: number[];
  /** Cards I'm allowed to play right now. */
  legal: Card[];
  /** Calls available if I'm deciding. */
  calls: Call[];
  canCrack: boolean;
  canRecrack: boolean;
  result: HandResult | null;
  /** When the hand is over: the cards each seat took, for counting. */
  takenCards: Card[][] | null;
  /** Leaster only: the blind, which goes to whoever took the last trick. */
  blindCards: Card[] | null;
  /** Last round: the hand number the match ends after (null if not called). */
  endAfterHand: number | null;
  matchOver: boolean;
  totals: number[];
  centsTotals: number[];
  history: HandResult[];
}

export function viewFor(g: GameState, seat: number): SeatView {
  const h = g.hand;
  const done = h.phase === 'done';
  const iAmPartner = h.partner === seat && h.picker !== seat;
  const partnerKnown = done || h.partnerRevealed || h.call?.kind === 'alone';
  const myTurn = h.turn === seat;
  return {
    seat, rules: g.rules, seats: g.seats, handNo: g.handNo, dealer: h.dealer, mode: h.mode, phase: h.phase, turn: h.turn,
    myHand: h.hands[seat].slice(),
    myUnder: seat === h.picker && !h.underPlayed ? h.underCard : null,
    handCounts: h.hands.map((x, i) => x.length + (i === h.picker && h.underCard && !h.underPlayed ? 1 : 0)),
    blindCount: h.blind.length,
    bury: done || seat === h.picker ? h.bury.slice() : null,
    picker: h.picker, passed: h.passed.slice(), call: h.call,
    partner: partnerKnown || iAmPartner ? h.partner : null,
    partnerRevealed: h.partnerRevealed,
    iAmPartner,
    hasUnder: h.underCard !== null,
    crackedBy: h.crackedBy, recracked: h.recracked, multiplier: h.multiplier,
    current: h.current ? redactTrick(h.current) : null,
    lastTrick: h.tricks.length ? redactTrick(h.tricks[h.tricks.length - 1]) : null,
    trickNo: h.tricks.length + 1,
    played: h.tricks.flatMap((t) => t.plays.map((p) => p.card)),
    trickCounts: h.tricks.reduce((n, t) => { n[t.winner!]++; return n; }, Array(SEATS).fill(0) as number[]),
    legal: myTurn && h.phase === 'playing' ? legalPlays(h, seat) : [],
    calls: myTurn && h.phase === 'calling' ? legalCalls(h) : [],
    canCrack: myTurn && h.phase === 'cracking' && h.crackedBy === null,
    canRecrack: myTurn && h.phase === 'cracking' && h.crackedBy !== null,
    result: h.result,
    takenCards: done ? h.taken.map((t) => t.slice()) : null,
    blindCards: done && h.mode === 'leaster' ? h.blind.slice() : null,
    endAfterHand: g.endAfterHand ?? null,
    matchOver: !!g.over,
    totals: g.totals, centsTotals: g.centsTotals, history: g.history,
  };
}

function redactTrick(t: Trick): Trick {
  return { ...t, plays: t.plays.map((p) => ({ ...p })) };
}

/** True when a seat must act now. */
export const whoseTurn = (g: GameState) => g.hand.turn;
