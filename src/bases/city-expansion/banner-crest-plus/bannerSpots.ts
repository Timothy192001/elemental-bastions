// Where a city's banners and flags hang (pure). Read off the perimeter itself: its modules and its colliders, so walls
// of another size are dressed as well. Banners on the towers and in the yard hang over the plain ones built into the stone.
import type { FortressCollider, PlacedModule } from '../../city-details/walls-gates-towers/index.ts'
import { FLAG_YAW } from './bannerClothAnim.ts'
import { CLOTHS, type ClothId } from './cloths.ts'

export const SITES = ['yard', 'field', 'rampart', 'tower', 'gatehouse'] as const
export type SiteId = (typeof SITES)[number]
export const SITE_NAMES: Readonly<Record<SiteId, string>> = {
  yard: 'Walls, city side', field: 'Walls, outside', rampart: 'Rampart flags', tower: 'Towers', gatehouse: 'Gatehouse',
}

export interface BannerSpot {
  readonly id: string
  readonly site: SiteId
  readonly cloth: ClothId
  /** The middle of the bar, or the foot of a flag's pole. */
  readonly x: number
  readonly y: number
  readonly z: number
  /** The way its face looks; 0 is +z. A flag's follows the wind. */
  readonly yaw: number
  readonly scale: number
}

/** What a planner needs of a perimeter: `buildCityPerimeter(...)` has both. */
export interface PerimeterLike {
  readonly modules: readonly PlacedModule[]
  readonly colliders: readonly FortressCollider[]
}

/** Which banners the player has taken down. A new spot is always dressed. */
export interface Hanging {
  readonly down: readonly string[]
}

export const ALL_HUNG: Hanging = { down: [] }

export const isHung = (h: Hanging, id: string): boolean => !h.down.includes(id)

export function setHung(h: Hanging, ids: readonly string[], up: boolean): Hanging {
  const down = new Set(h.down)
  for (const id of ids) if (up) down.delete(id)
  else down.add(id)
  return { down: [...down].sort() }
}

export function normalizeHanging(raw: unknown): Hanging {
  const down = (raw as { down?: unknown } | null)?.down
  return { down: Array.isArray(down) ? [...new Set(down.filter((v): v is string => typeof v === 'string' && v.length < 64))].sort().slice(0, 500) : [] }
}

/** The parapet stands this high over a walk, and a tower's shaft stands this far within its foot (walls-gates-towers). */
const PARAPET = 1.05
const SHAFT = 0.32

export function planBannerSpots({ modules, colliders }: PerimeterLike): BannerSpot[] {
  const out: BannerSpot[] = []
  const box = (id: string): FortressCollider | undefined => colliders.find((c) => c.id === id)
  for (const m of modules) {
    const s = Math.sin(m.yaw)
    const k = Math.cos(m.yaw)
    // from a module's own frame (x along it, z out of the city) to the city's
    const add = (id: string, site: SiteId, cloth: ClothId, x: number, y: number, z: number, turn: number, scale: number): void => {
      out.push({ id: `${m.id}/${id}`, site, cloth, x: m.x + x * k + z * s, y, z: m.z - x * s + z * k, yaw: cloth === 'flag' ? FLAG_YAW : m.yaw + turn, scale })
    }
    /** A collider in the module's own frame; modules on the sides stand at quarter turns. */
    const local = (c: FortressCollider): { x0: number; x1: number; z0: number; z1: number } => {
      const at = (x: number, z: number): [number, number] => [(x - m.x) * k - (z - m.z) * s, (x - m.x) * s + (z - m.z) * k]
      const [ax, az] = at(c.min.x, c.min.z)
      const [bx, bz] = at(c.max.x, c.max.z)
      return { x0: Math.min(ax, bx), x1: Math.max(ax, bx), z0: Math.min(az, bz), z1: Math.max(az, bz) }
    }

    if (m.kind === 'wall') {
      const wall = box(`${m.id}/wall`)
      if (!wall) continue
      const H = wall.max.y - PARAPET
      const { z0, z1 } = local(wall)
      const stairs = box(`${m.id}/stair`)
      const stair = stairs && local(stairs)
      const scale = Math.min(1.4, Math.max(0.55, H / 7))
      const half = (CLOTHS.drape.width / 2 + 0.3) * scale
      // yard side: over the plain banners, which hang in every other arch
      const arches = Math.max(1, Math.round(m.length / 4))
      for (let i = arches > 1 ? 1 : 0; i < arches; i += 2) {
        const x = -m.length / 2 + ((i + 0.5) * m.length) / arches
        if (stair && x + half > stair.x0 && x - half < stair.x1) continue
        add(`yard-${i}`, 'yard', 'drape', x, H - 0.68 * scale, z0 - 0.22, Math.PI, scale)
      }
      // outside: between two buttresses, by the middle of the wall
      const bays = Math.max(1, Math.round(m.length / 6.5))
      if (bays > 1 && m.tier !== 'fortified') {
        add('field', 'field', 'drape', -m.length / 2 + (Math.floor(bays / 2) * m.length) / bays, H - 1.12 * scale, z1 + 0.12, 0, scale)
      }
      // against the parapet, out of the way of whoever walks there
      if (m.length >= 6 && m.tier !== 'fortified') add('flag', 'rampart', 'flag', 0, H, z1 - 0.62, 0, 1)
    } else if (m.kind === 'watchtower' || m.kind === 'bastion') {
      const body = box(`${m.id}/body`)
      if (!body) continue
      const S = body.max.y - PARAPET
      const shaft = m.length / 2 - SHAFT
      if (m.kind === 'bastion') {
        add('out', 'tower', 'drape', 0, S - 1.15, shaft + 0.46, 0, Math.min(1.3, Math.max(0.6, S / 9.2)))
        continue
      }
      const scale = Math.min(1.3, Math.max(0.6, S / 13))
      add('out', 'tower', 'long', 0, S - 1.15, shaft + 0.46, 0, scale)
      add('yard', 'tower', 'long', 0, S - 1.15, -shaft - 0.46, Math.PI, scale)
    } else if (m.kind === 'gate') {
      for (const side of ['left', 'right'] as const) {
        const tower = box(`${m.id}/tower-${side}`)
        if (!tower) continue
        const t = local(tower)
        const S = tower.max.y - PARAPET
        const shaft = (t.x1 - t.x0) / 2 - SHAFT
        const [cx, cz] = [(t.x0 + t.x1) / 2, (t.z0 + t.z1) / 2]
        const scale = Math.min(1.3, Math.max(0.6, S / 13))
        add(`out-${side}`, 'gatehouse', 'long', cx, S - 1.15, cz + shaft + 0.46, 0, scale)
        add(`yard-${side}`, 'gatehouse', 'long', cx, S - 1.15, cz - shaft - 0.46, Math.PI, scale)
      }
      const arch = box(`${m.id}/arch`)
      if (arch) add('flag', 'gatehouse', 'flag', 0, arch.max.y - PARAPET, local(arch).z1 - 0.12, 0, 1.3)
    }
  }
  return out
}

/** One place on the picker's plan: a stretch of wall, a tower or the gate, with all that hangs there. */
export interface PlanDot {
  readonly id: string
  readonly ids: readonly string[]
  /** 0..1 across the plan and down it; the gate is in the middle of its foot. */
  readonly x: number
  readonly y: number
}

/**
 * The city's edge as a square of dots, in the order they stand in but evenly spread, so each is wide enough to tap.
 * Seen from above with +z, the gate's side, at the foot.
 */
export function planDots(spots: readonly BannerSpot[]): PlanDot[] {
  const places = new Map<string, BannerSpot[]>()
  for (const s of spots) {
    const id = s.id.split('/')[0]
    places.set(id, [...(places.get(id) ?? []), s])
  }
  const all = [...places].map(([id, list]) => ({
    id,
    ids: list.map((s) => s.id),
    x: list.reduce((n, s) => n + s.x, 0) / list.length,
    z: list.reduce((n, s) => n + s.z, 0) / list.length,
  }))
  const rx = Math.max(1, ...all.map((p) => Math.abs(p.x)))
  const rz = Math.max(1, ...all.map((p) => Math.abs(p.z)))
  const out: PlanDot[] = []
  const sides = { front: [], back: [], left: [], right: [] } as Record<'front' | 'back' | 'left' | 'right', typeof all>
  for (const p of all) {
    const [x, z] = [p.x / rx, p.z / rz]
    if (p.id.startsWith('bastion')) out.push({ id: p.id, ids: p.ids, x: x < 0 ? 0 : 1, y: z < 0 ? 0 : 1 })
    else sides[Math.abs(z) >= Math.abs(x) ? (z < 0 ? 'back' : 'front') : x < 0 ? 'left' : 'right'].push(p)
  }
  for (const [side, list] of Object.entries(sides)) {
    const flat = side === 'front' || side === 'back'
    list.sort((a, b) => (flat ? a.x - b.x : a.z - b.z))
    list.forEach((p, i) => {
      const t = (i + 1) / (list.length + 1)
      out.push({ id: p.id, ids: p.ids, x: flat ? t : side === 'left' ? 0 : 1, y: flat ? (side === 'back' ? 0 : 1) : t })
    })
  }
  return out
}
