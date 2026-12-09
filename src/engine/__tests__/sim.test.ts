import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, RuleSet, SEATS } from '../rules';
import { act, newGame, nextHand, seeded, viewFor, GameState } from '../game';
import { botAction } from '../bot';

export function simulate(rules: RuleSet, hands: number, seed: number) {
  const rnd = seeded(seed);
  let g: GameState = newGame(rules, Array.from({ length: SEATS }, (_, i) => ({ name: `Bot ${i}`, bot: true })), rnd);
  const stats = { hands: 0, leasters: 0, alone: 0, pickerWins: 0, cracks: 0, recracks: 0, unknown: 0, tens: 0, schneider: 0, schwarz: 0 };
  for (let h = 0; h < hands; h++) {
    let guard = 0;
    while (g.hand.phase !== 'done') {
      const seat = g.hand.turn!;
      g = act(g, seat, botAction(viewFor(g, seat)));
      if (++guard > 200) throw new Error('hand did not finish');
    }
    const r = g.hand.result!;
    stats.hands++;
    expect(r.score.reduce((a, b) => a + b, 0)).toBe(0);
    expect(r.points.reduce((a, b) => a + b, 0)).toBe(120);
    expect(r.tricks.reduce((a, b) => a + b, 0)).toBe(6);
    if (r.mode === 'leaster') stats.leasters++;
    else {
      if (r.pickerWon) stats.pickerWins++;
      if (r.call?.kind === 'alone') stats.alone++;
      if (r.call && 'unknown' in r.call && r.call.unknown) stats.unknown++;
      if (r.call?.kind === 'ten') stats.tens++;
      if (r.schneider) stats.schneider++;
      if (r.schwarz) stats.schwarz++;
    }
    if (g.hand.crackedBy !== null) stats.cracks++;
    if (g.hand.recracked) stats.recracks++;
    g = nextHand(g, rnd);
  }
  expect(g.totals.reduce((a, b) => a + b, 0)).toBe(0);
  return stats;
}

describe('bot simulations', () => {
  for (const variant of ['jack', 'ace'] as const) {
    it(`plays 3000 legal ${variant} hands`, () => {
      const s = simulate({ ...DEFAULT_RULES, variant }, 3000, variant === 'jack' ? 1 : 2);
      const picked = s.hands - s.leasters;
      console.log(variant, { ...s, pickerWinRate: (s.pickerWins / picked).toFixed(2), leasterRate: (s.leasters / s.hands).toFixed(2) });
      expect(s.leasters).toBeGreaterThan(0);
      expect(s.cracks).toBeGreaterThan(0);
    });
  }
});
