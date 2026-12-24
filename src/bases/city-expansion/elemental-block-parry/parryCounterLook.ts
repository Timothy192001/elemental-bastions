// How the four counter bursts move (pure): every piece's place is worked out from its number and the burst's age, so nothing
// is kept or added up per piece and a burst looks the same at any frame rate. Drawn by parryCounterVfx.ts.
//
// A burst has its own space: x to its left, y up from the ground, z out toward the attacker. Metres and seconds.
import type { FactionId } from '../../core/index.ts'

export type VfxTier = 'low' | 'medium' | 'high'

export const BURST = {
  /** bursts under way at once; the oldest makes room */
  most: 4,
  life: { flame: 0.75, tide: 1.2, stone: 1.25, gale: 0.95 } satisfies Record<FactionId, number>,
  /** how far in front of the chest, and how high, the blow is met */
  reach: 0.75,
  chest: 1.25,
  /** no particles for bursts further from the camera than this */
  far: 45,

  // Flame: a ring of fire flares off the guard, facing the attacker, and one runs out along the ground
  flame: { r0: 0.3, r1: 1.9, ground: 3.2, life: 0.5 },
  // Tide: a curved wall of ice plates is there at once, and shatters outward
  tide: { r: 1.0, arc: 1.9, height: 2.15, form: 0.07, hold: 0.17, speed: 5.2, up: 2.4, gravity: 9.8 },
  // Stone: slabs burst up all round but the back, stand while the pulse runs out, and sink
  stone: { r: 1.15, arc: 4.0, height: 1.3, rise: 0.11, hold: 0.5, sink: 0.45, heave: 0.35, pulse: 4.2, chip: 4.6 },
  // Gale: a whirl spins up round the defender, opens, and flings itself off
  gale: { r0: 0.75, r1: 1.75, height: 2.3, spin: 3.2 },
} as const

/** What each picture quality draws of one burst: only counts change, never a shader. */
export const BURST_TIERS: Readonly<Record<VfxTier, { columns: number; rows: number; slabs: number; chips: number; motes: number }>> = {
  low: { columns: 5, rows: 3, slabs: 7, chips: 8, motes: 0.35 },
  medium: { columns: 8, rows: 5, slabs: 9, chips: 16, motes: 0.7 },
  high: { columns: 10, rows: 6, slabs: 11, chips: 26, motes: 1 },
}

export interface Piece {
  x: number
  y: number
  z: number
  /** turns about y, then x, then z */
  yaw: number
  pitch: number
  roll: number
  /** size to its left, up, and out */
  sx: number
  sy: number
  sz: number
}
export function makePiece(): Piece {
  return { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, sx: 0, sy: 0, sz: 0 }
}

/** A fixed number 0..1 for a piece, by burst and by what it is for. */
export function chance(i: number, seed: number, what: number): number {
  const s = Math.sin(i * 127.1 + seed * 311.7 + what * 74.7) * 43758.5453
  return s - Math.floor(s)
}
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)
export const smooth = (v: number): number => {
  const u = clamp01(v)
  return u * u * (3 - 2 * u)
}
const outward = (v: number): number => 1 - (1 - clamp01(v)) ** 3

/** A thrown piece's height: it falls, and lies on the ground once it is there. Also how long it has flown. */
function thrown(y0: number, vy: number, t: number, floor: number): { y: number; t: number } {
  const g = BURST.tide.gravity
  const lands = (vy + Math.sqrt(vy * vy + 2 * g * Math.max(0, y0 - floor))) / g
  const u = Math.min(t, lands)
  return { y: Math.max(floor, y0 + vy * u - 0.5 * g * u * u), t: u }
}

/** Ice plate `i` of a wall `columns` wide and `rows` high, `age` s after the parry. */
export function icePlate(out: Piece, i: number, columns: number, rows: number, seed: number, age: number): Piece {
  const T = BURST.tide
  const row = Math.floor(i / columns)
  const col = i % columns
  // every other row stands half a plate over, as ice cracks
  const u = (col + 0.5 + (row % 2 ? 0.25 : -0.25)) / columns - 0.5
  const a = u * T.arc
  const wide = (T.r * T.arc) / columns
  const high = T.height / rows
  // the wall is higher in the middle
  const y = (row + 0.5) * high * (1 - 0.5 * u * u)
  // it grows from the middle of the guard outward
  const from = Math.hypot(u * 2, (y - BURST.chest) / T.height) * 0.5
  const grown = outward((age - from * T.form) / T.form)
  const loose = Math.max(0, age - T.hold - from * 0.05)
  const speed = T.speed * (0.55 + 0.75 * chance(i, seed, 1)) * (1 - 0.4 * from)
  const way = a + (chance(i, seed, 2) - 0.5) * 0.5
  const f = thrown(y, T.up * (chance(i, seed, 3) * 1.3 - 0.2) + (y - BURST.chest) * 1.2, loose, 0.04)
  // (slower and slower through the air, and a skid once it is down)
  const far = speed * ((1 - Math.exp(-1.6 * f.t)) / 1.6 + 0.2 * (1 - Math.exp(-5 * (loose - f.t))))
  const tumble = f.t * (5 + 9 * chance(i, seed, 4))
  const gone = 1 - smooth((age - BURST.life.tide * 0.62) / (BURST.life.tide * 0.38))
  // it breaks smaller as it goes
  const size = grown * gone * (loose > 0 ? 0.72 - 0.34 * smooth(loose * 3) : 1) * (0.92 + 0.2 * chance(i, seed, 5))
  out.x = Math.sin(a) * T.r + Math.sin(way) * far
  out.y = f.y
  out.z = Math.cos(a) * T.r + Math.cos(way) * far
  out.yaw = a + tumble * (chance(i, seed, 6) - 0.5)
  out.pitch = tumble * (chance(i, seed, 7) - 0.3) + (chance(i, seed, 8) - 0.5) * 0.16
  out.roll = (chance(i, seed, 9) - 0.5) * 0.5 + tumble * 0.4 * (chance(i, seed, 10) - 0.5)
  out.sx = wide * 0.68 * size
  out.sy = high * 0.7 * size
  out.sz = 0.075 * size
  return out
}

/** Stone slab `i` of `n` in the shield. */
export function stoneSlab(out: Piece, i: number, n: number, seed: number, age: number): Piece {
  const S = BURST.stone
  const u = n > 1 ? i / (n - 1) - 0.5 : 0
  const a = u * S.arc
  // the one before the attacker first and highest, the others after it round to the back
  const wait = Math.abs(u) * 0.12
  const up = outward((age - wait) / S.rise)
  const down = smooth((age - wait * 0.5 - S.hold) / S.sink)
  const push = S.heave * outward((age - S.rise) / 0.3)
  const h = S.height * (1.12 - 0.75 * Math.abs(u)) * (0.86 + 0.28 * chance(i, seed, 1))
  const r = S.r + push * (0.6 + 0.4 * chance(i, seed, 2))
  out.x = Math.sin(a) * r
  out.z = Math.cos(a) * r
  out.y = h * (up - down) * 0.95 - h * 0.55
  // (each shows another side of the same rock)
  out.yaw = a + (chance(i, seed, 3) - 0.5) * 0.4 + (i % 2) * Math.PI
  // leaning out as the pulse goes through
  out.pitch = (0.1 + 0.3 * outward((age - S.rise) / 0.3) + down * 0.25) * (i % 2 ? -1 : 1)
  out.roll = (chance(i, seed, 4) - 0.5) * 0.3
  out.sx = ((S.r * S.arc) / n) * 0.72
  out.sy = h * 0.58
  out.sz = 0.2
  if (up <= 0 || down >= 1) out.sx = out.sy = out.sz = 0
  return out
}

/** Rock chip `i`, knocked loose as the slabs come up. */
export function stoneChip(out: Piece, i: number, seed: number, age: number): Piece {
  const S = BURST.stone
  const a = (chance(i, seed, 11) - 0.5) * S.arc
  const t = age - S.rise * 0.6
  const f = thrown(0.25 + 0.7 * chance(i, seed, 12), 1.5 + 3.2 * chance(i, seed, 13), Math.max(0, t), 0.03)
  const far = S.r + S.chip * (0.35 + 0.65 * chance(i, seed, 14)) * f.t
  const size = t <= 0 ? 0 : (0.035 + 0.075 * chance(i, seed, 15) ** 2) * (1 - smooth((age - BURST.life.stone * 0.75) / (BURST.life.stone * 0.25)))
  out.x = Math.sin(a) * far
  out.y = f.y
  out.z = Math.cos(a) * far
  out.yaw = f.t * 7 * (chance(i, seed, 16) - 0.5)
  out.pitch = f.t * 16 * (chance(i, seed, 17) - 0.5)
  out.roll = i
  out.sx = size * 1.3
  out.sy = size * 0.8
  out.sz = size
  return out
}

/** Gale's whirl: how far round it reaches at the foot, its height, how strong it shows and how far it has turned (turns). */
export function whirlAt(age: number): { r: number; h: number; k: number; turn: number } {
  const G = BURST.gale
  const u = clamp01(age / BURST.life.gale)
  const open = outward(u)
  return {
    r: G.r0 + (G.r1 - G.r0) * open,
    h: G.height * outward(age / 0.16) * (1 - 0.35 * u),
    k: smooth(age / 0.05) * (1 - smooth((u - 0.35) / 0.65)),
    turn: G.spin * (1 - Math.exp(-2.2 * u)),
  }
}
