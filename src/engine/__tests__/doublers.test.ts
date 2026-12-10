import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, SEATS, applyAction } from '../rules';
import { GameState, act, newGame, nextHand, seeded, viewFor } from '../game';
import { botAction } from '../bot';

const rnd = seeded(9);
const allPass = (g: GameState) => { for (let i = 0; i < SEATS; i++) g = act(g, g.hand.turn!, { type: 'pass' }); return g; };

describe('doublers', () => {
  const fresh = () => newGame({ ...DEFAULT_RULES, noPick: 'doublers' }, Array.from({ length: SEATS }, (_, i) => ({ name: `B${i}`, bot: true })), rnd);

  it('everyone passing throws the hand in and doubles the next one, stacking', () => {
    let g = allPass(fresh());
    expect(g.hand.phase).toBe('done');
    expect(g.hand.result!.mode).toBe('doubler');
    expect(g.hand.result!.score.every((x) => x === 0)).toBe(true);
    g = nextHand(g, rnd);
    expect(g.hand.multiplier).toBe(2);
    g = nextHand(allPass(g), rnd);
    expect(g.hand.multiplier).toBe(4);
  });

  it('the doubled hand pays double, then stakes reset', () => {
    let g = nextHand(allPass(fresh()), rnd);
    // Seat to act picks; bots play out the rest.
    g = act(g, g.hand.turn!, { type: 'pick' });
    while (g.hand.phase !== 'done') { const s = g.hand.turn!; g = act(g, s, botAction(viewFor(g, s))); }
    const r = g.hand.result!;
    expect(r.multiplier).toBeGreaterThanOrEqual(2);
    expect(Math.abs(r.score[r.picker!]) % 2).toBe(0);
    g = nextHand(g, rnd);
    expect(g.hand.multiplier).toBe(1);
  });

  it('leaster tables still play a Leaster', () => {
    let g = newGame(DEFAULT_RULES, Array.from({ length: SEATS }, (_, i) => ({ name: `B${i}`, bot: true })), rnd);
    g = allPass(g);
    expect(g.hand.mode).toBe('leaster');
    expect(g.hand.phase).toBe('playing');
    void applyAction;
  });
});
