// Where traps may be built, how many, and the list a base keeps. Pure: no DOM, no Three, no storage.
//
// Everything is in the base layout's frame (`src/bases/layout`): the War Gate faces +z.
import {
  LAYOUT, inRect, octagon, polygonsOverlap, rectPolygon, zoneOf, type BaseLayout, type Point, type Polygon, type Rect,
} from '../../layout/index.ts'
import { trapLimit } from '../../siege/defense/traps/index.ts'
import { DEFENSE_TRAPS, inTrapArea, isDefenseTrapKind, type DefenseTrapKind, type PlacedTrap } from './trapCatalog.ts'

export const TRAP_GRID = {
  /** Its middle snaps to multiples of this (m), its facing to this (radians). */
  step: 0.5,
  turn: Math.PI / 4,
  /** How far out from the wall's face the approaches may be trapped. */
  approach: 28,
  /** Room between two traps, and round people, things to use and solids. */
  gap: 0.4,
  body: 0.8,
  /** Half the width that barricades leave open down the middle, inside the gate and out. */
  wayHalf: 1.5,
  /** Room for the gate's leaves on both sides of the wall. */
  gateRoom: 2,
} as const

export interface TrapSite {
  /** The ground traps may stand on. A trap stands wholly in one of them. */
  regions: readonly { id: 'approach' | 'courtyard' | 'avenue'; area: Rect }[]
  /** The gate's own passage. */
  gate: Rect
  solids: readonly Polygon[]
  /** Where people stand, and where the player stands to use something. */
  spots: readonly Point[]
}

/** The ground of a base: outside the front wall, the court inside the gate, and the avenue behind it.
 *  `more` is what else stands there, such as the siege field's rocks or pieces built in edit mode. */
export function trapSite(layout: BaseLayout, more: readonly Polygon[] = []): TrapSite {
  const { outer, gateOpening } = layout.walls
  const court = zoneOf(layout, 'war-gate').bounds
  const half = LAYOUT.avenueWidth / 2
  return {
    regions: [
      { id: 'approach', area: { minX: outer.minX, maxX: outer.maxX, minZ: outer.maxZ + 0.5, maxZ: outer.maxZ + TRAP_GRID.approach } },
      { id: 'courtyard', area: court },
      { id: 'avenue', area: { minX: -half, maxX: half, minZ: court.minZ - 12, maxZ: court.minZ + 1 } },
    ],
    gate: { ...gateOpening, minZ: gateOpening.minZ - TRAP_GRID.gateRoom, maxZ: gateOpening.maxZ + TRAP_GRID.gateRoom },
    solids: [...layout.solids.map((s) => s.area), ...more],
    spots: [...layout.npcs, ...layout.interactions].map(({ x, z }) => ({ x, z })),
  }
}

/** A trap's ground as a convex outline, `pad` metres wider all round. */
export function trapOutline(t: Pick<PlacedTrap, 'kind' | 'x' | 'z' | 'yaw'>, pad = 0): Point[] {
  const { hx, hz, r } = DEFENSE_TRAPS[t.kind].footprint
  if (hx === 0 && hz === 0) return octagon(t.x, t.z, r + pad)
  const s = Math.sin(t.yaw)
  const c = Math.cos(t.yaw)
  const x = hx + r + pad
  const z = hz + r + pad
  return rectPolygon({ minX: -x, maxX: x, minZ: -z, maxZ: z }).map((p) => ({ x: t.x + p.x * c + p.z * s, z: t.z - p.x * s + p.z * c }))
}

/** What the peaceful city's walker has to go round. */
export const trapSolids = (traps: readonly PlacedTrap[]): Point[][] =>
  traps.filter((t) => DEFENSE_TRAPS[t.kind].solid).map((t) => trapOutline(t))

/** The spot and facing a trap snaps to. */
export function snapTrap(x: number, z: number, yaw: number): { x: number; z: number; yaw: number } {
  const to = (v: number, step: number): number => Math.round(v / step) * step || 0
  const full = Math.PI * 2
  return { x: to(x, TRAP_GRID.step), z: to(z, TRAP_GRID.step), yaw: to((((yaw % full) + full) % full), TRAP_GRID.turn) % full }
}

/** The same traps in another frame: turned by `yaw`, then moved. A base siege is fought half a turn round:
 *  `trapsIn(yard.traps, { x: 0, z: 0, yaw: Math.PI })`. */
export function trapsIn(traps: readonly PlacedTrap[], to: { x: number; z: number; yaw: number }): PlacedTrap[] {
  const s = Math.sin(to.yaw)
  const c = Math.cos(to.yaw)
  return traps.map((t) => ({ ...t, x: to.x + t.x * c + t.z * s, z: to.z - t.x * s + t.z * c, yaw: t.yaw + to.yaw }))
}

export type BuildProblem = 'limit' | 'kind-limit' | 'off-ground' | 'gate' | 'blocked' | 'people' | 'closes-way' | 'crowded'

export const BUILD_PROBLEM_TEXT: Readonly<Record<BuildProblem, string>> = {
  limit: 'No trap places left. Raise your base level for more.',
  'kind-limit': 'No more of this trap. Mix in another kind.',
  'off-ground': 'Traps go outside the front wall, in the gate court or on the avenue behind it.',
  gate: 'The War Gate needs room to open.',
  blocked: 'Something solid is in the way.',
  people: 'Someone needs to stand here.',
  'closes-way': 'Leave the middle open: your own army goes out this way.',
  crowded: 'Too close to another trap.',
}

export type BuildResult = { ok: true; trap: PlacedTrap } | { ok: false; problem: BuildProblem }

/** The traps one base has built. Money is the caller's: `DEFENSE_TRAPS[kind].cost` to build, `trapRefund` back. */
export class TrapYard {
  readonly site: TrapSite
  /** 1-10; `trapLimit` says how many traps that allows. */
  level: number
  private list: readonly PlacedTrap[] = []
  private next = 1

  constructor(site: TrapSite, level: number) {
    this.site = site
    this.level = level
  }

  /** A new list after every change, so a caller can keep one to go back to. */
  get traps(): readonly PlacedTrap[] {
    return this.list
  }

  /** Why a trap cannot stand here, or null if it can. `moving`: the id of the trap that would leave its old place. */
  problem(kind: DefenseTrapKind, x: number, z: number, yaw: number, moving = 0): BuildProblem | null {
    const others = this.list.filter((t) => t.id !== moving)
    const limit = trapLimit(this.level)
    if (!moving && others.length >= limit.total) return 'limit'
    if (!moving && others.filter((t) => t.kind === kind).length >= limit.each) return 'kind-limit'

    const spec = DEFENSE_TRAPS[kind]
    const at = { kind, x, z, yaw }
    const own = trapOutline(at)
    if (polygonsOverlap(own, rectPolygon(this.site.gate))) return 'gate'
    if (!this.site.regions.some(({ area }) => own.every((p) => inRect(area, p.x, p.z)))) return 'off-ground'
    if (spec.solid && own.some((p) => Math.sign(p.x) !== Math.sign(x) || Math.abs(p.x) < TRAP_GRID.wayHalf)) return 'closes-way'
    const wide = trapOutline(at, TRAP_GRID.gap)
    if (this.site.solids.some((s) => polygonsOverlap(wide, s))) return 'blocked'
    if (this.site.spots.some((p) => inTrapArea(at, spec.footprint, p.x, p.z, TRAP_GRID.body))) return 'people'
    return others.some((t) => polygonsOverlap(wide, trapOutline(t))) ? 'crowded' : null
  }

  place(kind: DefenseTrapKind, x: number, z: number, yaw: number): BuildResult {
    const at = snapTrap(x, z, yaw)
    const problem = this.problem(kind, at.x, at.z, at.yaw)
    if (problem) return { ok: false, problem }
    const trap: PlacedTrap = { id: this.next++, kind, ...at }
    this.list = [...this.list, trap]
    return { ok: true, trap }
  }

  /** Moves or turns a trap; it keeps its id. An id that is not there gives null. */
  move(id: number, x: number, z: number, yaw: number): BuildResult | null {
    const old = this.list.find((t) => t.id === id)
    if (!old) return null
    const at = snapTrap(x, z, yaw)
    const problem = this.problem(old.kind, at.x, at.z, at.yaw, id)
    if (problem) return { ok: false, problem }
    const trap: PlacedTrap = { ...old, ...at }
    this.list = this.list.map((t) => (t === old ? trap : t))
    return { ok: true, trap }
  }

  /** Takes a trap down and gives back what stood there, or null. */
  remove(id: number): PlacedTrap | null {
    const old = this.list.find((t) => t.id === id)
    if (!old) return null
    this.list = this.list.filter((t) => t !== old)
    return old
  }

  /** For a save, as plain JSON. */
  pack(): PackedTraps {
    return { version: 1, traps: this.list.map(({ kind, x, z, yaw }) => ({ kind, x, z, yaw })) }
  }

  /** Puts a saved list in place of this one. Gives back the traps that no longer fit, so they can be paid back;
   *  what is not a trap at all is passed over. */
  load(raw: unknown): DefenseTrapKind[] {
    this.list = []
    const saved = (raw as Partial<PackedTraps> | null)?.version === 1 ? (raw as { traps?: unknown }).traps : null
    const lost: DefenseTrapKind[] = []
    if (!Array.isArray(saved)) return lost
    for (const t of saved as (Partial<PlacedTrap> | null)[]) {
      if (!t || !isDefenseTrapKind(t.kind)) continue
      const { kind, x, z, yaw } = t
      const fits = Number.isFinite(x) && Number.isFinite(z) && Number.isFinite(yaw) && this.place(kind, x!, z!, yaw!).ok
      if (!fits) lost.push(kind)
    }
    return lost
  }
}

export interface PackedTraps {
  version: 1
  traps: { kind: DefenseTrapKind; x: number; z: number; yaw: number }[]
}
