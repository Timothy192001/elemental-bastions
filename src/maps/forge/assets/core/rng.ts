/** Deterministic random numbers. Nothing in this module uses Math.random. */

export interface Rng {
  /** Uniform in [0, 1). */
  next(): number;
  range(min: number, max: number): number;
  /** Integer in [0, n). */
  int(n: number): number;
  /** Symmetric jitter in [-amount, amount). */
  jitter(amount: number): number;
}

export function hashString(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Combine any mix of numbers and strings into one 32-bit seed. */
export function seedFrom(...parts: (number | string)[]): number {
  return hashString(parts.join('\u0001'));
}

export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  const next = (): number => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (min, max) => min + (max - min) * next(),
    int: (n) => Math.floor(next() * n),
    jitter: (amount) => (next() * 2 - 1) * amount,
  };
}
