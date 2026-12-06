import { describe, expect, it } from 'vitest';
import { CpuController } from '../src/shared/cpuAi';
import { createMatchState, stepMatchTick } from '../src/shared/sim';

describe('CpuController stability & combat behavior', () => {
  it('runs a full CPU vs CPU brawl across thousands of ticks without NaN or crashes', () => {
    const state = createMatchState('jenkins', 'ape', 8842);
    const ai1 = new CpuController('buzzed', 111);
    const ai2 = new CpuController('blackout', 222);

    let hits = 0;
    for (let t = 0; t < 3600; t++) {
      const m1 = ai1.computeInput(state, 0);
      const m2 = ai2.computeInput(state, 1);
      expect(m1).toBeGreaterThanOrEqual(0);
      expect(m1).toBeLessThanOrEqual(2047);
      expect(m2).toBeGreaterThanOrEqual(0);
      expect(m2).toBeLessThanOrEqual(2047);

      const res = stepMatchTick(state, m1, m2);
      for (const e of res.events) {
        if (e.type === 'hit') hits++;
      }

      for (const f of state.fighters) {
        expect(Number.isFinite(f.x)).toBe(true);
        expect(Number.isFinite(f.y)).toBe(true);
        expect(f.hp).toBeGreaterThanOrEqual(0);
      }
      if (state.phase === 'match_over') break;
    }

    expect(hits).toBeGreaterThan(5);
  });
});
