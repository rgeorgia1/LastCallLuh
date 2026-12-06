import { cloneMatchState, createMatchState, stepMatchTick } from './sim';
import type { FighterId, MatchState, PlayerSlot, StageId, TickEvent } from './types';

export const MAX_ROLLBACK_TICKS = 24;

interface SnapshotEntry {
  tick: number;
  state: MatchState;
}

/**
 * Deterministic GGPO-style rollback controller shared between online multiplayer
 * and unit tests. Stores a ring buffer of recent MatchState snapshots and
 * deduplicates emitted TickEvents so audio/VFX never double-fire on resimulation.
 */
export class RollbackController {
  private state: MatchState;
  private readonly localSlot: PlayerSlot;
  private readonly remoteSlot: PlayerSlot;

  private readonly localInputs = new Map<number, number>();
  private readonly remoteInputs = new Map<number, number>();
  private readonly snapshots = new Map<number, SnapshotEntry>();

  private lastConfirmedRemoteTick = -1;
  private lastKnownRemoteMask = 0;
  private lastEmittedEventTick = -1;
  private rollbackCount = 0;

  constructor(
    p1: FighterId,
    p2: FighterId,
    seed: number,
    localSlot: PlayerSlot,
    stageId: StageId = 'main-bar',
    skipVsSplash = false,
  ) {
    this.state = createMatchState(p1, p2, seed, stageId, skipVsSplash);
    this.localSlot = localSlot;
    this.remoteSlot = localSlot === 0 ? 1 : 0;
    this.saveSnapshot(0, this.state);
  }

  public getState(): MatchState {
    return this.state;
  }

  public getTick(): number {
    return this.state.tick;
  }

  public getRollbackCount(): number {
    return this.rollbackCount;
  }

  /**
   * True when the remote peer has drifted more than MAX_ROLLBACK_TICKS behind
   * (e.g. mobile Safari backgrounded) so the ahead client should briefly wait.
   */
  public isWaitingForRemote(): boolean {
    return this.state.tick - this.lastConfirmedRemoteTick > MAX_ROLLBACK_TICKS;
  }

  /**
   * Advances local simulation by one 60Hz tick using localMask and either the
   * confirmed remote mask or predicted last-known remote mask.
   */
  public advanceLocalTick(localMask: number): TickEvent[] {
    const tick = this.state.tick;
    this.localInputs.set(tick, localMask);
    const remoteMask = this.remoteInputs.get(tick) ?? this.lastKnownRemoteMask;

    const p1Mask = this.localSlot === 0 ? localMask : remoteMask;
    const p2Mask = this.localSlot === 1 ? localMask : remoteMask;

    const result = stepMatchTick(this.state, p1Mask, p2Mask);
    this.saveSnapshot(this.state.tick, this.state);
    this.pruneOldData(this.state.tick - MAX_ROLLBACK_TICKS - 4);

    if (tick > this.lastEmittedEventTick) {
      this.lastEmittedEventTick = tick;
      return result.events;
    }
    return [];
  }

  /**
   * Applies an incoming remote input packet (with up to 3-tick redundancy tail).
   * If any newly received input contradicts our prediction for an already-simulated
   * tick, rewinds to the earliest mismatched snapshot and resimulates deterministically.
   */
  public receiveRemoteInputs(baseTick: number, masks: readonly number[]): TickEvent[] {
    let earliestMismatch = Number.POSITIVE_INFINITY;

    for (let i = 0; i < masks.length; i++) {
      const tick = baseTick + i;
      const mask = masks[i]!;
      const prev = this.remoteInputs.get(tick);
      if (prev !== mask) {
        this.remoteInputs.set(tick, mask);
        if (tick < this.state.tick && tick < earliestMismatch) {
          earliestMismatch = tick;
        }
      }
      if (tick > this.lastConfirmedRemoteTick) {
        this.lastConfirmedRemoteTick = tick;
        this.lastKnownRemoteMask = mask;
      }
    }

    if (!Number.isFinite(earliestMismatch)) {
      return [];
    }

    const snap = this.snapshots.get(earliestMismatch);
    if (!snap) {
      return [];
    }

    // Rewind to earliestMismatch and fast-forward back to current tick
    const targetTick = this.state.tick;
    this.state = cloneMatchState(snap.state);
    this.rollbackCount++;

    const freshEvents: TickEvent[] = [];
    while (this.state.tick < targetTick) {
      const t = this.state.tick;
      const localMask = this.localInputs.get(t) ?? 0;
      const remoteMask = this.getRemoteMaskForResim(t);
      const p1Mask = this.localSlot === 0 ? localMask : remoteMask;
      const p2Mask = this.localSlot === 1 ? localMask : remoteMask;
      const res = stepMatchTick(this.state, p1Mask, p2Mask);
      this.saveSnapshot(this.state.tick, this.state);

      // Emit only newly discovered critical events (hits/parries/KOs) that weren't emitted
      if (t > this.lastEmittedEventTick) {
        this.lastEmittedEventTick = t;
        freshEvents.push(...res.events);
      }
    }

    return freshEvents;
  }

  /**
   * Returns a compact tail of the last N local input masks for delta+redundancy sending.
   */
  public getLocalInputTail(count = 3): { tick: number; masks: number[] } {
    const endTick = Math.max(0, this.state.tick - 1);
    const startTick = Math.max(0, endTick - count + 1);
    const masks: number[] = [];
    for (let t = startTick; t <= endTick; t++) {
      masks.push(this.localInputs.get(t) ?? 0);
    }
    return { tick: startTick, masks };
  }

  public getRemoteSlot(): PlayerSlot {
    return this.remoteSlot;
  }

  private getRemoteMaskForResim(tick: number): number {
    const exact = this.remoteInputs.get(tick);
    if (exact !== undefined) return exact;
    // Search backwards for most recent known remote input before tick
    for (let t = tick - 1; t >= tick - MAX_ROLLBACK_TICKS; t--) {
      const m = this.remoteInputs.get(t);
      if (m !== undefined) return m;
    }
    return this.lastKnownRemoteMask;
  }

  private saveSnapshot(tick: number, state: MatchState): void {
    this.snapshots.set(tick, { tick, state: cloneMatchState(state) });
  }

  private pruneOldData(minTick: number): void {
    if (minTick <= 0) return;
    for (const k of this.snapshots.keys()) {
      if (k < minTick) this.snapshots.delete(k);
    }
    for (const k of this.localInputs.keys()) {
      if (k < minTick) this.localInputs.delete(k);
    }
    for (const k of this.remoteInputs.keys()) {
      if (k < minTick) this.remoteInputs.delete(k);
    }
  }
}
