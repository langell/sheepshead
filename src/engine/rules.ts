// Sheepshead hand state machine (5-handed). Pure and deterministic given a deck order.
import {
  Card, FailSuit, FAIL_SUITS, PlaySuit, isTrump, playSuit, power, rankOf, suitOf, sumPoints,
} from './cards';

export const SEATS = 5;
export const HAND_SIZE = 6;
export const BLIND_SIZE = 2;

export type Variant = 'jack' | 'ace';

export interface RuleSet {
  /** 'jack' = Jack of Diamonds is partner (with call-up), 'ace' = Call an Ace. */
  variant: Variant;
  /** Dollars-and-cents tally: value of one scoring point, in cents. */
  centsPerPoint: number;
  /** Allow cracking (defender doubles) and re-cracking (picker re-doubles). */
  cracking: boolean;
  /** Optional house rule: a losing picker pays double ("double on the bump"). Off by default. */
  doubleOnBump: boolean;
  /** When everyone passes: play a Leaster, or throw in and play the next hand for double ("doublers"). */
  noPick?: 'leaster' | 'doublers';
  /** Online tables: seconds a present player has before the computer plays for them (0 = no clock). */
  turnSeconds?: number;
}

export const DEFAULT_RULES: RuleSet = { variant: 'jack', centsPerPoint: 10, cracking: true, doubleOnBump: false, noPick: 'leaster', turnSeconds: 45 };

export type Call =
  | { kind: 'alone' }
  /** Jack variant: partner is whoever holds `card` (J♦, or the next jack up if the picker holds J♦). */
  | { kind: 'jack'; card: Card }
  /** Call-an-ace variant. `ten` when the picker holds all three fail aces. `unknown` = picker has no hold card and sets one card face down ("under"). */
  | { kind: 'ace' | 'ten'; card: Card; unknown: boolean };

export interface Play { seat: number; card: Card; under?: boolean }
export interface Trick { leader: number; plays: Play[]; winner: number | null; ledSuit: PlaySuit | null }

export type Phase = 'picking' | 'calling' | 'burying' | 'cracking' | 'playing' | 'done';

export interface HandResult {
  /** 'doubler': everyone passed under doublers; nobody scores and the next hand counts double. */
  mode: 'normal' | 'leaster' | 'doubler';
  picker: number | null;
  partner: number | null;
  call: Call | null;
  /** Card points each seat finished with (bury credited to picker, blind to leaster last-trick winner). */
  points: number[];
  tricks: number[];
  /** Picker-team card points (normal mode). */
  pickerTeamPoints: number | null;
  pickerWon: boolean | null;
  schneider: boolean;
  schwarz: boolean;
  multiplier: number;
  /** Leaster winners (seats). */
  leasterWinners: number[];
  /** Net scoring points per seat (zero-sum). */
  score: number[];
  /** Net cents per seat. */
  cents: number[];
  summary: string;
  /** Every card, for counting (and reviewing past hands). */
  cards: { taken: Card[][]; bury: Card[]; blind: Card[] };
}

export interface HandState {
  rules: RuleSet;
  dealer: number;
  mode: 'normal' | 'leaster';
  phase: Phase;
  /** Seat whose decision it is (null when done). */
  turn: number | null;
  hands: Card[][];
  blind: Card[];
  bury: Card[];
  picker: number | null;
  passed: number[];
  call: Call | null;
  /** True partner seat (hidden from other players until revealed). */
  partner: number | null;
  partnerRevealed: boolean;
  /** Face-down hold card for an "unknown" call. Removed from the picker's hand until played. */
  underCard: Card | null;
  underPlayed: boolean;
  calledSuitLed: boolean;
  crackedBy: number | null;
  recracked: boolean;
  /** Seats still to be asked whether they crack. */
  crackQueue: number[];
  multiplier: number;
  tricks: Trick[];
  current: Trick | null;
  taken: Card[][];
  result: HandResult | null;
}

export type Action =
  | { type: 'pick' }
  | { type: 'pass' }
  | { type: 'call'; call: Call; under?: Card }
  | { type: 'bury'; cards: [Card, Card] }
  | { type: 'crack' }
  | { type: 'recrack' }
  | { type: 'noCrack' }
  | { type: 'play'; card: Card };

export class RuleError extends Error {}

export const nextSeat = (s: number) => (s + 1) % SEATS;

export function dealHand(deck: Card[], dealer: number, rules: RuleSet, multiplier = 1): HandState {
  if (deck.length !== 32) throw new RuleError('Deck must have 32 cards');
  const hands: Card[][] = Array.from({ length: SEATS }, () => []);
  // Deal in rounds of 3, starting left of dealer; blind takes 2 after the first round (traditional 3-2-3).
  let i = 0;
  const deal3 = () => { for (let k = 0; k < SEATS; k++) { const seat = (dealer + 1 + k) % SEATS; hands[seat].push(deck[i++], deck[i++], deck[i++]); } };
  deal3();
  const blind = [deck[i++], deck[i++]];
  deal3();
  return {
    rules, dealer, mode: 'normal', phase: 'picking', turn: nextSeat(dealer),
    hands, blind, bury: [], picker: null, passed: [], call: null, partner: null, partnerRevealed: false,
    underCard: null, underPlayed: false, calledSuitLed: false, crackedBy: null, recracked: false, crackQueue: [],
    multiplier, tricks: [], current: null, taken: Array.from({ length: SEATS }, () => []), result: null,
  };
}

// ---------------------------------------------------------------- calls

/** Calls available to the picker (computed on the 8-card hand, before burying). */
export function legalCalls(s: HandState): Call[] {
  if (s.picker === null) return [];
  const hand = s.hands[s.picker];
  const has = (c: Card) => hand.includes(c);
  const out: Call[] = [];
  if (s.rules.variant === 'jack') {
    if (!has('JD')) out.push({ kind: 'jack', card: 'JD' });
    else {
      // Call up: the next jack above J♦ that the picker does not hold.
      const up = (['JH', 'JS', 'JC'] as Card[]).find((j) => !has(j));
      if (up) out.push({ kind: 'jack', card: up });
    }
    out.push({ kind: 'alone' });
    return out;
  }
  const failCount = (suit: FailSuit) => hand.filter((c) => !isTrump(c) && suitOf(c) === suit).length;
  const allAces = FAIL_SUITS.every((st) => has(`A${st}` as Card));
  if (allAces) {
    // Holding all three fail aces: call a ten you don't hold (your ace of that suit is the hold card).
    for (const st of FAIL_SUITS) if (!has(`T${st}` as Card)) out.push({ kind: 'ten', card: `T${st}` as Card, unknown: false });
  } else {
    for (const st of FAIL_SUITS) {
      if (!has(`A${st}` as Card) && failCount(st) > 0) out.push({ kind: 'ace', card: `A${st}` as Card, unknown: false });
    }
    if (out.length === 0) {
      // No hold card anywhere: "unknown" call — a card is placed face down to stand in for the called suit.
      for (const st of FAIL_SUITS) if (!has(`A${st}` as Card)) out.push({ kind: 'ace', card: `A${st}` as Card, unknown: true });
    }
  }
  out.push({ kind: 'alone' });
  return out;
}

const sameCall = (a: Call, b: Call) =>
  a.kind === b.kind && (a.kind === 'alone' || ((a as { card: Card }).card === (b as { card: Card }).card &&
    ((a as { unknown?: boolean }).unknown ?? false) === ((b as { unknown?: boolean }).unknown ?? false)));

/** Fail suit of the called card when restrictions apply (call-an-ace, not alone). */
export function calledSuit(s: HandState): FailSuit | null {
  if (!s.call || (s.call.kind !== 'ace' && s.call.kind !== 'ten')) return null;
  return suitOf(s.call.card) as FailSuit;
}

// ---------------------------------------------------------------- bury

export function buryProblem(s: HandState, cards: Card[]): string | null {
  if (s.picker === null) return 'No picker';
  const hand = s.hands[s.picker];
  if (cards.length !== 2 || cards[0] === cards[1]) return 'Bury exactly two different cards';
  if (!cards.every((c) => hand.includes(c))) return 'You can only bury cards in your hand';
  const cs = calledSuit(s);
  if (cs && s.call && s.call.kind !== 'alone' && !(s.call as { unknown: boolean }).unknown) {
    const left = hand.filter((c) => !cards.includes(c));
    if (!left.some((c) => !isTrump(c) && suitOf(c) === cs)) return 'You must keep a card of the called suit (your hold card)';
  }
  return null;
}

// ---------------------------------------------------------------- play legality

function effectiveSuit(s: HandState, p: Play): PlaySuit {
  if (p.under) return calledSuit(s)!;
  return playSuit(p.card);
}

/** Cards `seat` may legally play right now. Includes the under card for the picker when allowed. */
export function legalPlays(s: HandState, seat: number): Card[] {
  if (s.phase !== 'playing' || s.turn !== seat || !s.current) return [];
  const hand = s.hands[seat];
  const cs = calledSuit(s);
  const restricted = cs !== null && !s.calledSuitLed;
  const hasUnder = seat === s.picker && s.underCard !== null && !s.underPlayed;
  const callCard = s.call && s.call.kind !== 'alone' ? s.call.card : null;
  const isCallHolder = restricted && callCard !== null && hand.includes(callCard);
  const all: Card[] = hasUnder ? [...hand, s.underCard!] : [...hand];
  const lastCard = all.length === 1;
  if (lastCard) return all;

  const fallback = (opts: Card[]) => (opts.length ? opts : all);

  if (s.current.plays.length === 0) {
    // Leading.
    if (isCallHolder) {
      // Partner may lead the called suit only with the called card, unless holding 4+ of the suit ("running").
      const suitCards = hand.filter((c) => !isTrump(c) && suitOf(c) === cs);
      if (suitCards.length < 4) return fallback(all.filter((c) => c === callCard || !(suitCards.includes(c))));
    }
    return all;
  }

  const led = effectiveSuit(s, s.current.plays[0]);
  if (restricted && led === cs) {
    if (hasUnder) return [s.underCard!];
    if (isCallHolder) return [callCard!];
  }
  const follow = hand.filter((c) => playSuit(c) === led);
  if (follow.length) return follow;

  // Can't follow: free choice, with call-an-ace protections.
  let opts = hand.slice(); // under card can't be thrown off
  if (restricted) {
    if (isCallHolder) opts = opts.filter((c) => c !== callCard);
    if (seat === s.picker && !hasUnder) {
      const holds = hand.filter((c) => !isTrump(c) && suitOf(c) === cs);
      if (holds.length === 1) opts = opts.filter((c) => c !== holds[0]);
    }
  }
  return fallback(opts);
}

export function trickWinner(s: HandState, t: Trick): number {
  const led = t.ledSuit!;
  let best: Play | null = null;
  let bestPow = -1;
  for (const p of t.plays) {
    if (p.under) continue;
    const ps = playSuit(p.card);
    if (ps !== 'T' && ps !== led) continue;
    const pw = power(p.card);
    if (pw > bestPow) { best = p; bestPow = pw; }
  }
  return best ? best.seat : t.leader;
}

// ---------------------------------------------------------------- reducer

export function canAct(s: HandState, seat: number, a: Action): string | null {
  try { apply(structuredClone(s), seat, a); return null; } catch (e) { return (e as Error).message; }
}

/** Applies an action, returning a new state. Throws RuleError on illegal actions. */
export function applyAction(s: HandState, seat: number, a: Action): HandState {
  const n = structuredClone(s);
  apply(n, seat, a);
  return n;
}

function apply(s: HandState, seat: number, a: Action): void {
  if (s.phase === 'done') throw new RuleError('Hand is over');
  if (s.turn !== seat) throw new RuleError('Not your turn');
  switch (s.phase) {
    case 'picking': return doPicking(s, seat, a);
    case 'calling': return doCalling(s, seat, a);
    case 'burying': return doBury(s, seat, a);
    case 'cracking': return doCrack(s, seat, a);
    case 'playing': return doPlay(s, seat, a);
  }
}

function doPicking(s: HandState, seat: number, a: Action) {
  if (a.type === 'pick') {
    s.picker = seat;
    s.hands[seat].push(...s.blind);
    s.blind = [];
    s.phase = 'calling';
    return;
  }
  if (a.type !== 'pass') throw new RuleError('Pick or pass');
  s.passed.push(seat);
  if (seat === s.dealer) {
    if (s.rules.noPick === 'doublers') {
      // Everyone passed: throw the hand in; the next hand counts double.
      s.phase = 'done';
      s.turn = null;
      s.result = scoreDoubler(s);
      return;
    }
    // Everyone passed: Leaster. Blind sits out and goes to the winner of the last trick.
    s.mode = 'leaster';
    startPlay(s);
    return;
  }
  s.turn = nextSeat(seat);
}

function doCalling(s: HandState, seat: number, a: Action) {
  if (a.type !== 'call') throw new RuleError('Choose your call');
  const opts = legalCalls(s);
  if (!opts.some((o) => sameCall(o, a.call))) throw new RuleError('That call is not allowed');
  s.call = a.call;
  if (a.call.kind === 'ace' || a.call.kind === 'ten') {
    if (a.call.unknown) {
      if (!a.under || !s.hands[seat].includes(a.under)) throw new RuleError('Choose a card to place face down');
      s.underCard = a.under;
      s.hands[seat] = s.hands[seat].filter((c) => c !== a.under);
    }
  }
  if (a.call.kind !== 'alone') {
    const card = a.call.card;
    s.partner = s.hands.findIndex((h) => h.includes(card));
  }
  s.phase = 'burying';
}

function doBury(s: HandState, seat: number, a: Action) {
  if (a.type !== 'bury') throw new RuleError('Bury two cards');
  const why = buryProblem(s, a.cards);
  if (why) throw new RuleError(why);
  s.bury = [...a.cards];
  s.hands[seat] = s.hands[seat].filter((c) => !a.cards.includes(c));
  // Cracking: players who passed (had the chance to pick) may double.
  if (s.rules.cracking && s.passed.length > 0) {
    s.phase = 'cracking';
    s.crackQueue = [...s.passed];
    s.turn = s.crackQueue.shift()!;
  } else startPlay(s);
}

function doCrack(s: HandState, seat: number, a: Action) {
  if (s.crackedBy === null) {
    if (a.type === 'crack') {
      s.crackedBy = seat;
      s.multiplier *= 2;
      s.turn = s.picker; // picker may re-crack
      return;
    }
    if (a.type !== 'noCrack') throw new RuleError('Crack or pass');
    if (s.crackQueue.length) { s.turn = s.crackQueue.shift()!; return; }
    return startPlay(s);
  }
  if (seat !== s.picker) throw new RuleError('Only the picker can re-crack');
  if (a.type === 'recrack') { s.recracked = true; s.multiplier *= 2; }
  else if (a.type !== 'noCrack') throw new RuleError('Re-crack or pass');
  startPlay(s);
}

function startPlay(s: HandState) {
  s.phase = 'playing';
  const leader = nextSeat(s.dealer);
  s.current = { leader, plays: [], winner: null, ledSuit: null };
  s.turn = leader;
}

function doPlay(s: HandState, seat: number, a: Action) {
  if (a.type !== 'play') throw new RuleError('Play a card');
  const legal = legalPlays(s, seat);
  if (!legal.includes(a.card)) throw new RuleError('You can’t play that card now');
  const t = s.current!;
  const under = seat === s.picker && s.underCard === a.card && !s.underPlayed && !s.hands[seat].includes(a.card);
  if (under) s.underPlayed = true;
  else s.hands[seat] = s.hands[seat].filter((c) => c !== a.card);
  const play: Play = under ? { seat, card: a.card, under: true } : { seat, card: a.card };
  t.plays.push(play);
  if (t.plays.length === 1) t.ledSuit = effectiveSuit(s, play);
  if (s.call && s.call.kind !== 'alone' && a.card === s.call.card) s.partnerRevealed = true;

  if (t.plays.length < SEATS) { s.turn = nextSeat(seat); return; }

  t.winner = trickWinner(s, t);
  // Call-an-ace restrictions stay in force through the whole first trick of the called suit.
  if (calledSuit(s) && t.ledSuit === calledSuit(s)) s.calledSuitLed = true;
  s.taken[t.winner].push(...t.plays.map((p) => p.card));
  s.tricks.push(t);
  if (s.tricks.length === HAND_SIZE) { finish(s); return; }
  s.current = { leader: t.winner, plays: [], winner: null, ledSuit: null };
  s.turn = t.winner;
}

// ---------------------------------------------------------------- scoring

function finish(s: HandState) {
  s.phase = 'done';
  s.turn = null;
  s.current = null;
  s.partnerRevealed = true;
  s.result = s.mode === 'leaster' ? scoreLeaster(s) : scoreNormal(s);
}

function trickCounts(s: HandState) {
  const n = Array(SEATS).fill(0);
  for (const t of s.tricks) n[t.winner!]++;
  return n;
}

export function scoreNormal(s: HandState): HandResult {
  const picker = s.picker!;
  const partner = s.partner !== null && s.partner !== picker ? s.partner : null;
  const points = s.taken.map((t) => sumPoints(t));
  points[picker] += sumPoints(s.bury);
  const tricks = trickCounts(s);
  const team = (x: number) => x === picker || x === partner;
  const ptp = points.reduce((sum, p, i) => sum + (team(i) ? p : 0), 0);
  const teamTricks = tricks.reduce((sum, t, i) => sum + (team(i) ? t : 0), 0);
  const pickerWon = ptp >= 61;
  let unit = 1;
  let schneider = false;
  let schwarz = false;
  if (pickerWon) {
    if (teamTricks === HAND_SIZE) { unit = 3; schwarz = true; }
    else if (ptp >= 91) { unit = 2; schneider = true; }
  } else {
    if (teamTricks === 0) { unit = 3; schwarz = true; }
    else if (ptp <= 30) { unit = 2; schneider = true; }
  }
  unit *= s.multiplier;
  if (!pickerWon && s.rules.doubleOnBump) unit *= 2;
  const sign = pickerWon ? 1 : -1;
  const score = Array(SEATS).fill(0);
  for (let i = 0; i < SEATS; i++) if (!team(i)) score[i] = -sign * unit;
  const defenders = SEATS - (partner === null ? 1 : 2);
  if (partner === null) score[picker] = sign * unit * defenders; // alone: 4 units
  else { score[picker] = sign * unit * 2; score[partner] = sign * unit * 1; }
  const word = schwarz ? (pickerWon ? ' — took every trick' : ' — no tricks') : schneider ? ' — schneider' : '';
  const summary = `${pickerWon ? 'Picker wins' : 'Picker loses'} with ${ptp}${word}${s.multiplier > 1 ? ` ×${s.multiplier}` : ''}`;
  return {
    mode: 'normal', picker, partner, call: s.call, points, tricks, pickerTeamPoints: ptp, pickerWon,
    schneider, schwarz, multiplier: s.multiplier, leasterWinners: [], score,
    cents: score.map((x) => x * s.rules.centsPerPoint), summary, cards: cardsOf(s),
  };
}

const cardsOf = (s: HandState) => ({ taken: s.taken.map((t) => t.slice()), bury: s.bury.slice(), blind: s.blind.slice() });

function scoreDoubler(s: HandState): HandResult {
  const zero = Array(SEATS).fill(0);
  return {
    mode: 'doubler', picker: null, partner: null, call: null, points: zero.slice(), tricks: zero.slice(), pickerTeamPoints: null,
    pickerWon: null, schneider: false, schwarz: false, multiplier: s.multiplier, leasterWinners: [], score: zero.slice(),
    cents: zero.slice(), summary: `Everyone passed. The next hand counts ×${s.multiplier * 2}`,
    cards: { taken: s.hands.map(() => []), bury: [], blind: s.blind.slice() },
  };
}

export function scoreLeaster(s: HandState): HandResult {
  const points = s.taken.map((t) => sumPoints(t));
  const last = s.tricks[s.tricks.length - 1].winner!;
  points[last] += sumPoints(s.blind);
  const tricks = trickCounts(s);
  // Lowest points among players who took at least one trick wins. Ties share the win.
  const eligible = [...Array(SEATS).keys()].filter((i) => tricks[i] > 0);
  const low = Math.min(...eligible.map((i) => points[i]));
  const winners = eligible.filter((i) => points[i] === low);
  const score = Array(SEATS).fill(0);
  for (let i = 0; i < SEATS; i++) {
    if (winners.includes(i)) continue;
    score[i] = -winners.length;
    for (const w of winners) score[w] += 1;
  }
  return {
    mode: 'leaster', picker: null, partner: null, call: null, points, tricks, pickerTeamPoints: null, pickerWon: null,
    schneider: false, schwarz: false, multiplier: 1, leasterWinners: winners, score,
    cents: score.map((x) => x * s.rules.centsPerPoint),
    summary: `Leaster won with ${low} point${low === 1 ? '' : 's'}`, cards: cardsOf(s),
  };
}

export const callLabel = (c: Call | null): string => {
  if (!c) return '';
  if (c.kind === 'alone') return 'Going alone';
  const names: Record<string, string> = { C: 'Clubs', S: 'Spades', H: 'Hearts' };
  if (c.kind === 'jack') return c.card === 'JD' ? 'Jack of Diamonds' : `Called up: Jack of ${({ H: 'Hearts', S: 'Spades', C: 'Clubs' } as Record<string, string>)[suitOf(c.card)]}`;
  const base = `${c.kind === 'ten' ? 'Ten' : 'Ace'} of ${names[suitOf(c.card)]}`;
  return c.unknown ? `${base} (unknown)` : base;
};

export { rankOf };
