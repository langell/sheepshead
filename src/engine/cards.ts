// Cards, trump order and point values for Sheepshead (32-card piquet deck).

export type Suit = 'C' | 'S' | 'H' | 'D';
export type Rank = '7' | '8' | '9' | 'K' | 'T' | 'A' | 'J' | 'Q';
/** Card id, e.g. "QC" (queen of clubs), "TD" (ten of diamonds). */
export type Card = `${Rank}${Suit}`;
/** Fail suits never include diamonds: every diamond is trump. */
export type FailSuit = 'C' | 'S' | 'H';
/** The "suit" a card belongs to for following purposes. */
export type PlaySuit = 'T' | FailSuit;

export const SUITS: Suit[] = ['C', 'S', 'H', 'D'];
export const FAIL_SUITS: FailSuit[] = ['C', 'S', 'H'];
export const RANKS: Rank[] = ['7', '8', '9', 'K', 'T', 'A', 'J', 'Q'];

export const SUIT_NAMES: Record<Suit, string> = { C: 'Clubs', S: 'Spades', H: 'Hearts', D: 'Diamonds' };
export const SUIT_SYMBOLS: Record<Suit, string> = { C: '♣', S: '♠', H: '♥', D: '♦' };
export const RANK_LABELS: Record<Rank, string> = { '7': '7', '8': '8', '9': '9', K: 'K', T: '10', A: 'A', J: 'J', Q: 'Q' };

export const rankOf = (c: Card) => c[0] as Rank;
export const suitOf = (c: Card) => c[1] as Suit;

/** All 14 trumps from highest to lowest. */
export const TRUMP_ORDER: Card[] = [
  'QC', 'QS', 'QH', 'QD',
  'JC', 'JS', 'JH', 'JD',
  'AD', 'TD', 'KD', '9D', '8D', '7D',
];

/** Fail ranks, highest to lowest. */
export const FAIL_ORDER: Rank[] = ['A', 'T', 'K', '9', '8', '7'];

export const POINTS: Record<Rank, number> = { A: 11, T: 10, K: 4, Q: 3, J: 2, '9': 0, '8': 0, '7': 0 };
export const cardPoints = (c: Card) => POINTS[rankOf(c)];
export const sumPoints = (cs: readonly Card[]) => cs.reduce((s, c) => s + cardPoints(c), 0);

export const isTrump = (c: Card) => rankOf(c) === 'Q' || rankOf(c) === 'J' || suitOf(c) === 'D';
export const playSuit = (c: Card): PlaySuit => (isTrump(c) ? 'T' : (suitOf(c) as FailSuit));

/** Strength within its own suit: higher is better. Trump strengths are offset above all fail. */
export function power(c: Card): number {
  if (isTrump(c)) return 100 + (TRUMP_ORDER.length - TRUMP_ORDER.indexOf(c));
  return FAIL_ORDER.length - FAIL_ORDER.indexOf(rankOf(c));
}

export function fullDeck(): Card[] {
  const out: Card[] = [];
  for (const s of SUITS) for (const r of RANKS) out.push(`${r}${s}` as Card);
  return out;
}

export function cardLabel(c: Card): string {
  return `${RANK_LABELS[rankOf(c)]}${SUIT_SYMBOLS[suitOf(c)]}`;
}

/** Sort a hand for display: trump high→low, then clubs, spades, hearts high→low. */
export function sortHand(cards: readonly Card[]): Card[] {
  const group = (c: Card) => (isTrump(c) ? 0 : 1 + FAIL_SUITS.indexOf(suitOf(c) as FailSuit));
  return [...cards].sort((a, b) => group(a) - group(b) || power(b) - power(a));
}
