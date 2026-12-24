// Where a city stands and how high it is built, so that no camera ever flies through a roof. Pure.
import { clamp } from '../../core/index.ts'
import type { ShowcaseTier } from './types.ts'

export interface CitySite {
  /** The city's middle. */
  readonly x: number
  readonly z: number
  /** Metres from the middle to its outer line. */
  readonly half: number
  /** Where the War Gate stands; it faces +z. */
  readonly front: number
  /** The highest thing in it. */
  readonly top: number
  /** The highest thing at a spot or within a couple of metres of it; 0 on open ground. */
  ceiling(x: number, z: number): number
}

/** Metres across a cell of the height map. */
export const CELL = 2

/** The tallest thing in each cell of a square, painted a box at a time. */
export class HeightMap {
  readonly n: number
  private readonly x0: number
  private readonly z0: number
  private readonly h: Float32Array

  constructor(x: number, z: number, reach: number) {
    // An odd number of cells puts the middle of one on the avenue.
    this.n = Math.ceil(reach / CELL) * 2 + 1
    this.x0 = x - (this.n * CELL) / 2
    this.z0 = z - (this.n * CELL) / 2
    this.h = new Float32Array(this.n * this.n)
  }

  private cell(v: number, from: number): number {
    return Math.floor((v - from) / CELL)
  }

  /** Raise everything under a level rectangle to `y`. */
  rect(minX: number, minZ: number, maxX: number, maxZ: number, y: number): void {
    const n = this.n
    const i0 = Math.max(0, this.cell(minX, this.x0))
    const i1 = Math.min(n - 1, this.cell(maxX, this.x0))
    const j0 = Math.max(0, this.cell(minZ, this.z0))
    const j1 = Math.min(n - 1, this.cell(maxZ, this.z0))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (this.h[j * n + i] < y) this.h[j * n + i] = y
  }

  /** The same for a turned rectangle; `yaw` 0 has its depth along z. */
  box(x: number, z: number, halfW: number, halfD: number, yaw: number, y: number): void {
    const c = Math.cos(yaw)
    const s = Math.sin(yaw)
    const step = CELL / 2
    const across = Math.max(1, Math.ceil((halfW * 2) / step))
    const along = Math.max(1, Math.ceil((halfD * 2) / step))
    for (let a = 0; a <= across; a++) {
      const u = -halfW + (a / across) * halfW * 2
      for (let b = 0; b <= along; b++) {
        const v = -halfD + (b / along) * halfD * 2
        const px = x + u * c + v * s
        const pz = z - u * s + v * c
        this.rect(px, pz, px, pz, y)
      }
    }
  }

  /** The tallest thing in the cell of a spot and the eight round it. */
  near(x: number, z: number): number {
    const n = this.n
    const i = this.cell(x, this.x0)
    const j = this.cell(z, this.z0)
    let y = 0
    for (let b = Math.max(0, j - 1); b <= Math.min(n - 1, j + 1); b++) {
      for (let a = Math.max(0, i - 1); a <= Math.min(n - 1, i + 1); a++) y = Math.max(y, this.h[b * n + a])
    }
    return y
  }

  top(): number {
    let y = 0
    for (const h of this.h) if (h > y) y = h
    return y
  }
}

const HALVES: Readonly<Record<ShowcaseTier, number>> = { 1: 38, 2: 58, 3: 86, 4: 140, 5: 196 }
const ROOFS: Readonly<Record<ShowcaseTier, number>> = { 1: 14, 2: 17, 3: 22, 4: 26, 5: 34 }

/** A guess for a city that cannot say: the growth tiers' sizes, with no streets to fly down. */
export function siteForTier(tier: ShowcaseTier): CitySite {
  const half = HALVES[tier]
  const roof = ROOFS[tier]
  return {
    x: 0, z: 0, half, front: half, top: roof * 1.6,
    ceiling(x, z) {
      if (Math.max(Math.abs(x), Math.abs(z)) > half + 6) return 0
      return Math.hypot(x, z) < half * 0.22 ? roof * 1.6 : roof
    },
  }
}

interface Spot { x: number; z: number }

/** The parts of a growth tier's blueprint that are read here (`getCityTierBlueprint`). */
export interface BlueprintLike {
  tier: number
  halfExtent: number
  walls: readonly { height: number; thickness: number; runs: readonly { start: Spot; end: Spot }[] }[]
  gates: readonly (Spot & { yaw: number; halfWidth: number; depth: number; height: number })[]
  towers: readonly (Spot & { radius: number; height: number })[]
  structures: readonly (Spot & { yaw: number; width: number; depth: number; height: number })[]
  plots: readonly (Spot & { y: number; yaw: number; width: number; depth: number; tall: number })[]
}

/** Eaves, merlons, roofs and finials above a part's own height, and how far they stand out. */
const OVER = { wall: 1.2, gate: 1.75, tower: 1.75, structure: 1.45, plot: 13, eaves: 1.6, extra: 2 } as const

/** The site of a planned city, before a stone of it is drawn. */
export function siteFromBlueprint(bp: BlueprintLike): CitySite {
  const map = new HeightMap(0, 0, bp.halfExtent + 14)
  const e = OVER.eaves
  for (const w of bp.walls) {
    for (const r of w.runs) {
      const dx = r.end.x - r.start.x
      const dz = r.end.z - r.start.z
      map.box((r.start.x + r.end.x) / 2, (r.start.z + r.end.z) / 2, w.thickness / 2 + e, Math.hypot(dx, dz) / 2,
        Math.atan2(dx, dz), w.height * OVER.wall + OVER.extra)
    }
  }
  for (const g of bp.gates) map.box(g.x, g.z, g.halfWidth + e, g.depth / 2 + e, g.yaw, g.height * OVER.gate + OVER.extra)
  for (const t of bp.towers) map.box(t.x, t.z, t.radius + e, t.radius + e, 0, t.height * OVER.tower + OVER.extra)
  for (const s of bp.structures) map.box(s.x, s.z, s.width / 2 + e, s.depth / 2 + e, s.yaw, s.height * OVER.structure + OVER.extra)
  for (const p of bp.plots) map.box(p.x, p.z, p.width / 2 + e, p.depth / 2 + e, p.yaw, p.y + p.tall * OVER.plot + OVER.extra)
  const front = bp.gates.reduce((z, g) => Math.max(z, g.z), bp.halfExtent * 0.5)
  return { x: 0, z: 0, half: bp.halfExtent, front, top: map.top(), ceiling: (x, z) => map.near(x, z) }
}

/** Room for either city: what is there now and what rises while the camera is over it. */
export function bothSites(a: CitySite, b: CitySite): CitySite {
  const big = b.half >= a.half ? b : a
  return {
    x: big.x, z: big.z, half: big.half, front: big.front, top: Math.max(a.top, b.top),
    ceiling: (x, z) => Math.max(a.ceiling(x, z), b.ceiling(x, z)),
  }
}

/** How far off a camera stands to see `half` metres to each side. On an upright phone the sides may be cut off. */
export function fitDistance(half: number, fovDeg: number, aspect: number): number {
  const v = Math.tan((clamp(fovDeg, 10, 120) * Math.PI) / 360)
  return clamp(1.1 / Math.min(v, v * aspect), 1.55, 2.7) * half
}
