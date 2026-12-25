// A table of keys read at any second: one smooth line through all of them that never swings past a key (what is set down on
// the ground stays there). Pure, and allocates nothing.
import type { Key } from './figures.ts'

/** The slope at key `i` of number `c`: none at an end and at a turning point, else the gentler way through (Fritsch-Carlson). */
function slope(keys: readonly Key[], i: number, c: number): number {
  if (i <= 0 || i >= keys.length - 1) return 0
  const [a, b, d] = [keys[i - 1], keys[i], keys[i + 1]]
  const h0 = b[0] - a[0]
  const h1 = d[0] - b[0]
  const s0 = (b[c] - a[c]) / h0
  const s1 = (d[c] - b[c]) / h1
  if (s0 * s1 <= 0) return 0
  return (3 * (h0 + h1)) / ((2 * h1 + h0) / s0 + (h1 + 2 * h0) / s1)
}

/** Number `c` (from 1) of the table at second `t`. */
export function at(keys: readonly Key[], t: number, c: number): number {
  const last = keys.length - 1
  if (t <= keys[0][0]) return keys[0][c]
  if (t >= keys[last][0]) return keys[last][c]
  let i = 0
  while (t >= keys[i + 1][0]) i++
  const a = keys[i]
  const b = keys[i + 1]
  const h = b[0] - a[0]
  const u = (t - a[0]) / h
  const v = 1 - u
  return a[c] * v * v * (1 + 2 * u) + b[c] * u * u * (1 + 2 * v) + h * u * v * (slope(keys, i, c) * v - slope(keys, i + 1, c) * u)
}
