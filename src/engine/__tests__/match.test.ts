import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, SEATS } from '../rules';
import { GameState, act, callLastRound, cancelLastRound, handsLeft, newGame, nextHand, seeded, viewFor } from '../game';
import { botAction } from '../bot';
import { sumPoints } from '../cards';

const rnd = seeded(42);
const fresh = () => newGame(DEFAULT_RULES, Array.from({ length: SEATS }, (_, i) => ({ name: `B${i}`, bot: true })), rnd);
function finishHand(g: GameState) {
  while (g.hand.phase !== 'done') { const s = g.hand.turn!; g = act(g, s, botAction(viewFor(g, s))); }
  return g;
}

describe('last round', () => {
  it('called during hand 2 plays through hand 5 so everyone deals once', () => {
    let g = nextHand(finishHand(fresh()), rnd); // hand 2 in progress
    g = callLastRound(g);
    expect(g.endAfterHand).toBe(5);
    expect(handsLeft(g)).toBe(3);
    const dealers: number[] = [];
    for (let h = 2; h <= 5; h++) {
      g = finishHand(g);
      dealers.push(g.hand.dealer);
      if (h < 5) { expect(g.over).toBeFalsy(); g = nextHand(g, rnd); }
    }
    expect(g.over).toBe(true);
    expect(() => nextHand(g, rnd)).toThrow(/over/);
    expect(viewFor(g, 0).matchOver).toBe(true);
    expect(g.history).toHaveLength(5);
  });

  it('called on a hand that completes a round ends after that hand', () => {
    let g = fresh();
    for (let h = 1; h < 5; h++) g = nextHand(finishHand(g), rnd);
    g = finishHand(callLastRound(g)); // hand 5
    expect(g.over).toBe(true);
  });

  it('called between hands at a round boundary ends right away', () => {
    let g = fresh();
    for (let h = 1; h < 5; h++) g = nextHand(finishHand(g), rnd);
    g = callLastRound(finishHand(g));
    expect(g.over).toBe(true);
  });

  it('can be cancelled before the match ends', () => {
    let g = callLastRound(fresh());
    g = cancelLastRound(g);
    expect(g.endAfterHand).toBeNull();
    g = finishHand(g);
    for (let h = 1; h < 6; h++) g = finishHand(nextHand(g, rnd));
    expect(g.over).toBeFalsy();
  });
});

describe('the count', () => {
  it('shows every card once the hand is over, and nothing before', () => {
    let g = fresh();
    expect(viewFor(g, 0).takenCards).toBeNull();
    g = finishHand(g);
    const v = viewFor(g, 1);
    const all = [...v.takenCards!.flat(), ...(v.bury ?? []), ...(v.blindCards ?? [])];
    expect(new Set(all).size).toBe(32);
    expect(sumPoints(all)).toBe(120);
  });
});
