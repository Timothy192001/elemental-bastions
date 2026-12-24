// The round plaza: a raised floor of ring slabs round a mosaic medallion, flights of steps out to the roads, and a low
// balustrade between them.
import type { FactionId } from '../../core/index.ts'
import { GroundKit, STONE, tone, type GroundPiece, type PieceOptions } from './kit.ts'
import { mix } from './noise.ts'
import { mosaicShapes } from './patterns.ts'
import { PLAZA, angleOff, plazaHeight, plazaPlan, plazaRuns, plazaSolids, type PlazaOpening, type PlazaPlan } from './plan.ts'

export interface PlazaOptions extends PieceOptions {
  /** to the foot of the steps (m) */
  radius?: number
  /** steps of 14 cm; 0 lays the plaza level with the ground */
  steps?: number
  /** the mosaic's radius (m) */
  medallion?: number
  /** where steps go down, and how wide; four round the compass if left out */
  openings?: readonly PlazaOpening[]
  balustrade?: boolean
}

const TAU = Math.PI * 2

export function buildPlaza(kit: GroundKit, p: PlazaPlan): void {
  const top = p.steps * PLAZA.rise + 0.012
  const runs = plazaRuns(p)
  medallion(kit, p.medallion, top)
  floor(kit, p, top)

  // the floor's edge, and what holds it up between the flights
  for (const [a, b] of runs) {
    const stones = Math.max(1, Math.round(((b - a) * p.floor) / 1.1))
    for (let i = 0; i < stones; i++) {
      const g = 0.006 / p.floor
      const a0 = mix(a, b, i / stones) + g
      const a1 = mix(a, b, (i + 1) / stones) - g
      if (p.steps > 0) {
        const y = top - 0.1
        kit.ringStone('dressed', p.floor - 0.2, p.floor - 0.05, a0, a1, -0.1, y, kit.dressed(), { inner: false, bevel: 0.012, moss: 1 })
        kit.ringStone('dressed', p.floor - 0.12, p.floor + 0.05, a0, a1, -0.1, 0.1, kit.trim(), { inner: false, bevel: 0.03, moss: 1 })
      }
      kit.ringStone('dressed', p.floor - PLAZA.railWidth - 0.14, p.floor + 0.04, a0, a1, top - 0.11, top + 0.025, kit.trim(), { bevel: 0.024 })
    }
    if (p.balustrade) balustrade(kit, p.floor - PLAZA.railWidth / 2 - 0.05, a, b, top + 0.025)
  }

  if (p.steps === 0) return
  for (const o of p.openings) {
    // each step is a ring of long stones; the lowest reaches the plaza's full radius
    for (let i = 0; i < p.steps; i++) {
      const r1 = p.floor + i * PLAZA.tread
      const r0 = r1 - PLAZA.tread - 0.16
      const y1 = top - i * PLAZA.rise
      const half = o.half
      const stones = Math.max(2, Math.round((half * 2 * r1) / 1.25))
      const slip = i % 2 ? 0.5 / stones : 0
      for (let s = -1; s < stones; s++) {
        const a0 = Math.max(0, (s + 0.5) / stones + slip - 0.5 / stones)
        const a1 = Math.min(1, (s + 1.5) / stones + slip - 0.5 / stones)
        if (a1 - a0 < 0.02) continue
        const g = 0.005 / r1
        kit.ringStone('dressed', r0, r1, o.yaw - half + a0 * half * 2 + g, o.yaw - half + a1 * half * 2 - g, y1 - PLAZA.rise - 0.05, y1 + kit.jitter(0.003), i === 0 ? kit.trim() : kit.dressed(0.12), { bevel: 0.022, inner: i === 0 })
      }
    }
    // cheek walls step down on both sides
    for (const s of [-1, 1]) {
      const a = o.yaw + s * (o.half + 0.13 / p.floor)
      const reach = p.radius - p.floor + 0.5
      kit.at(Math.sin(a) * (p.floor + reach / 2 - 0.35), 0, Math.cos(a) * (p.floor + reach / 2 - 0.35), a, () => {
        kit.block('dressed', 0, -0.1, 0, 0.3, top * 0.72 + 0.1, reach, kit.dressed(), { bevel: 0.03, moss: 1 })
        kit.block('dressed', 0, top * 0.72, -0.02, 0.36, 0.08, reach + 0.06, kit.trim(), { bevel: 0.024 })
      })
    }
  }
}

/** Slabs in rings, each ring set over from the last; spokes of the second stone run out from the mosaic's points. */
function floor(kit: GroundKit, p: PlazaPlan, top: number): void {
  const { theme } = kit
  const from = p.medallion + 0.52
  const to = p.floor - PLAZA.railWidth - 0.14
  // what shows between them
  const dirt = tone(theme.palette.mortar)
  kit.ringStone('dressed', p.medallion - 0.1, p.floor - 0.1, 0, TAU, 0, top - 0.02, dirt, { ends: false, inner: false, outer: false, segs: 40, bevel: 0, moss: 1.2 })
  for (const o of p.openings) kit.ringStone('dressed', to - 0.05, p.floor - 0.02, o.yaw - o.half, o.yaw + o.half, 0, top - 0.008, kit.dressed(), { ends: false, inner: false, outer: false, bevel: 0 })
  // the border round the medallion
  const border = theme.fold * 3
  for (let i = 0; i < border; i++) {
    const g = 0.005 / p.medallion
    kit.ringStone('dressed', p.medallion + 0.02, p.medallion + 0.5, (i / border) * TAU + g, ((i + 1) / border) * TAU - g, top - 0.05, top + 0.012, i % 3 === 0 ? kit.dressed() : kit.trim(), { bevel: 0.018, moss: 0.5 })
  }
  if (to - from < 0.4) return
  const rings = Math.max(1, Math.round((to - from) / (kit.quality === 'low' ? 1.1 : 0.72)))
  for (let r = 0; r < rings; r++) {
    const r0 = mix(from, to, r / rings) + 0.007
    const r1 = mix(from, to, (r + 1) / rings) - 0.007
    // a whole number of slabs between two spokes, so the pattern closes
    const per = Math.max(1, Math.round((TAU * r1) / theme.fold / 1.05 - 0.4))
    const spoke = 0.17 / r1
    for (let s = 0; s < theme.fold; s++) {
      const a = (s / theme.fold) * TAU
      const g = 0.007 / r1
      kit.ringStone('dressed', r0, r1, a - spoke + g, a + spoke - g, top - 0.05, top + 0.004, kit.trim(), { bevel: 0.012, moss: 0.7 })
      const cell = (TAU / theme.fold - spoke * 2) / per
      for (let k = 0; k < per; k++) {
        const b = a + spoke + k * cell
        const shade = kit.rng()
        kit.ringStone('dressed', r0, r1, b + g, b + cell - g, top - 0.05, top + kit.jitter(0.004), tone(shade < 0.2 ? theme.palette.cobble[1] : shade < 0.36 ? theme.palette.cobble[2] : theme.palette.dressed, 0.98 + kit.jitter(0.13)), { bevel: 0.013, moss: 0.85 })
      }
    }
  }
}

/** The mosaic with its shapes outlined in metal and light, round a low boss. */
function medallion(kit: GroundKit, radius: number, y: number): void {
  const { theme } = kit
  const boss = Math.min(0.62, radius * 0.17)
  const segs = Math.max(theme.fold * 4, 36)
  const rings = 6
  const rows: number[][] = []
  for (let i = 0; i <= rings; i++) {
    const r = mix(boss * 0.9, radius + 0.03, i / rings)
    const row: number[] = []
    for (let s = 0; s <= segs; s++) {
      const a = (s / segs) * TAU
      row.push(kit.corner('mosaic', [Math.sin(a) * r, y, Math.cos(a) * r], [0, 1, 0], [(s / segs) * theme.fold, Math.min(1, r / radius)], [1.05, 1.05, 1.05], 0.25))
    }
    rows.push(row)
  }
  for (let i = 0; i < rings; i++) {
    for (let s = 0; s < segs; s++) {
      kit.tri('mosaic', rows[i][s], rows[i + 1][s], rows[i + 1][s + 1])
      kit.tri('mosaic', rows[i][s], rows[i + 1][s + 1], rows[i][s + 1])
    }
  }
  const metal = kit.metal()
  const inlay = tone(theme.palette.mosaic[3], 1.1)
  const ring = (r: number, w: number, id: 'metal' | 'glow', h: number): void => {
    const line = Array.from({ length: 48 }, (_, i) => [Math.sin((i / 48) * TAU) * r, Math.cos((i / 48) * TAU) * r] as const)
    kit.strip(id, line, w, h, id === 'metal' ? inlay : [1, 1, 1], true)
  }
  for (let s = 0; s < theme.fold; s++) {
    for (const shape of mosaicShapes(theme.design)) {
      const line = shape.points.map(([u, r]) => {
        const a = ((u + s) / theme.fold) * TAU
        return [Math.sin(a) * r * radius, Math.cos(a) * r * radius] as const
      })
      kit.strip(shape.lit ? 'glow' : 'metal', line, shape.lit ? 0.022 : 0.028, y + (shape.lit ? 0.007 : 0.005), shape.lit ? [1, 1, 1] : inlay, true)
    }
  }
  ring(radius * 0.965, 0.05, 'metal', y + 0.006)
  ring(boss * 1.2, 0.03, 'glow', y + 0.008)
  // the boss: a ring of keystones round one cut stone
  const keys = theme.fold
  for (let i = 0; i < keys; i++) kit.ringStone('dressed', boss * 0.56, boss, (i / keys) * TAU + 0.012, ((i + 1) / keys) * TAU - 0.012, y - 0.02, y + 0.022, i % 2 ? kit.trim() : kit.dressed(), { bevel: 0.014, moss: 0.3, segs: 2 })
  const poly = Array.from({ length: keys }, (_, i) => [Math.sin((i / keys) * TAU) * boss * 0.5, Math.cos((i / keys) * TAU) * boss * 0.5] as const)
  kit.slab('metal', poly, y - 0.02, y + 0.028, metal, { bevel: 0.03, moss: 0 })
}

function balustrade(kit: GroundKit, r: number, a: number, b: number, y: number): void {
  const w = PLAZA.railWidth
  const { h } = STONE.baluster
  const foot = 0.08
  const railY = y + foot + h
  const post = 0.2 / r
  // posts at both ends and about every 2.6 m
  const bays = Math.max(1, Math.round(((b - a) * r) / 2.6))
  const posts: number[] = []
  // no room for two
  if ((b - a) * r < 1.05) posts.push((a + b) / 2)
  else   for (let i = 0; i <= bays; i++) posts.push(mix(a + post, b - post, i / bays))
  for (const q of posts) {
    kit.at(Math.sin(q) * r, y, Math.cos(q) * r, q, () => {
      kit.block('dressed', 0, 0, 0, 0.44, 0.1, 0.44, kit.trim(), { bevel: 0.02, moss: 1 })
      kit.block('dressed', 0, 0.1, 0, 0.35, h + 0.04, 0.35, kit.dressed(), { bevel: 0.012 })
      // a sunk panel's frame on both faces
      for (const s of [-1, 1]) kit.block('dressed', 0, 0.18, s * 0.176, 0.2, h - 0.12, 0.022, kit.trim(), { bevel: 0.01 })
      kit.block('dressed', 0, h + 0.14, 0, 0.46, 0.09, 0.46, kit.trim(), { bevel: 0.032 })
      kit.finial(kit.theme.finial, 0, h + 0.23, 0, 0.17)
    })
  }
  for (let i = 0; i < posts.length - 1; i++) {
    const a0 = posts[i] + 0.18 / r
    const a1 = posts[i + 1] - 0.18 / r
    const long = (a1 - a0) * r
    if (long < 0.2) continue
    kit.ringStone('dressed', r - w / 2, r + w / 2, a0, a1, y, y + foot, kit.dressed(), { bevel: 0.018, ends: false, moss: 1 })
    kit.ringStone('dressed', r - w / 2 + 0.05, r + w / 2 - 0.05, a0, a1, railY, railY + 0.05, kit.dressed(), { bevel: 0.004, ends: false })
    kit.ringStone('dressed', r - w / 2, r + w / 2, a0, a1, railY + 0.05, railY + 0.13, kit.trim(), { bevel: 0.03, ends: false })
    const n = Math.max(1, Math.floor(long / kit.detail.baluster))
    for (let k = 0; k < n; k++) {
      const q = mix(a0, a1, (k + 0.5) / n)
      kit.lay('baluster', Math.sin(q) * r, y + foot, Math.cos(q) * r, { yaw: q, color: kit.dressed(0.08), moss: 0.5 })
    }
  }
}

/** The whole plaza, its middle at the origin. */
export function createPlazaMedallion(faction: FactionId, seed: number, o: PlazaOptions = {}): GroundPiece {
  const kit = new GroundKit(faction, seed, o)
  const p = plazaPlan(o)
  buildPlaza(kit, p)
  return kit.finish('plaza', plazaSolids(p), (x, z) => plazaHeight(p, x, z))
}

/** Whether a yaw falls on one of the plaza's flights. */
export const onFlight = (p: PlazaPlan, yaw: number): boolean => p.openings.some((o) => Math.abs(angleOff(yaw, o.yaw)) <= o.half)
