// Where the boulders stand and how each faction's country has weathered them. Pure.
import { makeRng, type FactionId } from '../../bases/core/index.ts'

/** A rock of the siege: its middle, its circle's radius, how high it is, and the ground under it. */
export interface Rock { x: number; z: number; r: number; h: number; y: number }
/** One stone as it is drawn. `tone`: how light it is beside the others. */
export interface Stone extends Rock { shape: number; yaw: number; small: boolean; tone: number }

/** How `SiegeWorld.buildField` sets its rocks: wider than the circle, lower than the rock, sunk by its height. */
export const OLD = { wide: 1.12, high: 0.8, lift: 0.22 } as const

export const PLACE = {
  /** big shapes, and shapes of the loose stones */
  shapes: 3,
  smalls: 1,
  /** loose stones at a rock's foot, per metre of its radius; how big (m), and how far out from its side (m) */
  loose: 1.7,
  size: [0.14, 0.5],
  out: [-0.12, 0.7],
  /** the field is cut across into strips this deep (m), each drawn only while it is in view */
  strip: 60,
} as const

/** A rock's place read back from the matrix it was drawn with (columns, as three.js keeps them). */
export function rockAt(m: ArrayLike<number>, i: number): Rock {
  const o = i * 16
  const r = Math.hypot(m[o], m[o + 1], m[o + 2]) / OLD.wide
  const h = Math.hypot(m[o + 4], m[o + 5], m[o + 6]) / OLD.high
  return { x: m[o + 12], z: m[o + 14], r, h, y: m[o + 13] - h * OLD.lift }
}

/** Every stone of a field: a boulder for each rock, and loose ones round its foot. The same for the same seed. */
export function stonesFor(rocks: readonly Rock[], seed: number, ground: (x: number, z: number) => number): Stone[] {
  const rng = makeRng(seed + 90210)
  const P = PLACE
  const out: Stone[] = []
  rocks.forEach((q, i) => {
    // (as wide as the old rocks were drawn: a body stops well before the circle)
    out.push({ ...q, r: q.r * OLD.wide, shape: i % P.shapes, yaw: rng() * Math.PI * 2, small: false, tone: 0.88 + rng() * 0.24 })
    const n = Math.round(q.r * P.loose)
    const from = rng() * Math.PI * 2
    for (let k = 0; k < n; k++) {
      // (they lie in twos and threes where they fell, not in a ring)
      const a = from + (k % 3) * 0.32 + Math.floor(k / 3) * (1.9 + rng() * 0.8)
      const s = P.size[0] + (P.size[1] - P.size[0]) * rng() ** 2
      const d = q.r + P.out[0] + (P.out[1] - P.out[0]) * rng() + s * 0.5
      const x = q.x + Math.sin(a) * d
      const z = q.z + Math.cos(a) * d
      const yaw = rng() * Math.PI * 2
      const h = s * (0.6 + rng() * 0.5)
      const tone = 0.82 + rng() * 0.3
      const shape = k % P.smalls
      // none in the middle of another rock
      if (rocks.some((o) => o !== q && Math.hypot(o.x - x, o.z - z) < o.r)) continue
      out.push({ x, z, r: s, h, y: ground(x, z), shape, yaw, small: true, tone })
    }
  })
  return out
}

/** What the country does to its stone. Colours as they are seen (sRGB). */
export interface Weather {
  /** the stone's own colour over the scan's grey */
  stone: number
  /** what lies or grows on it: its colour, how much of it, and from how level a face on (0 upright, 1 level) */
  cover: number
  much: number
  level: [number, number]
  /** the soil splashed up its foot */
  soil: number
}
export const WEATHER: Readonly<Record<FactionId, Weather>> = {
  // lichen and moss
  stone: { stone: 0xc4c6c0, cover: 0x5f6b38, much: 0.75, level: [0.35, 0.85], soil: 0x5b4a33 },
  // frost and pale salt
  tide: { stone: 0xb9c4cc, cover: 0xdfe9ee, much: 0.7, level: [0.45, 0.9], soil: 0x5a5342 },
  // burnt, with ash on top
  flame: { stone: 0x84776f, cover: 0x57504c, much: 0.7, level: [0.3, 0.85], soil: 0x43332a },
  // sandstone under blown dust
  gale: { stone: 0xe0d2b4, cover: 0xd8c08c, much: 0.6, level: [0.4, 0.9], soil: 0x7d6743 },
}
