// Fires in the city's buildings: they catch, grow, throw heat at what stands close, and go out by water, rain or for want
// of anything left to burn. Pure, and without chance: the same blows always give the same fire.
import { clamp } from '../../core/index.ts'
import type { BaseLayout } from '../../layout/index.ts'

/** A building as fire sees it: a box on the ground, and how gladly it burns. */
export interface FireBuilding {
  id: string
  x: number
  z: number
  /** Half its size along x and z, and its height (m). */
  halfX: number
  halfZ: number
  height: number
  /** 0 = bare stone, never burns; 1 = timber and thatch. */
  burns: number
}

export type FirePhase = 'safe' | 'smouldering' | 'burning' | 'blazing' | 'burnt'

/** Something hot that is not one of the buildings: a burning gate. Boxes like theirs. */
export type HeatSource = Pick<FireBuilding, 'x' | 'z' | 'halfX' | 'halfZ'> & { heat: number }

export const FIRE = {
  /** The rules' own step (s): the same at any frame rate. */
  tick: 0.1,
  /** Heat at which a building catches, and how fast a cooling one loses it. */
  smoulders: 0.35,
  cools: 0.035,
  /** A fresh fire's strength, how fast it grows, and the strength of a blaze. */
  start: 0.15,
  grows: 0.07,
  blaze: 0.7,
  /** Seconds a full blaze has to eat; a small fire takes longer. */
  fuel: 80,
  /** Heat a second from a full blaze wall to wall; nothing past `reach` metres. */
  throws: 0.17,
  reach: 7,
  /** How much further the wind carries it downwind, and how much less up. */
  wind: 0.7,
  /** One unit of water takes this off a fire and soaks this much; how fast that dries. */
  douse: 0.14,
  soak: 0.12,
  dries: 0.012,
  /** What steady rain takes off a fire a second. */
  rain: 0.06,
} as const

export interface FireState {
  readonly building: FireBuilding
  /** 0-1 towards catching. */
  heat: number
  /** 0 = no flames, 1 = a full blaze. */
  fire: number
  /** What is left of it, 1-0. The visuals' char is one less this. */
  left: number
  /** 0-1: soaked timber catches slowly and burns down fast. */
  wet: number
  phase: FirePhase
}

export type FireEvent =
  | { type: 'fire'; what: 'caught'; id: string; /** the building or gate it came from; null for a blow */ from: string | null }
  | { type: 'fire'; what: 'blazing' | 'out' | 'burnt'; id: string }

const gap = (a: Omit<HeatSource, 'heat'>, b: Omit<HeatSource, 'heat'>): number =>
  Math.hypot(Math.max(0, Math.abs(a.x - b.x) - a.halfX - b.halfX), Math.max(0, Math.abs(a.z - b.z) - a.halfZ - b.halfZ))

export interface FireOptions {
  /** Which way the wind blows, a unit vector; none by default. */
  wind?: { x: number; z: number }
}

export class FireSpread {
  readonly states: readonly FireState[]
  /** 0-1, may change at any time. */
  rain = 0
  wind: { x: number; z: number }
  private readonly byId: ReadonlyMap<string, FireState>
  private readonly gains: Float64Array
  private readonly from: (string | null)[]
  /** Heat a second from building i onto j before wind, strength and wet. */
  private readonly near: { to: number; heat: number; x: number; z: number }[][]
  private clock = 0
  private queue: FireEvent[] = []

  constructor(buildings: readonly FireBuilding[], options: FireOptions = {}) {
    if (new Set(buildings.map((b) => b.id)).size !== buildings.length) throw new Error('fire: two buildings share an id')
    this.wind = options.wind ?? { x: 0, z: 0 }
    this.states = buildings.map((building) => ({ building, heat: 0, fire: 0, left: 1, wet: 0, phase: 'safe' }))
    this.byId = new Map(this.states.map((s) => [s.building.id, s]))
    this.gains = new Float64Array(buildings.length)
    this.from = buildings.map(() => null)
    this.near = buildings.map((a) =>
      buildings.flatMap((b, to) => {
        const d = gap(a, b)
        if (a === b || b.burns <= 0 || d >= FIRE.reach) return []
        const far = Math.hypot(b.x - a.x, b.z - a.z) || 1
        return [{ to, heat: FIRE.throws * (1 - d / FIRE.reach), x: (b.x - a.x) / far, z: (b.z - a.z) / far }]
      }),
    )
  }

  state(id: string): FireState | undefined {
    return this.byId.get(id)
  }

  /** Everything alight now, the strongest first. */
  burning(): FireState[] {
    return this.states.filter((s) => s.fire > 0).sort((a, b) => b.fire - a.fire)
  }

  /** Heat from a blow or a spark; enough of it and the building catches. */
  ignite(id: string, heat = 1): void {
    const s = this.byId.get(id)
    if (s) this.warm(s, Math.max(0, heat), null)
  }

  /** `water` buckets on a building. */
  douse(id: string, water = 1): void {
    const s = this.byId.get(id)
    if (!s || !(water > 0)) return
    s.wet = Math.min(1, s.wet + water * FIRE.soak)
    s.heat = Math.max(0, s.heat - water * FIRE.douse)
    if (s.fire > 0) this.lower(s, water * FIRE.douse)
    this.settle(s)
  }

  /** The same over a place: a player's water, a burst cistern. Less towards the rim. */
  douseAt(x: number, z: number, radius: number, water = 1): void {
    this.around(x, z, radius, (s, k) => this.douse(s.building.id, water * k))
  }

  igniteAt(x: number, z: number, radius: number, heat = 1): void {
    this.around(x, z, radius, (s, k) => this.ignite(s.building.id, heat * k))
  }

  /** Whole and cold again (between sieges, or when the city has rebuilt it). */
  restore(id?: string): void {
    for (const s of this.states)
      if (id === undefined || s.building.id === id) {
        s.heat = s.fire = s.wet = 0
        s.left = 1
        s.phase = 'safe'
      }
  }

  /** Burns on for `dt` seconds; returns everything that happened since the last call, blows and water too. */
  update(dt: number, sources: readonly (HeatSource & { id: string })[] = []): FireEvent[] {
    this.clock += Number.isFinite(dt) ? Math.max(0, dt) : 0
    while (this.clock >= FIRE.tick - 1e-9) {
      this.clock -= FIRE.tick
      this.tick(sources)
    }
    const out = this.queue
    this.queue = []
    return out
  }

  private tick(sources: readonly (HeatSource & { id: string })[]): void {
    const { gains, from, states, near } = this
    const best = states.map(() => 0)
    gains.fill(0)
    const give = (to: number, heat: number, id: string): void => {
      gains[to] += heat
      if (heat > best[to]) {
        best[to] = heat
        from[to] = id
      }
    }
    states.forEach((s, i) => {
      if (s.fire <= 0) return
      for (const n of near[i]) give(n.to, n.heat * s.fire * clamp(1 + FIRE.wind * (n.x * this.wind.x + n.z * this.wind.z), 0, 2), s.building.id)
    })
    for (const h of sources)
      states.forEach((s, i) => {
        const d = gap(h, s.building)
        if (d < FIRE.reach) give(i, FIRE.throws * h.heat * (1 - d / FIRE.reach), h.id)
      })
    const t = FIRE.tick
    states.forEach((s, i) => {
      if (s.left <= 0) return
      s.wet = clamp(s.wet + (this.rain * 0.05 - FIRE.dries * (1 + 2 * s.fire)) * t, 0, 1)
      if (s.fire > 0) {
        s.left = Math.max(0, s.left - (s.fire * t) / FIRE.fuel)
        s.fire = Math.min(1, s.fire + FIRE.grows * s.building.burns * (1 - s.wet) * t)
        this.lower(s, FIRE.rain * this.rain * t)
      } else {
        const g = gains[i] * (1 - 0.6 * this.rain)
        // (what is only cooling is not being warmed)
        s.heat = Math.max(0, s.heat - FIRE.cools * t)
        if (g > 0) this.warm(s, g * t, from[i])
      }
      this.settle(s)
    })
  }

  private warm(s: FireState, heat: number, from: string | null): void {
    if (s.fire > 0 || s.left <= 0) return
    s.heat = Math.min(1, s.heat + heat * s.building.burns * (1 - s.wet))
    if (s.heat >= 1 - 1e-9) {
      s.fire = FIRE.start
      this.queue.push({ type: 'fire', what: 'caught', id: s.building.id, from })
    }
    this.settle(s)
  }

  private lower(s: FireState, by: number): void {
    s.fire = Math.max(0, s.fire - by)
    if (s.fire > 0) return
    // (it smokes on for a while, and could catch again)
    s.heat = Math.min(s.heat, 0.5)
    this.queue.push({ type: 'fire', what: 'out', id: s.building.id })
  }

  private settle(s: FireState): void {
    const was = s.phase
    if (s.left <= 0) {
      s.fire = s.heat = 0
      s.phase = 'burnt'
    } else if (s.fire > 0) s.phase = s.fire >= FIRE.blaze ? 'blazing' : 'burning'
    else s.phase = s.heat >= FIRE.smoulders ? 'smouldering' : 'safe'
    if (s.phase !== was && (s.phase === 'burnt' || s.phase === 'blazing')) this.queue.push({ type: 'fire', what: s.phase, id: s.building.id })
  }

  private around(x: number, z: number, radius: number, act: (s: FireState, k: number) => void): void {
    if (!(radius > 0)) return
    for (const s of this.states) {
      const d = gap({ x, z, halfX: 0, halfZ: 0 }, s.building)
      if (d <= radius) act(s, 1 - 0.5 * (d / radius))
    }
  }
}

/** How gladly the starter base's own things burn. The Citadel's keep and the gate towers are stone. */
const BURNS: readonly (readonly [RegExp, number])[] = [[/^stall/, 1], [/^smithy/, 0.65], [/^dummy/, 0.9]]

/** The buildings of a starter base that can burn. A dressed city hands over its own list instead. */
export function fireBuildings(layout: BaseLayout): FireBuilding[] {
  return layout.solids.flatMap((s) => {
    const burns = BURNS.find(([re]) => re.test(s.id))?.[1]
    if (burns === undefined) return []
    const xs = s.area.map((p) => p.x), zs = s.area.map((p) => p.z)
    const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs)
    return [{ id: s.id, x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, halfX: (maxX - minX) / 2, halfZ: (maxZ - minZ) / 2, height: s.height, burns }]
  })
}
