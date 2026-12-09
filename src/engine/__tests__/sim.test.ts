import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES } from '../rules';
import { simulate } from './simulate';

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
