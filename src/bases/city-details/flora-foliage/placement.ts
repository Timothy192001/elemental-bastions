// Where everything grows. Pure and seeded: the same site, faction and seed always give the same plan.
import { clamp, makeRng, FACTION_IDS, type Rng } from '../../core/index.ts'
import { distanceToPolygon, distanceToSegment, starterBaseLayout, type BaseLayout, type Rect } from '../../layout/index.ts'
import { FLORA_DETAIL, type FloraDetail, type ThemeConfig } from './theme.ts'

/** The inner face of a wall; `nx`, `nz` point into the open. */
export interface WallFace {
  ax: number
  az: number
  bx: number
  bz: number
  nx: number
  nz: number
  height: number
}

/** Any piece of a city that plants can be put in. */
export interface FloraSite {
  bounds: Rect
  walls: readonly WallFace[]
  /** Spots beside the streets where a planter looks meant. */
  kerbs: readonly { x: number; z: number; yaw: number }[]
  /** Whether a circle is clear of streets, places people use, and buildings. */
  free(x: number, z: number, radius: number): boolean
}

export interface Plant {
  x: number
  z: number
  yaw: number
  scale: number
  /** 0..1, for small differences in colour. */
  tint: number
  variant: number
}

export interface IvySpot {
  x: number
  /** The top the ivy hangs from. */
  y: number
  z: number
  yaw: number
  wide: number
  high: number
  tint: number
}

export interface FloraPlan {
  trees: readonly Plant[]
  accents: readonly Plant[]
  planters: readonly Plant[]
  shrubs: readonly Plant[]
  tufts: readonly Plant[]
  boulders: readonly (Plant & { flat: number })[]
  pebbles: readonly Plant[]
  ivy: readonly IvySpot[]
}

export const PLANT = {
  trees: 16,
  treeGap: 6,
  /** Clear ground a trunk needs round it. */
  treeRoom: 1.1,
  accents: 9,
  accentRoom: 0.9,
  planters: 12,
  planterRoom: 1.02,
  planterGap: 4.4,
  boulderGroups: 8,
  boulderRoom: 1.5,
  shrubs: 26,
  tufts: 80,
  pebbles: 190,
  /** Metres of wall for each hanging of ivy. */
  ivyEvery: 7.5,
  variants: 2,
  /** Way the wind blows toward: the game's own (`src/game/wind.ts`). */
  windX: 0.8,
  windZ: 0.6,
} as const

/** The way a tree must face for its own +x to point down the wind. */
export const DOWNWIND_YAW = -Math.atan2(PLANT.windZ, PLANT.windX)

/** A starter base (`src/bases/layout`): plants keep to the ground nobody walks on. */
export function siteFromLayout(layout: BaseLayout): FloraSite {
  const { inner, height, gateOpening } = layout.walls
  const free = (x: number, z: number, r: number): boolean =>
    x - r >= inner.minX && x + r <= inner.maxX && z - r >= inner.minZ && z + r <= inner.maxZ &&
    layout.zones.every((zn) => distanceToPolygon(zn.area, x, z) >= r) &&
    layout.solids.every((s) => distanceToPolygon(s.area, x, z) >= r) &&
    layout.paths.every((p) => distanceToSegment(p.start, p.end, x, z) - p.width / 2 >= r)
  const gate = Math.max(Math.abs(gateOpening.minX), gateOpening.maxX) + 5
  const walls: WallFace[] = [
    { ax: inner.minX, az: inner.minZ, bx: inner.maxX, bz: inner.minZ, nx: 0, nz: 1, height },
    { ax: inner.minX, az: inner.minZ, bx: inner.minX, bz: inner.maxZ, nx: 1, nz: 0, height },
    { ax: inner.maxX, az: inner.minZ, bx: inner.maxX, bz: inner.maxZ, nx: -1, nz: 0, height },
    { ax: inner.minX, az: inner.maxZ, bx: -gate, bz: inner.maxZ, nx: 0, nz: -1, height },
    { ax: gate, az: inner.maxZ, bx: inner.maxX, bz: inner.maxZ, nx: 0, nz: -1, height },
  ]
  const kerbs: { x: number; z: number; yaw: number }[] = []
  for (const p of layout.paths) {
    const len = Math.hypot(p.end.x - p.start.x, p.end.z - p.start.z)
    const dx = (p.end.x - p.start.x) / len
    const dz = (p.end.z - p.start.z) / len
    const off = p.width / 2 + PLANT.planterRoom + 0.05
    for (let d = 2; d < len; d += 0.8) {
      for (const side of [-1, 1]) {
        kerbs.push({ x: p.start.x + dx * d - dz * off * side, z: p.start.z + dz * d + dx * off * side, yaw: Math.atan2(-dz * side, dx * side) })
      }
    }
  }
  return { bounds: inner, walls, kerbs, free }
}

/** A walled court with a crossing of streets: a district for a map that has no `BaseLayout`. */
export function courtyardSite(halfX = 16, halfZ = 16, wallHeight = 6, street = 5): FloraSite {
  const w = street / 2
  const face = (ax: number, az: number, bx: number, bz: number, nx: number, nz: number): WallFace => ({ ax, az, bx, bz, nx, nz, height: wallHeight })
  const kerbs: { x: number; z: number; yaw: number }[] = []
  const off = w + PLANT.planterRoom + 0.05
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) {
      for (let d = off + 0.6; d < halfX - 1; d += 0.8) kerbs.push({ x: d * s, z: off * t, yaw: t > 0 ? 0 : Math.PI })
      for (let d = off + 0.6; d < halfZ - 1; d += 0.8) kerbs.push({ x: off * t, z: d * s, yaw: (t * Math.PI) / 2 })
    }
  }
  return {
    bounds: { minX: -halfX, maxX: halfX, minZ: -halfZ, maxZ: halfZ },
    walls: [
      face(-halfX, -halfZ, -w, -halfZ, 0, 1), face(w, -halfZ, halfX, -halfZ, 0, 1),
      face(-halfX, halfZ, -w, halfZ, 0, -1), face(w, halfZ, halfX, halfZ, 0, -1),
      face(-halfX, -halfZ, -halfX, -w, 1, 0), face(-halfX, w, -halfX, halfZ, 1, 0),
      face(halfX, -halfZ, halfX, -w, -1, 0), face(halfX, w, halfX, halfZ, -1, 0),
    ],
    kerbs,
    free: (x, z, r) => Math.abs(x) + r <= halfX && Math.abs(z) + r <= halfZ && Math.abs(x) - r >= w && Math.abs(z) - r >= w,
  }
}

export const siteFor = (config: ThemeConfig): FloraSite => siteFromLayout(starterBaseLayout(config.faction, config.seed))

/** One number from a faction and a seed, a different one for each `part`. */
export function floraSeed(config: ThemeConfig, part: number): number {
  return (Math.imul(config.seed | 0, 0x9e3779b1) + Math.imul(FACTION_IDS.indexOf(config.faction) + 1, 0x85ebca6b) + Math.imul(part + 1, 0xc2b2ae35)) >>> 0
}

interface Disc { x: number; z: number; r: number }

const TAU = Math.PI * 2

export function planFlora(config: ThemeConfig, site: FloraSite = siteFor(config), detail: FloraDetail = 'high'): FloraPlan {
  // Each kind draws from numbers of its own, so fewer pebbles on a phone never move a tree.
  const source = (part: number): Rng => makeRng(floraSeed(config, part))
  const share = FLORA_DETAIL[detail].clutter
  const { bounds } = site
  const wide = bounds.maxX - bounds.minX
  const deep = bounds.maxZ - bounds.minZ
  // The counts are for a starter base (74 x 80 m); a smaller court gets fewer.
  const room = clamp(Math.sqrt((wide * deep) / (74 * 80)), 0.3, 1.6)
  const many = (n: number): number => Math.max(1, Math.round(n * room))
  const taken: Disc[] = []
  const clear = (x: number, z: number, r: number): boolean =>
    site.free(x, z, r) && taken.every((t) => Math.hypot(t.x - x, t.z - z) >= t.r + r)
  const plant = (x: number, z: number, rnd: Rng, lo: number, hi: number): Plant => ({
    x, z, yaw: rnd() * TAU, scale: lo + (hi - lo) * rnd(), tint: rnd(), variant: Math.floor(rnd() * PLANT.variants),
  })
  /** The best of several free spots: as far as can be from its own kind. */
  const spread = (rnd: Rng, among: readonly Plant[], r: number, gap: number): { x: number; z: number } | null => {
    let best: { x: number; z: number } | null = null
    let far = gap
    for (let i = 0; i < 60; i++) {
      const x = bounds.minX + rnd() * wide
      const z = bounds.minZ + rnd() * deep
      if (!clear(x, z, r)) continue
      let d = 14 + rnd() * 3
      for (const o of among) d = Math.min(d, Math.hypot(o.x - x, o.z - z))
      if (d > far) {
        far = d
        best = { x, z }
      }
    }
    return best
  }

  const planters: Plant[] = []
  let rnd = source(1)
  const kerbs = site.kerbs.map((k) => ({ k, order: rnd() })).sort((a, b) => a.order - b.order)
  for (const { k } of kerbs) {
    if (planters.length >= many(PLANT.planters)) break
    if (!clear(k.x, k.z, PLANT.planterRoom) || planters.some((p) => Math.hypot(p.x - k.x, p.z - k.z) < PLANT.planterGap)) continue
    planters.push({ ...plant(k.x, k.z, rnd, 0.94, 1.04), yaw: k.yaw })
    taken.push({ x: k.x, z: k.z, r: PLANT.planterRoom })
  }

  const trees: Plant[] = []
  rnd = source(2)
  for (let i = 0; i < many(PLANT.trees); i++) {
    const at = spread(rnd, trees, PLANT.treeRoom, PLANT.treeGap)
    if (!at) break
    const tree = plant(at.x, at.z, rnd, 0.82, 1.16)
    // A blossom tree has grown with the wind, so all of them lean one way.
    if (config.faction === 'gale') tree.yaw = DOWNWIND_YAW + (rnd() - 0.5) * 0.9
    trees.push(tree)
    taken.push({ x: at.x, z: at.z, r: PLANT.treeRoom })
  }

  const accents: Plant[] = []
  rnd = source(3)
  for (let i = 0; i < many(PLANT.accents); i++) {
    const at = spread(rnd, accents, PLANT.accentRoom, 3.5)
    if (!at) break
    accents.push(plant(at.x, at.z, rnd, 0.85, 1.2))
    taken.push({ x: at.x, z: at.z, r: PLANT.accentRoom })
  }

  const boulders: (Plant & { flat: number })[] = []
  const groups: Plant[] = []
  rnd = source(4)
  for (let i = 0; i < many(PLANT.boulderGroups); i++) {
    const at = spread(rnd, groups, PLANT.boulderRoom, 4)
    if (!at) break
    const lead = plant(at.x, at.z, rnd, 0.62, 0.95)
    groups.push(lead)
    boulders.push({ ...lead, flat: 0.7 + rnd() * 0.35 })
    const n = 2 + Math.floor(rnd() * 3)
    let a = rnd() * TAU
    for (let k = 0; k < n; k++) {
      a += TAU / n + (rnd() - 0.5) * 0.9
      const s = lead.scale * (0.28 + rnd() * 0.34)
      const d = lead.scale * 0.8 + s * 0.55
      const x = at.x + Math.sin(a) * d
      const z = at.z + Math.cos(a) * d
      if (site.free(x, z, s)) boulders.push({ ...plant(x, z, rnd, s, s), flat: 0.6 + rnd() * 0.45 })
    }
    taken.push({ x: at.x, z: at.z, r: PLANT.boulderRoom })
  }

  // The small things gather where wind and rain leave them: under trees, round rocks, along the foot of a wall.
  const nests: Disc[] = [...trees.map((t) => ({ x: t.x, z: t.z, r: 0.5 })), ...groups.map((g) => ({ x: g.x, z: g.z, r: g.scale }))]
  const nook = (r: Rng): { x: number; z: number } => {
    if (r() < 0.42 && site.walls.length > 0) {
      const w = site.walls[Math.floor(r() * site.walls.length)]
      const t = r()
      const out = 0.12 + r() * r() * 1.5
      return { x: w.ax + (w.bx - w.ax) * t + w.nx * out, z: w.az + (w.bz - w.az) * t + w.nz * out }
    }
    if (nests.length === 0) return { x: bounds.minX + r() * wide, z: bounds.minZ + r() * deep }
    const n = nests[Math.floor(r() * nests.length)]
    const a = r() * TAU
    const d = n.r + 0.1 + r() * r() * 2
    return { x: n.x + Math.sin(a) * d, z: n.z + Math.cos(a) * d }
  }
  const scatter = (part: number, most: number, r: number, lo: number, hi: number): Plant[] => {
    const own = source(part)
    const out: Plant[] = []
    for (let i = 0, n = Math.round(many(most) * share); i < n * 4 && out.length < n; i++) {
      const at = nook(own)
      const p = plant(at.x, at.z, own, lo, hi)
      if (site.free(at.x, at.z, r * p.scale)) out.push(p)
    }
    return out
  }
  const shrubs = scatter(5, PLANT.shrubs, 0.5, 0.55, 1.1)
  const tufts = scatter(6, PLANT.tufts, 0.12, 0.6, 1.25)
  const pebbles = scatter(7, PLANT.pebbles, 1, 0.03, 0.1)

  const ivy: IvySpot[] = []
  rnd = source(8)
  for (const w of site.walls) {
    const len = Math.hypot(w.bx - w.ax, w.bz - w.az)
    const n = Math.max(1, Math.round(len / PLANT.ivyEvery))
    for (let i = 0; i < n; i++) {
      const wideness = 2.6 + rnd() * 1.8
      const t = (i + 0.5 + (rnd() - 0.5) * 0.55) / n
      const high = w.height * (0.42 + rnd() * 0.42)
      const tint = rnd()
      // A gap here and there, so the wall is not papered.
      if (rnd() < 0.18 || len < wideness + 0.4) continue
      const at = clamp(t * len, wideness / 2 + 0.2, len - wideness / 2 - 0.2) / len
      ivy.push({
        x: w.ax + (w.bx - w.ax) * at, y: w.height, z: w.az + (w.bz - w.az) * at,
        yaw: Math.atan2(w.nx, w.nz), wide: wideness, high, tint,
      })
    }
  }
  return { trees, accents, planters, shrubs, tufts, boulders, pebbles, ivy }
}
