import { describe, expect, it } from 'vitest';
import { Card, TRUMP_ORDER, fullDeck, isTrump, sumPoints } from '../cards';
import { HandState, applyAction, legalCalls, legalPlays, scoreLeaster, scoreNormal, trickWinner } from '../rules';
import { deal, finished, pickBy, rest, run } from './helpers';

// A fixed deal (dealer = seat 4, so seat 0 acts first).
const H: Card[][] = [
  ['QC', 'JD', 'AD', '9C', '8S', '7H'],
  ['AC', 'TC', 'KC', 'QS', '9S', '7S'],
  ['QH', 'JC', 'TD', '8C', 'TS', 'KS'],
  ['AS', 'AH', 'QD', 'JS', '9D', '8D'],
  ['TH', 'KH', '9H', '8H', 'JH', '7D'],
];
const BLIND: Card[] = ['KD', '7C'];

const ace = (card: Card, unknown = false) => ({ kind: 'ace' as const, card, unknown });

/** Force a fresh trick led by `leader` (unit-testing legality mid-hand). */
function leadBy(s: HandState, leader: number): HandState {
  return { ...s, turn: leader, current: { leader, plays: [], winner: null, ledSuit: null } };
}

describe('deck', () => {
  it('has 32 cards, 14 trump, 120 points', () => {
    expect(fullDeck()).toHaveLength(32);
    expect(fullDeck().filter(isTrump)).toHaveLength(14);
    expect(sumPoints(fullDeck())).toBe(120);
  });
  it('queens and jacks are trump, not their printed suit', () => {
    expect(isTrump('QH')).toBe(true);
    expect(isTrump('JC')).toBe(true);
    expect(isTrump('7D')).toBe(true);
    expect(isTrump('AH')).toBe(false);
  });
  it('deals 6 to each player and 2 to the blind', () => {
    const s = deal(H, BLIND);
    expect(s.hands.map((h) => h.length)).toEqual([6, 6, 6, 6, 6]);
    expect(s.blind).toEqual(BLIND);
    expect(s.turn).toBe(0);
  });
});

describe('trick winner', () => {
  const t = (plays: [number, Card][]) => {
    const s = deal(H, BLIND);
    return trickWinner(s, { leader: plays[0][0], plays: plays.map(([seat, card]) => ({ seat, card })), winner: null, ledSuit: isTrump(plays[0][1]) ? 'T' : (plays[0][1][1] as 'C') });
  };
  it('follows the full trump order', () => {
    for (let i = 0; i < TRUMP_ORDER.length - 1; i++) {
      expect(t([[0, TRUMP_ORDER[i + 1]], [1, TRUMP_ORDER[i]]])).toBe(1);
    }
  });
  it('lowest trump beats an ace of a fail suit', () => {
    expect(t([[0, 'AC'], [1, '7D']])).toBe(1);
  });
  it('off-suit fail cannot win; 10 ranks above king', () => {
    expect(t([[0, 'KC'], [1, 'AS'], [2, 'TC']])).toBe(2);
  });
});

describe('picking and Leaster', () => {
  it('picker takes the blind', () => {
    const s = pickBy(deal(H, BLIND), 2);
    expect(s.picker).toBe(2);
    expect(s.hands[2]).toHaveLength(8);
    expect(s.phase).toBe('calling');
    expect(s.passed).toEqual([0, 1]);
  });
  it('all five passing starts a Leaster led by the player left of the dealer', () => {
    let s = deal(H, BLIND);
    for (let i = 0; i < 5; i++) s = applyAction(s, s.turn!, { type: 'pass' });
    expect(s.mode).toBe('leaster');
    expect(s.phase).toBe('playing');
    expect(s.turn).toBe(0);
  });
  it('Leaster: lowest points with at least one trick wins; blind goes to last trick', () => {
    const s = deal(H, BLIND);
    const leaster: HandState = {
      ...s, mode: 'leaster', phase: 'done', blind: ['KD', '7C'],
      taken: [['7H', '8S', '9C', '7S', '9S'], ['AC', 'TC'], ['AS', 'AH'], [], ['8D', '9D', 'QH', 'KH', 'TH']],
      tricks: [0, 1, 2, 4, 4, 4].map((w) => ({ leader: 0, plays: [], winner: w, ledSuit: 'T' as const })),
    };
    const r = scoreLeaster(leaster);
    // Seat 3 took no tricks (0 points) so isn't eligible. Seat 0 has 0 points → wins.
    expect(r.leasterWinners).toEqual([0]);
    expect(r.points[4]).toBe(3 + 4 + 10 + 4); // QH+KH+TH plus blind KD(4)+7C(0)
    expect(r.score).toEqual([4, -1, -1, -1, -1]);
  });
});

describe('Jack of Diamonds variant', () => {
  it('partner is whoever holds the J♦', () => {
    const s = pickBy(deal(H, BLIND), 2);
    expect(legalCalls(s)).toEqual([{ kind: 'jack', card: 'JD' }, { kind: 'alone' }]);
    const c = applyAction(s, 2, { type: 'call', call: { kind: 'jack', card: 'JD' } });
    expect(c.partner).toBe(0);
  });
  it('picker holding J♦ calls up the next jack', () => {
    const s = pickBy(deal(H, BLIND), 0);
    expect(legalCalls(s)).toEqual([{ kind: 'jack', card: 'JH' }, { kind: 'alone' }]);
    const c = applyAction(s, 0, { type: 'call', call: { kind: 'jack', card: 'JH' } });
    expect(c.partner).toBe(4);
  });
  it('holding J♦ and J♥ calls up the J♠; holding all four jacks means alone', () => {
    const s = pickBy(deal(H, BLIND), 0);
    expect(legalCalls({ ...s, hands: s.hands.map((h, i) => (i === 0 ? [...h, 'JH'] : h)) })[0]).toEqual({ kind: 'jack', card: 'JS' });
    expect(legalCalls({ ...s, hands: s.hands.map((h, i) => (i === 0 ? [...h, 'JH', 'JS', 'JC'] : h)) })).toEqual([{ kind: 'alone' }]);
  });
  it('rejects calling an illegal jack', () => {
    const s = pickBy(deal(H, BLIND), 2);
    expect(() => applyAction(s, 2, { type: 'call', call: { kind: 'jack', card: 'JH' } })).toThrow();
  });
});

describe('Call an Ace variant', () => {
  const R = { variant: 'ace' as const };
  const picked = () => pickBy(deal(H, BLIND, R), 0); // seat 0: QC JD AD 9C 8S 7H + KD 7C

  it('can call an ace you do not hold in a suit you do hold', () => {
    expect(legalCalls(picked())).toEqual([ace('AC'), ace('AS'), ace('AH'), { kind: 'alone' }]);
  });
  it('cannot call an ace you hold, or a suit you are void in', () => {
    const s = pickBy(deal(H, BLIND, R), 3); // seat 3: AS AH QD JS 9D 8D + KD 7C → only clubs callable
    expect(legalCalls(s)).toEqual([ace('AC'), { kind: 'alone' }]);
  });
  it('must keep a hold card when burying', () => {
    const s = applyAction(picked(), 0, { type: 'call', call: ace('AC') });
    expect(s.partner).toBe(1);
    expect(() => applyAction(s, 0, { type: 'bury', cards: ['9C', '7C'] })).toThrow(/hold card/);
    expect(() => applyAction(s, 0, { type: 'bury', cards: ['8S', '7H'] })).not.toThrow();
  });
  it('holding all three fail aces lets you call a ten', () => {
    const s = picked();
    const all = { ...s, hands: s.hands.map((h, i) => (i === 0 ? ['AC', 'AS', 'AH', 'QC', 'JD', 'AD', '9C', 'TS'] as Card[] : h)) };
    expect(legalCalls(all)).toEqual([{ kind: 'ten', card: 'TC', unknown: false }, { kind: 'ten', card: 'TH', unknown: false }, { kind: 'alone' }]);
  });
  it('with no possible hold card, an "unknown" call sets a card face down', () => {
    const s = picked();
    const noHold = { ...s, hands: s.hands.map((h, i) => (i === 0 ? ['QC', 'JD', 'AD', 'KD', 'AC', 'KC', 'QS', '7D'] as Card[] : h)) };
    expect(legalCalls(noHold)).toEqual([ace('AS', true), ace('AH', true), { kind: 'alone' }]);
    expect(() => applyAction(noHold, 0, { type: 'call', call: ace('AS', true) })).toThrow(/face down/);
    const c = applyAction(noHold, 0, { type: 'call', call: ace('AS', true), under: 'KC' });
    expect(c.underCard).toBe('KC');
    expect(c.hands[0]).not.toContain('KC');
    expect(c.hands[0]).toHaveLength(7);
  });

  describe('play restrictions', () => {
    // seat 0 calls A♣, buries 8♠ 7♥ → keeps 9♣ 7♣. Seat 1 is partner (A♣ T♣ K♣).
    const ready = () => run(picked(), [[0, { type: 'call', call: ace('AC') }], [0, { type: 'bury', cards: ['8S', '7H'] }]]);

    it('no one passed before the first-seat picker, so there is no cracking', () => {
      expect(ready().phase).toBe('playing');
    });
    it('partner must play the called ace when the called suit is led', () => {
      const s = run(ready(), [[0, { type: 'play', card: '9C' }]]);
      expect(legalPlays(s, 1)).toEqual(['AC']);
      expect(s.calledSuitLed).toBe(false); // lifts after this trick
    });
    it('partner cannot lead a small card of the called suit', () => {
      const s = leadBy(ready(), 1);
      expect(legalPlays(s, 1).sort()).toEqual(['7S', '9S', 'AC', 'QS'].sort());
    });
    it('partner cannot throw off the called ace', () => {
      const s = run(leadBy(ready(), 4), [[4, { type: 'play', card: 'TH' }]]);
      // seat 0 next; skip to seat 1 by forcing turn
      const at1 = { ...s, turn: 1 };
      expect(legalPlays(at1, 1)).not.toContain('AC');
    });
    it('picker cannot throw off the last hold card', () => {
      const s = run(picked(), [[0, { type: 'call', call: ace('AC') }], [0, { type: 'bury', cards: ['7C', '7H'] }]]);
      const t = run(leadBy(s, 4), [[4, { type: 'play', card: 'TH' }]]);
      expect(legalPlays(t, 0).sort()).toEqual(['8S', 'AD', 'JD', 'KD', 'QC'].sort());
    });
    it('picker with two hold cards may throw one off', () => {
      const t = run(leadBy(ready(), 4), [[4, { type: 'play', card: 'TH' }]]);
      expect(legalPlays(t, 0)).toContain('9C');
    });
    it('restrictions lift once the called suit has been led', () => {
      let s = run(ready(), [[0, { type: 'play', card: '9C' }], [1, { type: 'play', card: 'AC' }], [2, { type: 'play', card: '8C' }], [3, { type: 'play', card: '8D' }], [4, { type: 'play', card: '7D' }]]);
      expect(s.partnerRevealed).toBe(true);
      expect(s.calledSuitLed).toBe(true);
      expect(s.tricks[0].winner).toBe(3); // 8♦ trumps the A♣ and beats 7♦
      s = leadBy({ ...s, current: null } as HandState, 1);
      expect(legalPlays(s, 1)).toContain('TC');
    });
  });

  it('unknown: picker must play the under card when the called suit is led, and it cannot win', () => {
    const base = pickBy(deal(H, BLIND, R), 0);
    // Give seat 0 a hand with no spades/hearts; call A♠ unknown with K♣ under.
    let s: HandState = { ...base, hands: base.hands.map((h, i) => (i === 0 ? ['QC', 'JD', 'AD', 'KD', 'AC', 'KC', '9C', '7C'] as Card[] : h)) };
    // Make it consistent: seat 1 gets the 8S/7H seat 0 gave up, and gives up its AC/KC.
    s.hands[1] = ['8S', '7H', 'TC', 'QS', '9S', '7S'];
    s = run(s, [[0, { type: 'call', call: ace('AS', true), under: 'KC' }], [0, { type: 'bury', cards: ['9C', '7C'] }]]);
    expect(s.partner).toBe(3);
    s = leadBy(s, 1);
    s = run(s, [[1, { type: 'play', card: '9S' }]]);
    expect(legalPlays(s, 2)).toEqual(['TS', 'KS']);
    s = run(s, [[2, { type: 'play', card: 'KS' }]]);
    expect(legalPlays(s, 3)).toEqual(['AS']);
    s = run(s, [[3, { type: 'play', card: 'AS' }], [4, { type: 'play', card: '8H' }]]);
    expect(legalPlays(s, 0)).toEqual(['KC']);
    s = run(s, [[0, { type: 'play', card: 'KC' }]]);
    expect(s.tricks[0].winner).toBe(3);
    expect(s.taken[3]).toContain('KC');
  });
});

describe('cracking', () => {
  it('a player who passed may crack; picker may re-crack; stakes double each time', () => {
    let s = pickBy(deal(H, BLIND), 2);
    s = run(s, [[2, { type: 'call', call: { kind: 'jack', card: 'JD' } }], [2, { type: 'bury', cards: ['KD', '7C'] }]]);
    expect(s.phase).toBe('cracking');
    expect(s.turn).toBe(0);
    expect(() => applyAction(s, 0, { type: 'recrack' })).toThrow();
    s = run(s, [[0, { type: 'noCrack' }], [1, { type: 'crack' }]]);
    expect(s.multiplier).toBe(2);
    expect(s.turn).toBe(2);
    s = run(s, [[2, { type: 'recrack' }]]);
    expect(s.multiplier).toBe(4);
    expect(s.phase).toBe('playing');
  });
  it('players after the picker never passed, so cannot crack', () => {
    let s = pickBy(deal(H, BLIND), 1);
    s = run(s, [[1, { type: 'call', call: { kind: 'jack', card: 'JD' } }], [1, { type: 'bury', cards: ['KD', '7C'] }]]);
    expect(s.turn).toBe(0);
    s = run(s, [[0, { type: 'noCrack' }]]);
    expect(s.phase).toBe('playing');
  });
  it('can be switched off', () => {
    let s = pickBy(deal(H, BLIND, { cracking: false }), 2);
    s = run(s, [[2, { type: 'call', call: { kind: 'jack', card: 'JD' } }], [2, { type: 'bury', cards: ['KD', '7C'] }]]);
    expect(s.phase).toBe('playing');
  });
});

describe('scoring', () => {
  const P61: Card[] = ['AC', 'AS', 'AH', 'TC', 'TS', 'KC', 'KS'];
  const P60: Card[] = ['AC', 'AS', 'AH', 'TC', 'TS', 'KC', 'QC'];
  const P91: Card[] = ['AC', 'AS', 'AH', 'AD', 'TC', 'TS', 'TH', 'TD', 'KC', 'QC'];
  const P90: Card[] = ['AC', 'AS', 'AH', 'AD', 'TC', 'TS', 'TH', 'TD', 'QC', 'QS'];
  const P31: Card[] = ['AC', 'TC', 'TS'];
  const P30: Card[] = ['TC', 'TS', 'TH'];
  const score = (pickerCards: Card[], o: { partner?: number | null; winners?: number[]; multiplier?: number; rules?: object } = {}) => {
    const partner = o.partner === undefined ? 1 : o.partner;
    const taken: Card[][] = [pickerCards, [], [], rest(pickerCards), []];
    return scoreNormal(finished({ picker: 0, partner, taken, trickWinners: o.winners ?? [0, 0, 0, 3, 3, 3], multiplier: o.multiplier, rules: o.rules }));
  };

  it('61 wins: picker +2, partner +1, defenders −1', () => {
    const r = score(P61);
    expect(r.pickerWon).toBe(true);
    expect(r.score).toEqual([2, 1, -1, -1, -1]);
  });
  it('60 loses', () => {
    const r = score(P60);
    expect(r.pickerWon).toBe(false);
    expect(r.score).toEqual([-2, -1, 1, 1, 1]);
  });
  it('91 is schneider (double); 90 is not', () => {
    expect(score(P91).score).toEqual([4, 2, -2, -2, -2]);
    expect(score(P90).schneider).toBe(false);
  });
  it('picker with 30 is schneidered; 31 is not', () => {
    expect(score(P30).score).toEqual([-4, -2, 2, 2, 2]);
    expect(score(P31).schneider).toBe(false);
  });
  it('taking every trick is triple; taking none is triple the other way', () => {
    expect(score(fullDeck(), { winners: [0, 0, 0, 0, 0, 0] }).score).toEqual([6, 3, -3, -3, -3]);
    const none = scoreNormal(finished({ picker: 0, partner: 1, taken: [[], [], fullDeck(), [], []], trickWinners: [2, 2, 2, 2, 2, 2] }));
    expect(none.score).toEqual([-6, -3, 3, 3, 3]);
  });
  it('going alone pays the picker 4 units', () => {
    expect(score(P61, { partner: null }).score).toEqual([4, -1, -1, -1, -1]);
  });
  it('crack doubles, re-crack quadruples, and cents follow', () => {
    const r = score(P61, { multiplier: 4, rules: { centsPerPoint: 25 } });
    expect(r.score).toEqual([8, 4, -4, -4, -4]);
    expect(r.cents).toEqual([200, 100, -100, -100, -100]);
  });
  it('bury counts for the picker', () => {
    const taken: Card[][] = [['AC', 'AS', 'AH', 'TC', 'TS'], [], [], rest(['AC', 'AS', 'AH', 'TC', 'TS', 'KC', 'KS']), []];
    const r = scoreNormal(finished({ picker: 0, partner: 1, taken, bury: ['KC', 'KS'], trickWinners: [0, 0, 3, 3, 3, 3] }));
    expect(r.pickerTeamPoints).toBe(61);
  });
  it('optional double-on-the-bump', () => {
    expect(score(P60, { rules: { doubleOnBump: true } }).score).toEqual([-4, -2, 2, 2, 2]);
  });
});
