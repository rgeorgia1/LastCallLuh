import { describe, expect, it } from 'vitest';
import { computeMatchChecksum, createMatchState, stepMatchTick } from '../src/shared/sim';
import { FIGHTER_ROSTER } from '../src/shared/roster';
import {
  INPUT_BLOCK,
  INPUT_DASH,
  INPUT_HEAVY,
  INPUT_LEFT,
  INPUT_LIGHT,
  INPUT_RIGHT,
  INPUT_SPECIAL,
  INPUT_SUPER,
  INPUT_THROW,
  STAGE_LEFT,
  type FighterId,
} from '../src/shared/types';

function advancePastIntro(p1: FighterId, p2: FighterId, seed = 42) {
  const state = createMatchState(p1, p2, seed, 'main-bar', true);
  for (let i = 0; i < 80; i++) {
    stepMatchTick(state, 0, 0);
  }
  expect(state.phase).toBe('fighting');
  return state;
}

describe('Deterministic 60Hz FightSimulation', () => {
  it('is bit-for-bit deterministic for identical seeds and inputs', () => {
    const s1 = createMatchState('jenkins', 'doinsumfn', 998877);
    const s2 = createMatchState('jenkins', 'doinsumfn', 998877);

    for (let t = 0; t < 400; t++) {
      const m1 = t % 17 === 0 ? INPUT_LIGHT : t % 29 === 0 ? INPUT_SPECIAL : INPUT_RIGHT;
      const m2 = t % 23 === 0 ? INPUT_HEAVY : t % 13 === 0 ? INPUT_BLOCK : INPUT_LEFT;
      stepMatchTick(s1, m1, m2);
      stepMatchTick(s2, m1, m2);
      expect(computeMatchChecksum(s1)).toBe(computeMatchChecksum(s2));
    }
  });

  it('lands melee hits, builds Hype meter, and triggers block & tap-parry properly', () => {
    const state = advancePastIntro('jenkins', 'guyborg', 101);
    state.fighters[0].x = 430;
    state.fighters[1].x = 498;
    const startHp = state.fighters[1].hp;

    // P1 throws light jab while P2 is idle -> hit connects
    let hitSeen = false;
    for (let i = 0; i < 15; i++) {
      const res = stepMatchTick(state, i === 0 ? INPUT_LIGHT : 0, 0);
      if (res.events.some((e) => e.type === 'hit')) hitSeen = true;
    }
    expect(hitSeen).toBe(true);
    expect(state.fighters[1].hp).toBeLessThan(startHp);
    expect(state.fighters[0].meter).toBeGreaterThan(0);

    // Let hitstun expire, then P2 tap-parries P1's heavy swing
    for (let i = 0; i < 35; i++) stepMatchTick(state, 0, 0);
    state.fighters[0].x = 430;
    state.fighters[1].x = 496;
    const hpBeforeParry = state.fighters[1].hp;
    const meterBeforeParry = state.fighters[1].meter;
    let parrySeen = false;
    for (let i = 0; i < 20; i++) {
      const p1In = i === 0 ? INPUT_HEAVY : 0;
      const p2In = i === 8 ? INPUT_BLOCK : 0;
      const res = stepMatchTick(state, p1In, p2In);
      if (res.events.some((e) => e.type === 'parry')) parrySeen = true;
    }
    expect(parrySeen).toBe(true);
    expect(state.fighters[1].hp).toBe(hpBeforeParry);
    expect(state.fighters[1].meter).toBeGreaterThan(meterBeforeParry);
  });

  it('spawns and executes every fighter signature special and 100%-meter Super cleanly', () => {
    for (const def of FIGHTER_ROSTER) {
      const state = advancePastIntro(def.id, 'd-rock', 555);
      state.fighters[0].x = 360;
      state.fighters[1].x = 500;

      // Special
      let specialEvent = false;
      for (let i = 0; i < 80; i++) {
        const res = stepMatchTick(state, i === 0 ? INPUT_SPECIAL : 0, 0);
        if (res.events.some((e) => e.type === 'special')) specialEvent = true;
      }
      expect(specialEvent).toBe(true);
      expect(state.fighters[0].y).toBe(0);
      expect(state.fighters[0].action).toBe('idle');

      // Super at 100 meter
      state.fighters[0].meter = 100;
      state.fighters[0].x = 390;
      state.fighters[1].x = 495;
      let superEvent = false;
      for (let i = 0; i < 70; i++) {
        const res = stepMatchTick(state, i === 0 ? INPUT_SUPER : 0, 0);
        if (res.events.some((e) => e.type === 'super')) superEvent = true;
      }
      expect(superEvent).toBe(true);
      expect(state.fighters[0].meter).toBeLessThan(100);
    }
  });

  it('reaches comedic KO slow-mo, sets seasick vomit state, and awards round win', () => {
    const state = advancePastIntro('doinsumfn', 'jenkins', 777);
    state.fighters[0].x = 430;
    state.fighters[1].x = 498;
    state.fighters[1].hp = 40;

    let koSeen = false;
    for (let i = 0; i < 120; i++) {
      const res = stepMatchTick(state, i === 0 ? INPUT_HEAVY : 0, 0);
      if (res.events.some((e) => e.type === 'ko')) koSeen = true;
    }
    expect(koSeen).toBe(true);
    expect(state.fighters[1].sickMix).toBe(1);
    expect(state.wins[0]).toBe(1);
    expect(state.phase).toBe('round_over');
  });

  it('supports Dash, unblockable Barroom Collar Throw, and Corner Wall-Bounce + Jukebox Smash', () => {
    const state = advancePastIntro('jenkins', 'doinsumfn', 321);
    // 1. Forward Dash via INPUT_DASH
    let dashEvent = false;
    for (let i = 0; i < 6; i++) {
      const res = stepMatchTick(state, i === 0 ? INPUT_DASH : 0, 0);
      if (res.events.some((e) => e.type === 'dash')) dashEvent = true;
    }
    expect(dashEvent).toBe(true);

    // 2. Throw beats a holding-BLOCK opponent and triggers left corner Wall-Bounce + Jukebox Smash!
    for (let i = 0; i < 25; i++) stepMatchTick(state, 0, 0);
    state.fighters[0].x = STAGE_LEFT + 95;
    state.fighters[1].x = STAGE_LEFT + 30;
    state.fighters[0].facing = -1;
    state.fighters[1].facing = 1;
    const hpBefore = state.fighters[1].hp;

    let throwEvent = false;
    let wallBounce = false;
    let jukeboxSmash = false;
    for (let i = 0; i < 40; i++) {
      const res = stepMatchTick(state, i === 0 ? INPUT_THROW : 0, INPUT_BLOCK);
      if (res.events.some((e) => e.type === 'throw')) throwEvent = true;
      if (res.events.some((e) => e.type === 'wall_bounce')) wallBounce = true;
      if (res.events.some((e) => e.type === 'jukebox_smash')) jukeboxSmash = true;
    }
    expect(throwEvent).toBe(true);
    expect(wallBounce).toBe(true);
    expect(jukeboxSmash).toBe(true);
    expect(state.fighters[1].hp).toBeLessThan(hpBefore);
    expect(state.stageDamage.jukeboxHits).toBeGreaterThanOrEqual(1);
  });
});
