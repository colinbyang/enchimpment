/** Mulberry32: a tiny seeded random generator. Returns [value in 0..1, next state]. */
export function nextRandom(state: number): [number, number] {
  const next = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(next ^ (next >>> 15), 1 | next);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, next];
}

export type Random = () => number;

export function makeRandom(seed: number): Random {
  let state = seed;
  return () => {
    const [value, next] = nextRandom(state);
    state = next;
    return value;
  };
}

export function pick<T>(items: T[], random: Random): T {
  return items[Math.floor(random() * items.length)];
}
