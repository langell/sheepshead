import { Card, fullDeck } from '../cards';
import { Action, DEFAULT_RULES, HandState, RuleSet, SEATS, Trick, applyAction, dealHand } from '../rules';

/** Builds a deck that deals exactly `hands` (indexed by seat) and `blind` with the given dealer. */
export function deckFor(hands: Card[][], blind: Card[], dealer = 4): Card[] {
  const deck: Card[] = [];
  const round = (from: number) => { for (let k = 0; k < SEATS; k++) deck.push(...hands[(dealer + 1 + k) % SEATS].slice(from, from + 3)); };
  round(0); deck.push(...blind); round(3);
  const set = new Set(deck);
  if (deck.length !== 32 || set.size !== 32 || !fullDeck().every((c) => set.has(c))) throw new Error('bad test deck');
  return deck;
}

export function deal(hands: Card[][], blind: Card[], rules: Partial<RuleSet> = {}, dealer = 4): HandState {
  return dealHand(deckFor(hands, blind, dealer), dealer, { ...DEFAULT_RULES, ...rules });
}

export function run(s: HandState, steps: [number, Action][]): HandState {
  for (const [seat, a] of steps) s = applyAction(s, seat, a);
  return s;
}

/** Everyone passes until `picker` picks (dealer 4 → seat 0 acts first). */
export function pickBy(s: HandState, picker: number): HandState {
  let seat = s.turn!;
  while (seat !== picker) { s = applyAction(s, seat, { type: 'pass' }); seat = s.turn!; }
  return applyAction(s, picker, { type: 'pick' });
}

/** Builds a finished-hand state for scoring tests. */
export function finished(opts: {
  picker: number; partner: number | null; taken: Card[][]; trickWinners: number[]; bury?: Card[];
  multiplier?: number; rules?: Partial<RuleSet>;
}): HandState {
  const tricks: Trick[] = opts.trickWinners.map((w) => ({ leader: 0, plays: [], winner: w, ledSuit: 'T' }));
  return {
    rules: { ...DEFAULT_RULES, ...opts.rules }, dealer: 4, mode: 'normal', phase: 'done', turn: null,
    hands: Array.from({ length: SEATS }, () => []), blind: [], bury: opts.bury ?? [], picker: opts.picker, passed: [],
    call: opts.partner === null ? { kind: 'alone' } : { kind: 'jack', card: 'JD' }, partner: opts.partner,
    partnerRevealed: true, underCard: null, underPlayed: false, calledSuitLed: false, crackedBy: null, recracked: false,
    crackQueue: [], multiplier: opts.multiplier ?? 1, tricks, current: null, taken: opts.taken, result: null,
  };
}

export const rest = (exclude: Card[]) => fullDeck().filter((c) => !exclude.includes(c));
