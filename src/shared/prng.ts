/**
 * Deterministic xorshift32 PRNG stored directly inside MatchState so snapshots
 * and rollback resimulation are 100% reproducible across browsers and tests.
 */
export function normalizeSeed(seed: number): number {
  const s = seed >>> 0;
  return s === 0 ? 0x9e3779b9 : s;
}

export function nextUint32(state: number): { value: number; nextState: number } {
  let x = normalizeSeed(state);
  x ^= (x << 13) >>> 0;
  x ^= x >>> 17;
  x ^= (x << 5) >>> 0;
  const next = x >>> 0;
  return { value: next, nextState: next };
}

export function nextFloat(state: number): { value: number; nextState: number } {
  const { value, nextState } = nextUint32(state);
  return { value: value / 4294967296, nextState };
}

export function pickFrom<T>(
  state: number,
  items: readonly T[],
): { item: T; nextState: number } {
  const { value, nextState } = nextUint32(state);
  const idx = value % items.length;
  const item = items[idx] ?? items[0]!;
  return { item, nextState };
}
