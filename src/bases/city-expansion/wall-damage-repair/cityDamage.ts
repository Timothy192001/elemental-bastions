// A city under siege, wave after wave: walls, fires and repair crews on one clock. Pure; this is what the Wave Manager
// talks to. `visuals.ts` draws it and decides nothing.
import type { FactionId } from '../../core/index.ts'
import { starterBaseLayout, type BaseLayout, type Point } from '../../layout/index.ts'
import {
  hitWall, makeSiegeWalls, standingPartAt, stepWalls, wallsShare,
  type BreachOpening, type SiegeElement, type SiegeWalls, type WallEvent, type WallHit,
} from '../../siege/walls/index.ts'
import { yardOf, type CrewGround } from './crewGround.ts'
import { FireSpread, fireBuildings, type FireBuilding, type FireEvent, type HeatSource } from './fireSpread.ts'
import { RepairCrews, type CrewEvent } from './repairCrewAi.ts'
import { WallDamage, type DamageStage, type WallDamageEvent } from './wallDamageStates.ts'

export interface CityDamageOptions {
  faction: FactionId
  /** The base: its yard, houses and doors. The faction's starter base with seed 1 if left out. */
  layout?: BaseLayout
  /**
   * The siege's own walls. They are then the siege's to step (`stepWalls`), and what happens to them is seen here
   * whoever does it. Without them this makes and steps its own.
   */
  walls?: SiegeWalls
  /** For its own walls: the Outer Walls level's numbers. */
  wallHp?: number
  breachResistance?: number
  /** What can burn; the starter base's timber if left out. In the walls' frame. */
  buildings?: readonly FireBuilding[]
  crews?: { count?: number; hands?: number; fireWatch?: number; pace?: number; homes?: readonly Point[] }
  /** Which way the wind blows, a unit vector (the game's `WIND.dirX` / `dirZ`). */
  wind?: { x: number; z: number }
  /** Asked before a gap is closed: is nobody standing in it? */
  clear?: (o: BreachOpening) => boolean
}

export type CityDamageEvent =
  | WallDamageEvent
  | FireEvent
  | CrewEvent
  /** Between waves: all is done that can be done, and the crews are in. Once a break. */
  | { type: 'ready'; wave: number }

export interface CityReport {
  wave: number
  between: boolean
  /** Health over all walls, 0-1; the gate's stage; the ways in that stand open. */
  walls: number
  gate: DamageStage
  openings: readonly BreachOpening[]
  stages: Readonly<Record<DamageStage, number>>
  fires: number
  /** Burnt-out share of all that can burn, 0-1. */
  burnt: number
  crewsOut: number
  /** 0-1 of the mending found at the start of this break that is done (1 when there was none). */
  mended: number
  /** About how long the crews still need for the walls, walking left out (s). */
  secondsLeft: number
  ready: boolean
}

/** Longest step the crews take at once (s). */
const STEP = 0.05

export class CityDamage {
  readonly faction: FactionId
  readonly layout: BaseLayout
  readonly walls: SiegeWalls
  readonly damage: WallDamage
  readonly fire: FireSpread
  readonly crews: RepairCrews
  readonly ground: CrewGround
  wave = 0
  /** True before the first wave and between any two. */
  between = true
  private readonly ownWalls: boolean
  private readonly clear?: (o: BreachOpening) => boolean
  private first: string | null = null
  private told = true
  private due = 0
  private raw: WallEvent[] = []

  constructor(o: CityDamageOptions) {
    this.faction = o.faction
    this.layout = o.layout ?? starterBaseLayout(o.faction, 1)
    this.ownWalls = !o.walls
    this.walls = o.walls ?? makeSiegeWalls(o.faction, { hp: o.wallHp, breachResistance: o.breachResistance })
    this.damage = new WallDamage(this.walls)
    // the base siege fights with the whole base turned half round
    const turned = (this.walls.parts.find((p) => p.kind === 'gate')?.outZ ?? 1) < 0
    const yard = yardOf(this.layout, turned)
    this.ground = yard.ground
    const own = (): FireBuilding[] => fireBuildings(this.layout).map((b) => (turned ? { ...b, x: -b.x, z: -b.z } : b))
    this.fire = new FireSpread(o.buildings ?? own(), { wind: o.wind })
    this.crews = new RepairCrews({ homes: o.crews?.homes ?? yard.homes, crews: o.crews?.count, hands: o.crews?.hands, fireWatch: o.crews?.fireWatch, pace: o.crews?.pace })
    this.clear = o.clear
  }

  /** The attackers come: crews drop their tools and run in. */
  beginWave(wave = this.wave + 1): void {
    this.wave = wave
    this.between = false
  }

  /** The wave is beaten: crews come out. */
  endWave(): void {
    if (this.between) return
    this.between = true
    this.told = false
    this.due = this.workLeft()
  }

  /** One blow on one part. The walls' events come back for whoever draws from them; `update` tells of the stages. */
  hitWall(id: string, damage: number, element: SiegeElement = null): WallHit {
    return hitWall(this.walls, id, damage, element)
  }

  /**
   * A shot lands at a place: on the wall if one stands within `reach`, and on every building there. Flame sets
   * buildings alight, Tide puts fires out.
   */
  strike(x: number, z: number, damage: number, element: SiegeElement = null, reach = 2.5): { part: string | null; events: WallEvent[] } {
    if (element === 'flame') this.fire.igniteAt(x, z, reach, 0.9)
    else if (element === 'tide') this.fire.douseAt(x, z, reach, 2)
    const p = standingPartAt(this.walls, x, z, reach)
    return { part: p?.id ?? null, events: p ? this.hitWall(p.id, damage, element).events : [] }
  }

  /** What the crews should see to first: a wall part's or a building's id; null leaves it to them. */
  prioritise(id: string | null): void {
    this.first = id
  }

  /** Goes on by `dt` seconds, and tells everything that has happened since the last call. */
  update(dt: number): CityDamageEvent[] {
    const t = Number.isFinite(dt) ? Math.max(0, dt) : 0
    const out: CityDamageEvent[] = []
    if (this.ownWalls) this.raw.push(...stepWalls(this.walls, t))
    // (blows first: what fell since the last call has fallen before anybody mends it)
    out.push(...this.damage.update(t))
    out.push(...this.fire.update(t, this.hotWalls()))
    const n = Math.max(1, Math.ceil(t / STEP))
    const world = { ground: this.ground, damage: this.damage, fire: this.fire, between: this.between, first: this.first, clear: this.clear, wallEvents: this.raw }
    for (let i = 0; i < n; i++) out.push(...this.crews.update(t / n, world))
    out.push(...this.damage.update(0), ...this.fire.update(0))
    // (not before the crews have had a moment to look round)
    if (t > 0 && this.between && !this.told && this.quiet()) {
      this.told = true
      out.push({ type: 'ready', wave: this.wave })
    }
    return out
  }

  /** The siege walls' own events from fires burning on and from mending, since the last call (for `BreachVisuals`). */
  takeWallEvents(): WallEvent[] {
    const out = this.raw
    this.raw = []
    return out
  }

  report(): CityReport {
    const stages: Record<DamageStage, number> = { sound: 0, scarred: 0, cracked: 0, crumbling: 0, breached: 0 }
    for (const r of this.damage.records) stages[r.stage]++
    const left = this.workLeft()
    const states = this.fire.states
    const pace = this.crews.workers.length * this.crews.mends
    return {
      wave: this.wave,
      between: this.between,
      walls: wallsShare(this.walls),
      gate: this.damage.records.find((r) => r.part.kind === 'gate')?.stage ?? 'breached',
      openings: this.walls.openings,
      stages,
      fires: states.filter((s) => s.fire > 0).length,
      burnt: states.length ? states.reduce((n, s) => n + 1 - s.left, 0) / states.length : 0,
      crewsOut: this.crews.crews.filter((c) => c.state !== 'indoors').length,
      mended: this.due > 0 ? Math.min(1, Math.max(0, 1 - left / this.due)) : 1,
      secondsLeft: pace > 0 ? left / pace : left > 0 ? Infinity : 0,
      ready: this.between && this.told && this.quiet(),
    }
  }

  /** The siege is over: walls whole, fires out, houses as they were. Returns the walls' events. */
  restore(): WallEvent[] {
    this.fire.restore()
    const events = this.damage.restoreAll()
    this.due = 0
    return events
  }

  private quiet(): boolean {
    return this.crews.idle && !this.fire.states.some((s) => s.fire > 0)
  }

  /** Mending left over all parts, in full parts. */
  private workLeft(): number {
    return this.damage.records.reduce((n, r) => n + this.damage.workLeft(r.part.id) / r.part.maxHp, 0)
  }

  /** Burning gate and walls warm the houses behind them. */
  private hotWalls(): (HeatSource & { id: string })[] {
    return this.walls.parts.flatMap(({ id, kind, box: b, burnLeft }) =>
      burnLeft > 0 ? [{ id, x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2, halfX: (b.maxX - b.minX) / 2, halfZ: (b.maxZ - b.minZ) / 2, heat: kind === 'gate' ? 0.8 : 0.4 }] : [],
    )
  }
}
