// How a tree grows, as plain numbers: tapered limbs and where its leaves hang. Pure and seeded.
import { type Rng } from '../../core/index.ts'
import type { TreeHabit } from './theme.ts'

export interface V3 { x: number; y: number; z: number }

/** A branch: a line of points, each with its radius. */
export interface Limb {
  points: readonly V3[]
  radii: readonly number[]
  /** 0 the trunk, 1 a limb, 2 a branch. */
  depth: number
}

/** A mass of leaves. */
export interface Pad extends V3 { wide: number; high: number }

/** A strand that hangs from `x, y, z`. */
export interface Strand extends V3 { yaw: number; length: number }

export interface TreeShape {
  limbs: readonly Limb[]
  pads: readonly Pad[]
  strands: readonly Strand[]
  height: number
  spread: number
}

const norm = (v: V3): V3 => {
  const l = Math.hypot(v.x, v.y, v.z) || 1
  return { x: v.x / l, y: v.y / l, z: v.z / l }
}

const GOLDEN = Math.PI * (3 - Math.sqrt(5))

function grow(rnd: Rng, from: V3, dir: V3, length: number, r0: number, r1: number, steps: number, gnarl: number, lift: number, swept: number, depth: number): Limb {
  const points: V3[] = [from]
  const radii = [r0]
  let d = norm(dir)
  let p = from
  for (let i = 1; i <= steps; i++) {
    d = norm({ x: d.x + (rnd() - 0.5) * 2 * gnarl + swept * 0.16, y: d.y + (rnd() - 0.5) * gnarl + lift, z: d.z + (rnd() - 0.5) * 2 * gnarl })
    const l = length / steps
    p = { x: p.x + d.x * l, y: p.y + d.y * l, z: p.z + d.z * l }
    points.push(p)
    // Thick at the joint, then an even taper.
    radii.push(r1 + (r0 - r1) * Math.pow(1 - i / steps, 0.85))
  }
  return { points, radii, depth }
}

export function limbAt(limb: Limb, t: number): V3 & { r: number } {
  const f = Math.min(0.9999, Math.max(0, t)) * (limb.points.length - 1)
  const i = Math.floor(f)
  const k = f - i
  const a = limb.points[i]
  const b = limb.points[i + 1]
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, r: limb.radii[i] + (limb.radii[i + 1] - limb.radii[i]) * k }
}

export function growTree(h: TreeHabit, rnd: Rng): TreeShape {
  const limbs: Limb[] = []
  const pads: Pad[] = []
  const strands: Strand[] = []

  // The trunk swings in an S round its line, and never two trees alike.
  const steps = 10
  const phase = rnd() * Math.PI * 2
  const way = rnd() * Math.PI * 2
  const points: V3[] = []
  const radii: number[] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const swing = Math.sin(t * Math.PI * h.twist + 0.2) * h.gnarl * h.trunk * 0.42 * t
    const j = h.gnarl * 0.12 * (i > 0 ? 1 : 0)
    points.push({
      x: Math.cos(way) * swing + Math.cos(phase + t * 5) * h.gnarl * 0.5 * t + h.swept * t * t * h.trunk * 0.55 + (rnd() - 0.5) * j,
      // (a little under the ground, so a slope never shows its foot)
      y: i === 0 ? -0.25 : t * h.trunk,
      z: Math.sin(way) * swing + Math.sin(phase + t * 5) * h.gnarl * 0.5 * t + (rnd() - 0.5) * j,
    })
    radii.push(h.radius * (1 - t * 0.66) + h.radius * 0.5 * Math.pow(1 - t, 9))
  }
  const trunk: Limb = { points, radii, depth: 0 }
  limbs.push(trunk)

  let turn = rnd() * Math.PI * 2
  for (let i = 0; i < h.limbs; i++) {
    const t = h.limbs === 1 ? 1 : i / (h.limbs - 1)
    const at = limbAt(trunk, h.from + (0.99 - h.from) * t)
    turn += GOLDEN + (rnd() - 0.5) * 0.5
    // The lower a limb the older: longer, and nearer to level.
    const rise = h.rise + (rnd() - 0.5) * 0.14 + t * 0.22
    const flat = Math.sqrt(Math.max(0.05, 1 - rise * rise))
    const length = h.limb * (1.12 - 0.5 * t * (1 - h.rise)) * (0.85 + rnd() * 0.3)
    const limb = grow(rnd, at, { x: Math.sin(turn) * flat + h.swept * 0.55, y: rise, z: Math.cos(turn) * flat }, length, at.r * 0.72, 0.035, 6, h.gnarl, h.lift, h.swept, 1)
    limbs.push(limb)
    const end = limb.points[limb.points.length - 1]
    pads.push({ x: end.x, y: end.y + h.padHigh * 0.3, z: end.z, wide: h.pad * (0.9 + rnd() * 0.3), high: h.padHigh })
    for (let k = 0; k < h.subs; k++) {
      const s = limbAt(limb, 0.38 + (0.5 * (k + 0.5)) / h.subs + rnd() * 0.08)
      const side = turn + (k % 2 === 0 ? 1 : -1) * (0.75 + rnd() * 0.5)
      const up = h.rise * 0.7 + rnd() * 0.3
      const sub = grow(rnd, s, { x: Math.sin(side) + h.swept * 0.5, y: up, z: Math.cos(side) }, h.sub * (0.8 + rnd() * 0.4), s.r * 0.66, 0.016, 4, h.gnarl * 1.2, h.lift, h.swept, 2)
      limbs.push(sub)
      const tip = sub.points[sub.points.length - 1]
      pads.push({ x: tip.x, y: tip.y + h.padHigh * 0.25, z: tip.z, wide: h.pad * (0.7 + rnd() * 0.3), high: h.padHigh * (0.8 + rnd() * 0.3) })
    }
  }
  const top = points[points.length - 1]
  pads.push({ x: top.x, y: top.y + h.padHigh * 0.8 + (h.rise > 0.3 ? h.limb * 0.42 : 0), z: top.z, wide: h.pad * 1.1, high: h.padHigh * 1.35 })

  if (h.strands > 0) {
    const from = limbs.filter((l) => l.depth > 0)
    for (let i = 0; i < h.strands; i++) {
      const limb = from[i % from.length]
      const at = limbAt(limb, 0.35 + 0.65 * Math.sqrt(rnd()))
      const x = at.x + (rnd() - 0.5) * 0.5
      const z = at.z + (rnd() - 0.5) * 0.5
      // Never to the ground: somebody grazes the tips at head height.
      strands.push({ x, y: at.y + 0.08, z, yaw: Math.atan2(x, z) + (rnd() - 0.5) * 1.5, length: Math.min(h.strand * (0.6 + rnd() * 0.5), at.y - 0.9 - rnd() * 0.8) })
    }
  }
  let height = 0
  let spread = 0
  for (const p of pads) {
    height = Math.max(height, p.y + p.high)
    spread = Math.max(spread, Math.hypot(p.x, p.z) + p.wide)
  }
  return { limbs, pads, strands, height, spread }
}
