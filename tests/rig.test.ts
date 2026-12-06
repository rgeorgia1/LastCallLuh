import { describe, expect, it } from 'vitest';
import { FIGHTER_ROSTER } from '../src/shared/roster';
import { createMatchState } from '../src/shared/sim';
import {
  buildFighterRigQuads,
  FIGHTER_PROFILES,
  resolveBoneEnd,
} from '../src/client/render/FighterRig';

describe('FighterRig hierarchical 2.5D skeleton & unique outfits', () => {
  it('assigns every fighter a unique torso outfit and valid bone geometry', () => {
    const torsoKeys = new Set<string>();
    const match = createMatchState('jenkins', 'doinsumfn', 42);

    for (const def of FIGHTER_ROSTER) {
      const prof = FIGHTER_PROFILES[def.id];
      torsoKeys.add(prof.torsoKey);

      const f = { ...match.fighters[0], id: def.id };
      const quads = buildFighterRigQuads(f, 1.25, `head_${def.id}`);
      expect(quads.length).toBeGreaterThanOrEqual(11);
      for (const q of quads) {
        expect(Number.isFinite(q.cx)).toBe(true);
        expect(Number.isFinite(q.cy)).toBe(true);
        expect(Number.isFinite(q.rot)).toBe(true);
        expect(q.w).toBeGreaterThan(0);
        expect(q.h).toBeGreaterThan(0);
      }
    }

    expect(torsoKeys.size).toBe(5);
  });

  it('preserves exact bone length under resolveBoneEnd for both facing directions', () => {
    const start = { x: 400, y: 320 };
    const len = 30;
    for (const facing of [1, -1] as const) {
      for (const ang of [0, Math.PI * 0.5, -Math.PI * 0.4, Math.PI]) {
        const end = resolveBoneEnd(start, ang, len, facing);
        expect(Math.hypot(end.x - start.x, end.y - start.y)).toBeCloseTo(len, 4);
      }
    }
  });
});
