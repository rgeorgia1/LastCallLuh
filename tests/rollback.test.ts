import { describe, expect, it } from 'vitest';
import { RollbackController } from '../src/shared/rollback';
import { computeMatchChecksum, createMatchState, stepMatchTick } from '../src/shared/sim';
import { INPUT_HEAVY, INPUT_LEFT, INPUT_LIGHT, INPUT_RIGHT, INPUT_SPECIAL } from '../src/shared/types';

describe('RollbackController deterministic resimulation', () => {
  it('converges identically to zero-latency ground truth when remote inputs arrive 5 ticks late', () => {
    const seed = 424242;
    const truth = createMatchState('jenkins', 'd-rock', seed, 'main-bar', true);
    const p1Net = new RollbackController('jenkins', 'd-rock', seed, 0, 'main-bar', true);
    const p2Net = new RollbackController('jenkins', 'd-rock', seed, 1, 'main-bar', true);

    const p1History: number[] = [];
    const p2History: number[] = [];

    const totalTicks = 260;
    const latency = 5;

    for (let t = 0; t < totalTicks; t++) {
      const m1 = t > 75 && t % 19 === 0 ? INPUT_LIGHT : t > 75 && t % 41 === 0 ? INPUT_SPECIAL : INPUT_RIGHT;
      const m2 = t > 75 && t % 23 === 0 ? INPUT_HEAVY : INPUT_LEFT;
      p1History.push(m1);
      p2History.push(m2);

      stepMatchTick(truth, m1, m2);
      p1Net.advanceLocalTick(m1);
      p2Net.advanceLocalTick(m2);

      // Deliver inputs delayed by `latency` ticks with 3-tick tail redundancy
      if (t >= latency) {
        const deliverTick = t - latency;
        const start = Math.max(0, deliverTick - 2);
        const tail1 = p1History.slice(start, deliverTick + 1);
        const tail2 = p2History.slice(start, deliverTick + 1);
        p1Net.receiveRemoteInputs(start, tail2);
        p2Net.receiveRemoteInputs(start, tail1);
      }
    }

    // Deliver final buffered packets
    const finalStart = totalTicks - latency - 2;
    p1Net.receiveRemoteInputs(finalStart, p2History.slice(finalStart));
    p2Net.receiveRemoteInputs(finalStart, p1History.slice(finalStart));

    expect(p1Net.getRollbackCount()).toBeGreaterThan(0);
    expect(computeMatchChecksum(p1Net.getState())).toBe(computeMatchChecksum(truth));
    expect(computeMatchChecksum(p2Net.getState())).toBe(computeMatchChecksum(truth));
  });

  it('detects remote stall when peer lags beyond MAX_ROLLBACK_TICKS', () => {
    const ctrl = new RollbackController('ape', 'guyborg', 123, 0);
    for (let t = 0; t < 30; t++) {
      ctrl.advanceLocalTick(0);
    }
    expect(ctrl.isWaitingForRemote()).toBe(true);
    ctrl.receiveRemoteInputs(28, [0, 0]);
    expect(ctrl.isWaitingForRemote()).toBe(false);
  });
});
