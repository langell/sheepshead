import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES } from '../rules';
import { simulate } from './simulate';

describe('bot balance', () => {
  it('picker wins a realistic share (not a walkover)', () => {
    for (const variant of ['jack', 'ace'] as const) {
      const s = simulate({ ...DEFAULT_RULES, variant }, 2000, 11);
      const rate = s.pickerWins / (s.hands - s.leasters);
      console.log(variant, 'picker win rate', rate.toFixed(3), 'leasters', s.leasters);
      expect(rate).toBeLessThan(0.79);
      expect(rate).toBeGreaterThan(0.55);
    }
  });
});
