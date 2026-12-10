// Heuristic computer player. Sees only its own SeatView — no peeking at other hands.
import { Card, FAIL_SUITS, fullDeck, isTrump, playSuit, power, cardPoints, suitOf, PlaySuit } from './cards';
import { Action, Call, SEATS } from './rules';
import { SeatView } from './game';

const TRUMP_VALUE: Partial<Record<Card, number>> = {
  QC: 3, QS: 2.8, QH: 2.5, QD: 2.3, JC: 2, JS: 1.9, JH: 1.8, JD: 1.7, AD: 1.5, TD: 1.4,
};

/** Rough hand strength used for picking, cracking and going alone. */
export function strength(hand: Card[]): number {
  let s = 0;
  let trumps = 0;
  for (const c of hand) {
    if (isTrump(c)) { trumps++; s += TRUMP_VALUE[c] ?? 1.2; }
    else if (c[0] === 'A') s += 1;
    else if (c[0] === 'T') s += 0.35;
  }
  if (trumps >= 4) for (const st of FAIL_SUITS) if (!hand.some((c) => !isTrump(c) && suitOf(c) === st)) s += 0.5;
  return s;
}

export const BOT_TUNING = { pick: 6.6, pickDealer: 5.4, alone: 15.5, crack: 5, recrack: 10 };

/** A defender cracks with real trump length and a queen. */
function crackWorthy(hand: Card[]): boolean {
  const trumps = hand.filter(isTrump);
  const queens = trumps.filter((c) => c[0] === 'Q').length;
  return trumps.length >= 3 && queens >= 2;
}

export type BotLevel = 'easy' | 'normal';

/**
 * Easy computer players (practice only) pick a little more timidly and play a random legal
 * card about half the time, so beginners can win hands while they learn.
 */
export function botAction(v: SeatView, level: BotLevel = 'normal', rnd: () => number = Math.random): Action {
  if (level === 'easy') {
    if (v.phase === 'playing' && v.legal.length > 1 && rnd() < 0.5) {
      const opts = v.legal.filter((c) => c !== v.myUnder);
      return { type: 'play', card: (opts.length ? opts : v.legal)[Math.floor(rnd() * (opts.length || v.legal.length))] };
    }
    if (v.phase === 'cracking') return { type: 'noCrack' };
    if (v.phase === 'picking') return strength(v.myHand) >= BOT_TUNING.pick + 1.2 || (v.seat === v.dealer && strength(v.myHand) >= BOT_TUNING.pickDealer) ? { type: 'pick' } : { type: 'pass' };
  }
  switch (v.phase) {
    case 'picking': {
      const isDealer = v.seat === v.dealer;
      return strength(v.myHand) >= (isDealer ? BOT_TUNING.pickDealer : BOT_TUNING.pick) ? { type: 'pick' } : { type: 'pass' };
    }
    case 'calling': return chooseCall(v);
    case 'burying': return { type: 'bury', cards: chooseBury(v) };
    case 'cracking':
      if (v.canRecrack) return strength(v.myHand) >= BOT_TUNING.recrack ? { type: 'recrack' } : { type: 'noCrack' };
      return crackWorthy(v.myHand) ? { type: 'crack' } : { type: 'noCrack' };
    case 'playing': return { type: 'play', card: choosePlay(v) };
    default: throw new Error('Bot has nothing to do');
  }
}

// ---------------------------------------------------------------- calling & burying

function chooseCall(v: SeatView): Action {
  const calls = v.calls;
  const alone = calls.find((c) => c.kind === 'alone')!;
  if (calls.length === 1 || strength(v.myHand) >= BOT_TUNING.alone) return { type: 'call', call: alone };
  const options = calls.filter((c) => c.kind !== 'alone') as Exclude<Call, { kind: 'alone' }>[];
  if (options[0].kind === 'jack') return { type: 'call', call: options[0] };
  // Call-an-ace: prefer the suit where we hold the fewest cards (a single low hold card is ideal).
  const failIn = (st: string) => v.myHand.filter((c) => !isTrump(c) && suitOf(c) === st);
  const ranked = [...options].sort((a, b) => {
    const fa = failIn(suitOf(a.card)); const fb = failIn(suitOf(b.card));
    return fa.length - fb.length || fa.reduce((s, c) => s + cardPoints(c), 0) - fb.reduce((s, c) => s + cardPoints(c), 0);
  });
  const call = ranked[0];
  if ('unknown' in call && call.unknown) {
    const fail = v.myHand.filter((c) => !isTrump(c)).sort((a, b) => cardPoints(a) - cardPoints(b) || power(a) - power(b));
    const trump = v.myHand.filter(isTrump).sort((a, b) => power(a) - power(b));
    return { type: 'call', call, under: fail[0] ?? trump[0] };
  }
  return { type: 'call', call };
}

function chooseBury(v: SeatView): [Card, Card] {
  const hand = v.myHand;
  const called = v.call && (v.call.kind === 'ace' || v.call.kind === 'ten') && !v.call.unknown ? suitOf(v.call.card) : null;
  let best: [Card, Card] | null = null;
  let bestScore = -Infinity;
  for (let i = 0; i < hand.length; i++) for (let j = i + 1; j < hand.length; j++) {
    const pair: [Card, Card] = [hand[i], hand[j]];
    const left = hand.filter((c) => c !== pair[0] && c !== pair[1]);
    if (called && !left.some((c) => !isTrump(c) && suitOf(c) === called)) continue;
    let sc = 0;
    for (const c of pair) {
      if (isTrump(c)) sc -= 20 + power(c) / 10;
      else sc += cardPoints(c) - (c[0] === 'A' ? 10 : 0);
    }
    for (const st of FAIL_SUITS) {
      const before = hand.some((c) => !isTrump(c) && suitOf(c) === st);
      const after = left.some((c) => !isTrump(c) && suitOf(c) === st);
      if (before && !after && st !== called) sc += 6;
    }
    if (sc > bestScore) { bestScore = sc; best = pair; }
  }
  return best ?? [hand[0], hand[1]];
}

// ---------------------------------------------------------------- play

type Rel = 'me' | 'friend' | 'foe' | 'unknown';

function relations(v: SeatView): Rel[] {
  const rel: Rel[] = Array(SEATS).fill('unknown');
  rel[v.seat] = 'me';
  if (v.mode === 'leaster') return rel.map((r) => (r === 'me' ? r : 'foe'));
  const picker = v.picker!;
  const iAmPicker = v.seat === picker;
  const onPickerTeam = iAmPicker || v.iAmPartner;
  const partner = v.partner; // known to me (revealed, or I am it)
  const alone = v.call?.kind === 'alone';
  for (let i = 0; i < SEATS; i++) {
    if (i === v.seat) continue;
    if (onPickerTeam) {
      if (i === picker) rel[i] = 'friend';
      else if (alone) rel[i] = 'foe';
      else if (partner !== null && partner !== v.seat) rel[i] = i === partner ? 'friend' : 'foe';
      else rel[i] = v.iAmPartner ? 'foe' : 'unknown';
    } else {
      if (i === picker) rel[i] = 'foe';
      else if (alone) rel[i] = 'friend';
      else if (partner !== null) rel[i] = i === partner ? 'foe' : 'friend';
      else rel[i] = 'unknown';
    }
  }
  return rel;
}

interface Winning { seat: number; card: Card }

function currentWinner(v: SeatView): Winning | null {
  const t = v.current;
  if (!t || t.plays.length === 0) return null;
  const led = t.ledSuit!;
  let best: Winning | null = null;
  let bp = -1;
  for (const p of t.plays) {
    if (p.under) continue;
    const ps = playSuit(p.card);
    if (ps !== 'T' && ps !== led) continue;
    if (power(p.card) > bp) { bp = power(p.card); best = { seat: p.seat, card: p.card }; }
  }
  return best;
}

function beats(card: Card, win: Winning, led: PlaySuit): boolean {
  const ps = playSuit(card);
  if (ps !== 'T' && ps !== led) return false;
  if (playSuit(win.card) === 'T' && ps !== 'T') return false;
  return power(card) > power(win.card) || (ps === 'T' && playSuit(win.card) !== 'T');
}

/** Cards nobody has seen yet from my point of view. */
function unseen(v: SeatView): Card[] {
  const seen = new Set<Card>([...v.myHand, ...v.played, ...(v.current?.plays.map((p) => p.card) ?? []), ...(v.bury ?? [])]);
  if (v.myUnder) seen.add(v.myUnder);
  return fullDeck().filter((c) => !seen.has(c));
}

/** Could anyone still to play beat `card` on this trick? */
function canBeBeaten(v: SeatView, card: Card, led: PlaySuit, rel: Rel[]): boolean {
  const t = v.current!;
  const toPlay: number[] = [];
  for (let k = t.plays.length + 1; k < SEATS; k++) toPlay.push((t.leader + k) % SEATS);
  if (toPlay.length === 0) return false;
  if (toPlay.every((s) => rel[s] === 'friend')) return false;
  const w = { seat: v.seat, card };
  return unseen(v).some((c) => beats(c, w, led));
}

function choosePlay(v: SeatView): Card {
  const legal = v.legal.filter((c) => c !== v.myUnder || v.legal.length === 1);
  const opts = legal.length ? legal : v.legal;
  if (opts.length === 1) return opts[0];
  const rel = relations(v);
  const t = v.current!;
  const low = (cs: Card[]) => [...cs].sort((a, b) => cardPoints(a) - cardPoints(b) || power(a) - power(b))[0];
  const smear = (cs: Card[]) => [...cs].sort((a, b) => cardPoints(b) - cardPoints(a) || power(a) - power(b))[0];

  if (v.mode === 'leaster') return leasterPlay(v, opts);

  if (t.plays.length === 0) return lead(v, opts, rel);

  const led = t.ledSuit!;
  const win = currentWinner(v)!;
  const last = t.plays.length === SEATS - 1;
  const trickPts = t.plays.reduce((s, p) => s + cardPoints(p.card), 0);
  const winners = opts.filter((c) => beats(c, win, led)).sort((a, b) => power(a) - power(b));

  const winnerIsFriend = rel[win.seat] === 'friend' || (rel[win.seat] === 'unknown' && likelyDefenderWinning(v, win));
  if (winnerIsFriend) {
    const safe = last || !canBeBeaten(v, win.card, led, rel);
    if (safe) return smear(opts);
    // Shore up a friend with a sure winner if the trick is worth it.
    const sure = winners.filter((c) => !canBeBeaten(v, c, led, rel));
    if (sure.length && trickPts >= 10) return sure[0];
    return low(opts);
  }
  if (winners.length) {
    const sure = winners.filter((c) => last || !canBeBeaten(v, c, led, rel));
    if (sure.length) return trickPts + cardPoints(sure[0]) >= 4 || last ? sure[0] : low(opts);
    const amDefender = v.mode === 'normal' && v.seat !== v.picker && !v.iAmPartner;
    const pickerPlayed = t.plays.some((p) => p.seat === v.picker);
    if (amDefender && rel[win.seat] !== 'friend' && (pickerPlayed || win.seat === v.picker)) {
      // Don't let the picker's side walk with it: take it, with the strongest card if it's rich.
      if (trickPts >= 10) return winners[winners.length - 1];
      if (trickPts >= 3) return winners[0];
    }
    if (trickPts >= 10) return winners[winners.length - 1];
  }
  return low(opts);
}

function lead(v: SeatView, opts: Card[], rel: Rel[]): Card {
  const trumps = opts.filter(isTrump).sort((a, b) => power(b) - power(a));
  const fail = opts.filter((c) => !isTrump(c));
  const onPickerTeam = v.seat === v.picker || v.iAmPartner;
  const outstandingTrump = unseen(v).filter(isTrump);
  if (onPickerTeam) {
    if (trumps.length && outstandingTrump.length) {
      const top = trumps[0];
      if (!outstandingTrump.some((c) => power(c) > power(top))) return top; // boss trump: pull
      if (trumps.length >= 2) return trumps[trumps.length - 1];
    }
    // Cash a fail ace, else lead short fail low.
    const ace = fail.find((c) => c[0] === 'A');
    if (ace) return ace;
    if (fail.length) return shortSuitLow(fail);
    return trumps[trumps.length - 1] ?? opts[0];
  }
  // Defender: hunt the called suit, otherwise lead fail through the picker.
  const led = ledSuits(v);
  if (v.call && (v.call.kind === 'ace' || v.call.kind === 'ten') && !v.partnerRevealed) {
    const st = suitOf(v.call.card);
    const inCalled = fail.filter((c) => suitOf(c) === st);
    if (inCalled.length) return inCalled.sort((a, b) => cardPoints(a) - cardPoints(b))[0];
  }
  // Prefer a low card in a suit nobody has led yet; points only when there's no cheap lead.
  const fresh = fail.filter((c) => !led.has(suitOf(c)));
  const cheap = fresh.filter((c) => cardPoints(c) <= 4);
  if (cheap.length) return shortSuitLow(cheap);
  const ace = fresh.find((c) => c[0] === 'A');
  if (ace) return ace;
  if (fresh.length) return shortSuitLow(fresh);
  if (fail.length) return [...fail].sort((a, b) => cardPoints(a) - cardPoints(b) || power(a) - power(b))[0];
  return trumps[trumps.length - 1];
  void rel;
}

/** Fail suits that have already been led in a completed trick. */
function ledSuits(v: SeatView): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i < v.played.length; i += SEATS) {
    const c = v.played[i];
    if (c && !isTrump(c)) out.add(suitOf(c));
  }
  return out;
}

/**
 * As a defender who doesn't know the partner yet: if a non-picker has overtaken the picker's card
 * in this trick, they're almost certainly a fellow defender (partners rarely beat their picker).
 */
function likelyDefenderWinning(v: SeatView, win: Winning): boolean {
  if (v.mode !== 'normal' || v.picker === null || v.seat === v.picker || v.iAmPartner) return false;
  const plays = v.current?.plays ?? [];
  const pickerIdx = plays.findIndex((p) => p.seat === v.picker);
  const winIdx = plays.findIndex((p) => p.seat === win.seat);
  return pickerIdx >= 0 && winIdx > pickerIdx;
}

function shortSuitLow(fail: Card[]): Card {
  const by = (st: string) => fail.filter((c) => suitOf(c) === st);
  const suits = FAIL_SUITS.filter((st) => by(st).length).sort((a, b) => by(a).length - by(b).length);
  return by(suits[0]).sort((a, b) => cardPoints(a) - cardPoints(b) || power(a) - power(b))[0];
}

function leasterPlay(v: SeatView, opts: Card[]): Card {
  const t = v.current!;
  if (t.plays.length === 0) {
    return [...opts].sort((a, b) => cardPoints(a) - cardPoints(b) || power(a) - power(b))[0];
  }
  const win = currentWinner(v)!;
  const losers = opts.filter((c) => !beats(c, win, t.ledSuit!));
  // Need at least one trick to be eligible: take a cheap one late if we have none.
  if (v.trickCounts[v.seat] === 0 && v.trickNo >= 5) {
    const pts = t.plays.reduce((s, p) => s + cardPoints(p.card), 0);
    const winners = opts.filter((c) => beats(c, win, t.ledSuit!));
    if (winners.length && pts <= 4 && t.plays.length === SEATS - 1) return winners.sort((a, b) => cardPoints(a) - cardPoints(b))[0];
  }
  if (losers.length) return losers.sort((a, b) => cardPoints(b) - cardPoints(a) || power(b) - power(a))[0];
  return [...opts].sort((a, b) => cardPoints(a) - cardPoints(b) || power(b) - power(a))[0];
}
