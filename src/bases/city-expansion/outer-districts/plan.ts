// The five district stamps as plain numbers. Pure: no DOM, no Three.
//
// Each is drawn in its own frame: middle at 0, front (toward the city) at +z, a street or open way from the front in.
// Everything goes through `Planner.put`, which refuses whatever would share room with something already there.
import { FACTION_IDS, clamp, makeRng, type FactionId, type Rng } from '../../core/index.ts'
import { inRect, type Rect } from '../../layout/index.ts'
import { MODELS } from './models.ts'
import { areaMeets, fullOffset, itemArea, itemsOverlap, rectArea, boxArea, joinOffsets, toLocal, type Offset } from './place.ts'
import { DISTRICT_THEMES } from './theme.ts'
import {
  DISTRICT_KINDS, type DistrictPlan, type DistrictSolid, type DistrictStampConfig, type DistrictStampKind, type GroundPatch,
  type GroundSurface, type ModelId, type OuterTier, type StampItem, type WaterFall,
} from './types.ts'

export const DISTRICT_DEPTH = 52

export const DISTRICT_INFO: Readonly<Record<DistrictStampKind, Readonly<{ name: string; width: number; unlock: OuterTier }>>> = {
  'residential-quarter': { name: 'Residential Quarter', width: 48, unlock: 2 },
  'artisan-alley': { name: 'Artisan Alley', width: 40, unlock: 3 },
  'canal-terrace': { name: 'Canal Terrace', width: 48, unlock: 3 },
  'monument-square': { name: 'Monument Square', width: 52, unlock: 4 },
  'parade-ground': { name: 'Grand Parade Ground', width: 84, unlock: 5 },
}

export const DEFAULT_DENSITY = 0.7

const STEP = { rise: 0.18, run: 0.34 }
const QUARTER = Math.PI / 2

const rect = (minX: number, maxX: number, minZ: number, maxZ: number): Rect => ({ minX, maxX, minZ, maxZ })

/** Lays things out in one plot of ground, never two in the same place. */
export class Planner {
  readonly patches: GroundPatch[] = []
  readonly items: StampItem[] = []
  readonly barriers: Rect[] = []
  readonly falls: WaterFall[] = []
  private readonly keep: Rect[] = []
  private readonly limit: Rect
  readonly rnd: Rng
  readonly faction: FactionId

  constructor(faction: FactionId, rnd: Rng, limit: Rect) {
    this.faction = faction
    this.rnd = rnd
    this.limit = limit
  }

  between(lo: number, hi: number): number {
    return lo + (hi - lo) * this.rnd()
  }

  pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.rnd() * list.length)]
  }

  ground(surface: GroundSurface, r: Rect, y = 0): void {
    if (r.maxX > r.minX && r.maxZ > r.minZ) this.patches.push({ ...r, y, surface })
  }

  /** Nothing solid may stand here. */
  clear(r: Rect): void {
    this.keep.push(r)
  }

  /** Still or running water behind a kerb, sunk into nothing: it stands a little above the ground. */
  pool(r: Rect, kerb = 0.5): void {
    const out = rect(r.minX - kerb, r.maxX + kerb, r.minZ - kerb, r.maxZ + kerb)
    this.ground('trim', out, 0.46)
    this.ground('fluid', r, 0.26)
    this.barriers.push(out)
  }

  put(model: ModelId, x: number, z: number, yaw = 0, o: { y?: number; scale?: [number, number, number]; tint?: number } = {}): boolean {
    const vary = MODELS[model].minor || model === 'arch' || model === 'monument' ? 0 : 0.03
    const s = 1 - vary * this.rnd()
    const item: StampItem = {
      model, x, z, y: o.y ?? 0, yaw, scale: o.scale ?? [s, 1 - vary * 2 * this.rnd(), s], tint: o.tint ?? this.tint(model),
    }
    const area = itemArea(item)
    if (area.some((p) => !inRect(this.limit, p.x, p.z))) return false
    const solid = MODELS[model].solid.length > 0
    if (solid && item.y < 3 && model !== 'arch' && this.keep.some((r) => areaMeets(area, r))) return false
    if (solid && this.barriers.some((r) => areaMeets(area, r))) return false
    if (this.items.some((other) => itemsOverlap(other, item))) return false
    this.items.push(item)
    return true
  }

  /** The first of these places with room. */
  tryAny(model: ModelId, spots: readonly (readonly [number, number, number])[], y = 0): boolean {
    return spots.some(([x, z, yaw]) => this.put(model, x, z, yaw, { y }))
  }

  /** A row of wall pieces from one point to another, stretched to fit. */
  wall(model: 'gardenWall' | 'balustrade', x0: number, z0: number, x1: number, z1: number, y = 0): void {
    const len = Math.hypot(x1 - x0, z1 - z0)
    if (len < 0.8) return
    const n = Math.max(1, Math.round(len / MODELS[model].w))
    const yaw = Math.atan2(-(z1 - z0), x1 - x0)
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n
      this.put(model, x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, yaw, { y, scale: [len / n / MODELS[model].w, 1, 1] })
    }
  }

  private tint(model: ModelId): number {
    const t = DISTRICT_THEMES[this.faction]
    if (model === 'bunting' || model === 'banner' || model === 'stand' || model === 'rack') return this.pick(t.cloth)
    if (model === 'tree' || model === 'tallTree' || model === 'gardenWall' || model === 'planter' || model === 'bed') {
      return this.pick([0xffffff, 0xe6ecd0, 0xf6e2c0, 0xd6e0cc])
    }
    return this.pick(t.render)
  }
}

type Draw = (p: Planner, density: number) => void

/** Yaw of a front that looks toward the street from this side of it. */
const inward = (side: number): number => -side * QUARTER

/** Stand buildings side by side from `from` to `to` with the spare room shared out; returns each one's middle. */
function row(p: Planner, models: readonly ModelId[], from: number, to: number, wide = -1, least = 0): { z: number; w: number }[] {
  const spare = to - from - models.reduce((n, m) => n + MODELS[m].w, 0)
  const share = models.map((_, i) => (i === wide ? 0 : 0.4 + p.rnd()))
  const sum = share.reduce((a, b) => a + b, 0)
  const loose = spare - (wide >= 0 ? least : 0)
  let at = from
  return models.map((m, i) => {
    at += i === wide ? least : (loose * share[i] * 0.98) / sum
    const w = MODELS[m].w
    const z = at + w / 2
    at += w
    return { z, w }
  })
}

const residential: Draw = (p, density) => {
  const X = 23.6
  p.ground('lawn', rect(-24, 24, -26, 26))
  p.ground('trim', rect(-4.2, 4.2, -26, 26))
  p.ground('cobble', rect(-3.7, 3.7, -26, 26))
  p.clear(rect(-3.4, 3.4, -26, 26))
  const court = Math.floor(p.rnd() * 8)
  let yards = 0
  for (const side of [-1, 1]) {
    p.wall('gardenWall', side * X, -25.3, side * X, 25.3)
    p.wall('gardenWall', side * 5, -25.65, side * 23.2, -25.65)
    p.wall('gardenWall', side * 5, 25.65, side * 23.2, 25.65)
    const pool: ModelId[] = ['townhouse', 'cottage', 'towerhouse', p.pick(['longhouse', 'townhouse', 'cottage'])]
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(p.rnd() * (i + 1))
      ;[pool[i], pool[j]] = [pool[j], pool[i]]
    }
    row(p, pool, -25, 25).forEach(({ z, w }, i) => {
      const plot = (side < 0 ? 0 : 4) + i
      const model = pool[i]
      const open = plot === court || (p.rnd() > 0.35 + density && plot % 2 === 0 && yards++ < 3)
      const back = 5.2 + MODELS[model].d
      if (open) {
        // A shared court in place of a house.
        p.ground('paving', rect(Math.min(side * 4.2, side * 17), Math.max(side * 4.2, side * 17), z - w / 2, z + w / 2))
        p.put(plot === court ? 'well' : 'planter', side * 10.5, z, inward(side))
        p.put('tree', side * 16, z + 1.4)
        p.put('bench', side * 10.5, z - w / 2 + 1, 0)
        p.put('bench', side * 10.5, z + w / 2 - 1, Math.PI)
        p.put('lantern', side * 5.4, z + w / 2 - 1)
      } else {
        const x = side * (5 + MODELS[model].d / 2 + p.rnd() * 0.6)
        p.ground('paving', rect(Math.min(side * 4.2, x), Math.max(side * 4.2, x), z - 1.2, z + 1.2))
        p.put(model, x, z, inward(side))
      }
      // Gardens behind.
      const gz = z + p.between(-1, 1)
      if (p.rnd() < 0.5) p.put('tree', side * 19.6, gz + 1.8)
      else p.put('shed', side * 20.4, gz, inward(side))
      const beds = Math.round(1 + density * 2)
      for (let k = 0; k < beds; k++) {
        const bx = side * p.between(16.5, 21.5)
        const bz = z + p.between(-w / 2 + 1, w / 2 - 1)
        if (p.put('bed', bx, bz, p.pick([0, QUARTER]))) p.ground('soil', rect(bx - 1.7, bx + 1.7, bz - 1.7, bz + 1.7))
      }
      if (i < 3) p.wall('gardenWall', side * (back + 0.8), z + w / 2 + 0.3, side * 23.2, z + w / 2 + 0.3)
      if (p.rnd() < density) p.tryAny(p.pick(['barrels', 'crates', 'planter']), [[side * 4.75, z + w / 2 + 0.2, inward(side)], [side * 18, z, 0]])
    })
  }
  for (const z of [-24, -8, 8, 24]) p.tryAny('lantern', [[4.1, z, 0], [-4.1, z, 0], [4.1, z + 1.5, 0]])
  if (density > 0.35) for (const z of [-15, 1, 16]) p.put('bunting', 0, z, 0, { y: 4.8 })
}

const artisan: Draw = (p, density) => {
  p.ground('soil', rect(-20, 20, -26, 26))
  p.ground('trim', rect(-4.7, 4.7, -26, 26))
  p.ground('cobble', rect(-4.3, 4.3, -26, 26))
  p.clear(rect(-2.4, 2.4, -26, 26))
  p.put('arch', 0, 24.2)
  for (const side of [-1, 1]) {
    p.wall('gardenWall', side * 19.65, -25.3, side * 19.65, 25.3)
    p.wall('gardenWall', side * 5.2, -25.65, side * 19.3, -25.65)
    p.wall('gardenWall', side * 6.4, 25.65, side * 19.3, 25.65)
    const shops: ModelId[] = Array.from({ length: 5 }, () => p.pick(['workshop', 'atelier'] as const))
    const gate = 1 + Math.floor(p.rnd() * 4)
    const closed = p.rnd() > 0.3 + density ? Math.floor(p.rnd() * 5) : -1
    const spots = row(p, shops, -25.2, 22.4, gate, 4.6)
    const gap = spots[gate].z - spots[gate].w / 2 - 2.3
    // The way through to the yards behind.
    const way = rect(Math.min(side * 3, side * 19.2), Math.max(side * 3, side * 19.2), gap - 1.5, gap + 1.5)
    p.clear(way)
    p.ground('cobble', way)
    spots.forEach(({ z, w }, i) => {
      if (i === closed) {
        p.ground('paving', rect(Math.min(side * 4.7, side * 14), Math.max(side * 4.7, side * 14), z - w / 2, z + w / 2))
        p.put('tree', side * 11, z)
        p.put('rack', side * 6.6, z - 2, inward(side))
        p.put('rack', side * 6.6, z + 1.4, inward(side))
      } else p.put(shops[i], side * (4.9 + MODELS[shops[i]].d / 2), z, inward(side))
      if (p.rnd() < 0.3 + density * 0.6) {
        const m = p.pick(['rack', 'crates', 'barrels', 'rack'] as const)
        p.put(m, side * (4.7 - MODELS[m].d / 2), z + p.pick([-2.4, 2.4]), inward(side))
      }
      const y = p.rnd()
      const yard = side * 17
      if (i % 2 === 0) p.put('kiln', yard, z, inward(side))
      else if (y < 0.6) p.put('shed', yard, z, inward(side))
      for (let k = 0; k < Math.round(density * 3); k++) {
        p.put(p.pick(['crates', 'barrels'] as const), side * p.between(15.6, 18.2), z + p.between(-3.6, 3.6), p.pick([0, QUARTER]))
      }
    })
  }
  for (const z of [-22, -11, 0, 11, 18]) if (p.rnd() < 0.4 + density * 0.6) p.put('bunting', 0, z, 0, { y: 4.7 + p.rnd() * 0.4 })
  for (const [side, z] of [[1, -25], [-1, -16], [1, -6], [-1, 5], [1, 15]]) p.tryAny('lantern', [[side * 4.1, z, 0], [side * 4.1, z + 1.8, 0], [side * 4.1, z - 1.8, 0]])
}

const canal: Draw = (p, density) => {
  const t = DISTRICT_THEMES[p.faction]
  const steps = Math.round(t.terrace / STEP.rise)
  const rise = t.terrace / steps
  const run = steps * STEP.run
  const top = -4
  p.ground('paving', rect(-24, 24, -26, 26))
  // The terrace, and the stair let into it.
  p.ground('paving', rect(-24, 24, -26, top), t.terrace)
  for (const side of [-1, 1]) {
    const x0 = Math.min(side * 5, side * 22.8), x1 = Math.max(side * 5, side * 22.8)
    p.ground('lawn', rect(x0, x1, -13.5, -6), t.terrace)
    p.ground('lawn', rect(x0, x1, 13.5, 24.6))
  }
  p.ground('cobble', rect(-3, 3, 9, 26))
  for (let i = 0; i < steps; i++) p.ground('trim', rect(-3, 3, top - (i + 1) * STEP.run, top - i * STEP.run), (i + 1) * rise)
  p.clear(rect(-3, 3, -14, 26))
  p.clear(rect(-22, 22, -14, -12.8))
  // Canal, and a bridge over it.
  for (const side of [-1, 1]) {
    const x0 = Math.min(side * 3.5, side * 23), x1 = Math.max(side * 3.5, side * 23)
    p.ground('trim', rect(Math.min(side * 3, side * 23.6), Math.max(side * 3, side * 23.6), 1.4, 8.6), 0.46)
    p.ground('fluid', rect(x0, x1, 2, 8), 0.26)
    p.barriers.push(rect(Math.min(side * 3, side * 23.6), Math.max(side * 3, side * 23.6), 1.4, 8.6))
  }
  p.ground('trim', rect(-3, 3, 0.7, 9.3), 0.2)
  p.ground('trim', rect(-3, 3, 1.05, 8.95), 0.4)
  p.ground('paving', rect(-3, 3, 1.4, 8.6), 0.6)
  for (const side of [-1, 1]) {
    const y = t.terrace
    p.wall('balustrade', side * 2.74, 1.5, side * 2.74, 8.5, 0.6)
    // Every edge of the terrace is railed.
    p.wall('balustrade', side * 3.55, top - 0.28, side * 23.4, top - 0.28, y)
    p.wall('balustrade', side * 3.28, top, side * 3.28, top - run, y)
    p.wall('balustrade', side * 23.7, top, side * 23.7, -26, y)
    p.wall('balustrade', side * 0.02, -25.7, side * 23.4, -25.7, y)
    // Water comes down the wall into a basin at its foot.
    const fx = side * (13 + p.between(-1.5, 1.5))
    p.pool(rect(fx - 1.7, fx + 1.7, -3.5, -1.6), 0.4)
    p.put('spout', fx, top + 0.55, 0, { y: y - 1.5, scale: [1, 1, 1] })
    p.falls.push({ x: fx, z: top + 0.95, width: 1.3, top: y - 0.95, bottom: 0.26 })
  }
  // Houses along the back of the terrace, looking over the water.
  const back = -20.2
  for (const side of [-1, 1]) {
    const two: ModelId[] = p.pick([['cottage', 'towerhouse'], ['townhouse', 'cottage'], ['cottage', 'townhouse']] as const).slice()
    row(p, two, 1.4, 23.2).forEach(({ z: x }, i) => {
      if (i === 1 && p.rnd() > 0.45 + density) p.put('pavilion', side * x, back, 0, { y: t.terrace })
      else p.put(two[i], side * x, back, 0, { y: t.terrace })
    })
    for (const x of [7.5, 13, 18.5]) if (p.rnd() < 0.45 + density * 0.5) p.put(p.pick(['tree', 'tallTree'] as const), side * x, -9.2, 0, { y: t.terrace })
    p.put('bench', side * 10.2, -5.6, 0, { y: t.terrace })
    p.put('lantern', side * 4.4, -14.6, 0, { y: t.terrace })
    // The promenade.
    p.put(p.rnd() < 0.3 + density * 0.6 ? 'pavilion' : 'planter', side * 17, 18.6)
    p.put('tree', side * 8.6, 21.6)
    if (p.rnd() < 0.3 + density) p.put('tree', side * 8.4, 15)
    for (const x of [6, 12, 18]) p.put(p.pick(['bench', 'planter'] as const), side * x, 10.2, Math.PI)
    p.put('lantern', side * 3.7, 10.3)
    p.put('lantern', side * 3.8, 24.8)
    p.put('brazier', side * 4.6, -2.6)
    p.put('planter', side * 20.8, -2.4)
  }
}

const monument: Draw = (p, density) => {
  p.ground('paving', rect(-26, 26, -26, 26))
  p.ground('trim', rect(-13.6, 13.6, -13.6, 13.6))
  p.ground('cobble', rect(-13, 13, -13, 13))
  p.ground('trim', rect(-9.4, 9.4, -9.4, 9.4))
  p.ground('paving', rect(-8.9, 8.9, -8.9, 8.9))
  for (const s of [-3.4, 3]) {
    p.ground('trim', rect(s, s + 0.4, 9.4, 26))
    p.ground('trim', rect(s, s + 0.4, -26, -9.4))
  }
  p.clear(rect(-3.4, 3.4, 7.6, 26))
  p.clear(rect(-3.4, 3.4, -26, -7.6))
  p.put('monument', 0, 0, p.pick([0, QUARTER, Math.PI, -QUARTER]), { scale: [1, p.between(0.94, 1), 1] })
  const hall = p.rnd() < 0.5 ? 1 : -1
  for (const side of [-1, 1]) {
    if (side === hall || density > 0.55) p.put('hall', side * 20.2, 0, inward(side))
    else {
      p.put('colonnade', side * 23.6, -6.2, inward(side))
      p.put('colonnade', side * 23.6, 6.2, inward(side))
    }
    const garden = (minZ: number, maxZ: number): void => {
      p.ground('trim', rect(Math.min(side * 6.2, side * 24.6), Math.max(side * 6.2, side * 24.6), minZ - 0.3, maxZ + 0.3))
      p.ground('lawn', rect(Math.min(side * 6.5, side * 24.3), Math.max(side * 6.5, side * 24.3), minZ, maxZ))
    }
    // Front: a still pool before a lawn. Back: a colonnade under trees.
    p.pool(rect(Math.min(side * 8, side * 22), Math.max(side * 8, side * 22), 15.2, 17.6))
    garden(19.4, 24.8)
    p.put('tree', side * 10, 22.2)
    p.put('tree', side * 20.6, 22.2)
    if (density > 0.3) p.put('tallTree', side * 15.3, 22.2)
    garden(-20.4, -14.6)
    p.put('colonnade', side * 15.4, -23.8)
    p.put('tree', side * 10, -17.5)
    p.put('tree', side * 20.8, -17.5)
    if (density > 0.4) p.put('tallTree', side * 15.4, -17.5)
    p.put('banner', side * 4.9, 13.8)
    p.put('banner', side * 4.9, -13.4)
    p.put('banner', side * 4.9, 24.4)
    for (const z of [-10.8, 10.8]) {
      p.put('lantern', side * 10.8, z)
      p.put('bench', side * 7.6, z, z > 0 ? Math.PI : 0)
      if (p.rnd() < 0.4 + density) p.put('planter', side * 13, z, 0)
    }
    p.put('brazier', side * 8.9, 0)
  }
}

const parade: Draw = (p, density) => {
  p.ground('cobble', rect(-42, 42, -26, 26))
  const stand = -1
  p.ground('trim', rect(-28.6, 25.6, -19.6, 19.6))
  p.ground('paving', rect(-28, 25, -19, 19))
  // Lines to form up on.
  for (let x = -21; x <= 20; x += 7) if (Math.abs(x) > 6) p.ground('trim', rect(x - 0.16, x + 0.16, -17, 17))
  for (const z of [-17, 16.7]) {
    p.ground('trim', rect(-26, -6.2, z, z + 0.3))
    p.ground('trim', rect(6.2, 23, z, z + 0.3))
  }
  for (const x of [-5.4, 5]) p.ground('trim', rect(x, x + 0.4, -26, 26))
  p.clear(rect(-5, 5, -26, 26))
  // The marching ground itself stays bare but for the practice posts.
  p.clear(rect(-28, 9, -18.4, 18.4))
  p.put('arch', 0, -24.2, Math.PI)
  p.put('stand', stand * 35.6, 0, QUARTER, { scale: [1, 1, 1] })
  for (const s of [-1, 1]) {
    if (density > 0.4 || s > 0) p.put('pavilion', -35.6, s * 14.6)
    else p.put('tree', -35.6, s * 14.6)
    p.put('hall', 34.6, s * 9.2, -QUARTER)
    p.put('tree', -38.4, s * 22.4)
    p.put('tree', 38.4, s * 22.4)
    p.put('tallTree', 31.6, s * 21.6)
    for (const x of [-32.5, -26.5, -20.5, -14.5, -8.5, 8.5, 14.5, 20.5, 26.5]) p.put('banner', x, s * 22.2, s > 0 ? Math.PI : 0)
    p.put('brazier', 27.4, s * 18.4)
    p.put('brazier', -30, s * 11)
    p.put('lantern', 6.4, s * 24.6)
    p.put('lantern', -6.4, s * 24.6)
    for (const x of [-23.5, -17.5, -11.5, 11.5, 17.5, 23.5]) if (p.rnd() < 0.3 + density * 0.6) p.put(p.pick(['bench', 'planter'] as const), x, s * 24.9, s > 0 ? Math.PI : 0)
    p.put('rack', 27.6, s * 3, -QUARTER)
    p.put('rack', 27.6, s * 14, -QUARTER)
  }
  for (const x of [12.2, 16.4, 20.6]) for (const z of [-13, -8, 8, 13]) if (p.rnd() < 0.25 + density * 0.7) p.put('practicePost', x, z, -QUARTER)
}

const DRAW: Readonly<Record<DistrictStampKind, Draw>> = {
  'residential-quarter': residential,
  'artisan-alley': artisan,
  'canal-terrace': canal,
  'monument-square': monument,
  'parade-ground': parade,
}

const flip = <T extends Rect>(r: T): T => ({ ...r, minX: -r.maxX, maxX: -r.minX })

/** One district as plain numbers. The same config always gives the same plan. */
export function planDistrictStamp(kind: DistrictStampKind, config: DistrictStampConfig): DistrictPlan {
  if (!DISTRICT_KINDS.includes(kind)) throw new Error(`no such district: ${kind}`)
  if (!FACTION_IDS.includes(config.faction)) throw new Error(`no such faction: ${config.faction}`)
  const { width } = DISTRICT_INFO[kind]
  const density = clamp(config.density ?? DEFAULT_DENSITY, 0, 1)
  const mirror = config.mirror ?? false
  const seed = Math.trunc(config.seed)
  const mix = Math.imul(seed ^ 0x5bd1e995, 0x01000193) + DISTRICT_KINDS.indexOf(kind) * 7919 + FACTION_IDS.indexOf(config.faction) * 104729
  const p = new Planner(config.faction, makeRng(mix), rect(-width / 2, width / 2, -DISTRICT_DEPTH / 2, DISTRICT_DEPTH / 2))
  DRAW[kind](p, density)
  return {
    kind, faction: config.faction, seed, mirror, density, width, depth: DISTRICT_DEPTH,
    patches: mirror ? p.patches.map(flip) : p.patches,
    items: mirror ? p.items.map((i) => ({ ...i, x: -i.x, yaw: -i.yaw })) : p.items,
    barriers: mirror ? p.barriers.map(flip) : p.barriers,
    falls: mirror ? p.falls.map((f) => ({ ...f, x: -f.x })) : p.falls,
    offset: fullOffset(config.offset),
  }
}

/** What stops a walker, where the district stands. */
export function planSolids(plan: Pick<DistrictPlan, 'items' | 'barriers'>, offset: Offset, id: string): DistrictSolid[] {
  const out: DistrictSolid[] = plan.barriers.map((r, i) => ({ id: `${id}-water-${i}`, area: rectArea(offset, r), height: offset.y + 0.5 }))
  plan.items.forEach((it, i) => {
    const m = MODELS[it.model]
    const at = joinOffsets(offset, { x: it.x, y: it.y, z: it.z, yaw: it.yaw })
    m.solid.forEach(([x, z, w, d], k) => {
      const [sx, sy, sz] = it.scale
      out.push({ id: `${id}-${it.model}-${i}-${k}`, area: boxArea(at, x * sx, z * sz, w * sx, d * sz), height: at.y + m.h * sy })
    })
  })
  return out
}

/** How high the ground is at a point of a plan's own frame; null outside it. */
export function patchHeight(patches: readonly GroundPatch[], x: number, z: number): number | null {
  for (let i = patches.length - 1; i >= 0; i--) if (inRect(patches[i], x, z)) return patches[i].y
  return null
}

export function planHeightAt(plan: DistrictPlan, x: number, z: number): number | null {
  const p = toLocal(plan.offset, x, z)
  const y = patchHeight(plan.patches, p.x, p.z)
  return y === null ? null : y + plan.offset.y
}
