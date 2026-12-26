// Which two elements answer each other on the ground, when, where and for how long (pure: no page, no three.js). Whoever
// watches a fight notes where elements lie (`note`); two of a pair that overlap make a zone. Marks and zones are pools made
// at the start: nothing is allocated in a fight. Tests: elemental-terrain-reactions.test.ts.
import type { FactionId } from '../../bases/core/index.ts'

export type ReactionId = 'steam' | 'squall' | 'wildfire' | 'mud'
/** The number the shaders know each by. */
export const KIND: Readonly<Record<ReactionId, number>> = { steam: 0, squall: 1, wildfire: 2, mud: 3 }

const PAIRS: Readonly<Record<FactionId, Partial<Record<FactionId, ReactionId>>>> = {
  tide: { flame: 'steam', stone: 'mud' },
  flame: { tide: 'steam', gale: 'wildfire' },
  stone: { gale: 'squall', tide: 'mud' },
  gale: { stone: 'squall', flame: 'wildfire' },
}
/** What comes of two elements, or null: Stone with Flame and Tide with Gale only pass each other. */
export const reactionOf = (a: FactionId, b: FactionId): ReactionId | null => PAIRS[a][b] ?? null

export interface Look {
  /** metres across from the middle: the lightest meeting, the hardest */
  r: readonly [number, number]
  /** seconds it lasts */
  life: number
}
export const REACTIONS: Readonly<Record<ReactionId, Look>> = {
  steam: { r: [1.4, 2.4], life: 3.2 },
  squall: { r: [1.8, 3], life: 3 },
  // (its radius is how far the fan reaches)
  wildfire: { r: [4.2, 5.8], life: 0.95 },
  mud: { r: [1.7, 2.6], life: 4 },
}

export const RULES = {
  /** marks remembered, zones at once */
  marks: 64,
  zones: 6,
  /** seconds an element that has landed is still there */
  lingers: 1.3,
  /** two marks meet when they overlap by at least this (m) */
  overlap: 0.15,
  /** a mark never counts as wider than this (m) */
  widest: 2.6,
  /** weaker than this is no element on the ground (0-1) */
  least: 0.08,
  /** an element at least this strong counts for whoever stands in it (a bare fist's does not) */
  strong: 0.36,
  /** seconds until the same reaction may come again, and between any two */
  rest: 2.4,
  gap: 0.3,
} as const

/** Flame fanned by Gale: half its angle (the game's own fans of fire at this reach have about 0.75), and what a lick does. */
export const FAN = { half: 1.15, at: 0.16, most: 8, damage: 5, knock: 2.5 } as const
/** Mud: who stands lower than `high` over it goes this much slower where the fight has no slow of its own. It sets by the end. */
export const MUD = { slow: 0.42, high: 0.35, sets: 0.88, soaks: 0.12 } as const

export type Side = 0 | 1
export interface Mark { faction: FactionId; side: Side; x: number; z: number; r: number; power: number; dx: number; dz: number; until: number }
export interface Zone {
  /** its place in the pool */
  readonly slot: number
  id: ReactionId
  x: number
  z: number
  r: number
  power: number
  /** the way the fire goes (length 1) */
  dx: number
  dz: number
  /** whose fire it is */
  side: Side
  born: number
  until: number
  licked: boolean
}

const unit = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)
const mix = (a: number, b: number, k: number): number => a + (b - a) * k

export class Reactions {
  now = 0
  readonly zones: readonly Zone[]
  readonly made: Record<ReactionId, number> = { steam: 0, squall: 0, wildfire: 0, mud: 0 }
  /** the share of a zone's radius the ground there has room for (0: none at all); only mud lies on it */
  room: (x: number, z: number, r: number) => number = () => 1
  /** a zone has come */
  onZone: (z: Zone) => void = () => {}
  /** the fan has opened: once a zone */
  onFan: (z: Zone) => void = () => {}
  private readonly marks: readonly Mark[]
  private readonly rested = new Float64Array(4).fill(-Infinity)
  private last = -Infinity

  constructor() {
    this.marks = Array.from({ length: RULES.marks }, () => ({ faction: 'stone', side: 0, x: 0, z: 0, r: 0, power: 0, dx: 0, dz: 0, until: -Infinity }))
    this.zones = Array.from({ length: RULES.zones }, (_, slot) => ({ slot, id: 'steam', x: 0, z: 0, r: 0, power: 0, dx: 0, dz: 1, side: 0, born: 0, until: -Infinity, licked: true }))
  }

  /** An element lies at (x, z) for `lasts` s, going (dx, dz) (0, 0: no way of its own). The zone it makes, or null. */
  note(faction: FactionId, side: Side, x: number, z: number, r: number, power: number, dx = 0, dz = 0, lasts: number = RULES.lingers): Zone | null {
    const { now } = this
    if (!(power >= RULES.least) || !Number.isFinite(x + z + r)) return null
    const wide = Math.min(RULES.widest, r)
    // (the one that is gone the longest makes room; what only stands there for a moment goes before a blow does)
    let m = this.marks[0]
    let met: Mark | null = null
    let deep: number = RULES.overlap
    for (const o of this.marks) {
      if (o.until < m.until) m = o
      if (o.until <= now || !reactionOf(faction, o.faction)) continue
      const d = wide + o.r - Math.hypot(o.x - x, o.z - z)
      if (d <= deep) continue
      deep = d
      met = o
    }
    // (`met` may be the very mark that makes room: the zone is made first)
    const zone = met && this.meet(met, faction, side, x, z, wide, unit(power), dx, dz)
    m.faction = faction
    m.side = side
    m.x = x
    m.z = z
    m.r = wide
    m.power = unit(power)
    m.dx = dx
    m.dz = dz
    m.until = now + lasts
    return zone
  }

  /** Nothing can come yet, whatever meets. */
  get resting(): boolean {
    return this.now - this.last < RULES.gap
  }

  /** Has `side` a strong element on the ground anywhere? */
  strong(side: Side): boolean {
    for (const m of this.marks) if (m.side === side && m.until > this.now && m.power >= RULES.strong) return true
    return false
  }

  /** The strong element of `side` that a body `r` wide at (x, z) stands in. */
  over(side: Side, x: number, z: number, r: number): Readonly<Mark> | null {
    for (const m of this.marks) if (m.side === side && m.until > this.now && m.power >= RULES.strong && Math.hypot(m.x - x, m.z - z) < m.r + r) return m
    return null
  }

  private meet(o: Mark, faction: FactionId, side: Side, x: number, z: number, r: number, power: number, dx: number, dz: number): Zone | null {
    const { now } = this
    const id = reactionOf(faction, o.faction)!
    const kind = KIND[id]
    if (now - this.last < RULES.gap || now - this.rested[kind] < RULES.rest) return null
    const hard = (power + o.power) / 2
    const look = REACTIONS[id]
    let wide = mix(look.r[0], look.r[1], hard)
    // the fan starts at the fire; all else comes up between the two, nearer to the smaller
    const mine = faction === 'flame'
    const k = id === 'wildfire' ? (mine ? 0 : 1) : r / Math.max(0.01, r + o.r)
    const atX = mix(x, o.x, k)
    const atZ = mix(z, o.z, k)
    if (id === 'mud') {
      wide *= this.room(atX, atZ, wide)
      if (wide < look.r[0] * 0.6) return null
    }
    let free: Zone | null = null
    for (const q of this.zones) {
      if (q.until <= now) free ??= q
      else if (q.id === id && Math.hypot(q.x - atX, q.z - atZ) < (q.r + wide) * 0.6) return null
    }
    if (!free) return null
    this.last = this.rested[kind] = now
    free.id = id
    free.x = atX
    free.z = atZ
    free.r = wide
    free.power = hard
    free.side = mine ? side : o.side
    // the way the fire went; else the wind's own way; a fire that only lay there goes the way the wind came at it
    let wayX = mine ? dx : o.dx
    let wayZ = mine ? dz : o.dz
    if (Math.hypot(wayX, wayZ) < 0.01) {
      wayX = mine ? o.dx : dx
      wayZ = mine ? o.dz : dz
    }
    if (Math.hypot(wayX, wayZ) < 0.01) {
      wayX = mine ? x - o.x : o.x - x
      wayZ = mine ? z - o.z : o.z - z
    }
    const len = Math.hypot(wayX, wayZ)
    free.dx = len < 0.01 ? 0 : wayX / len
    free.dz = len < 0.01 ? 1 : wayZ / len
    free.born = now
    free.until = now + look.life
    free.licked = id !== 'wildfire'
    this.made[id]++
    this.onZone(free)
    return free
  }

  step(dt: number): void {
    this.now += dt
    for (const q of this.zones) {
      if (q.licked || this.now - q.born < FAN.at) continue
      q.licked = true
      if (q.until > this.now - dt) this.onFan(q)
    }
  }

  /** Is there wet mud at (x, z)? */
  mudAt(x: number, z: number): boolean {
    for (const q of this.zones) {
      if (q.id !== 'mud' || q.until <= this.now) continue
      const share = (this.now - q.born) / (q.until - q.born)
      if (share >= MUD.soaks && share < MUD.sets && Math.hypot(q.x - x, q.z - z) < q.r) return true
    }
    return false
  }

  get muddy(): boolean {
    for (const q of this.zones) if (q.id === 'mud' && q.until > this.now) return true
    return false
  }

  get live(): number {
    let n = 0
    for (const q of this.zones) if (q.until > this.now) n++
    return n
  }

  /** The field is empty again; the clock goes on, for the pictures run by it. */
  clear(): void {
    for (const m of this.marks) m.until = -Infinity
    for (const q of this.zones) {
      q.until = -Infinity
      q.licked = true
    }
    this.rested.fill(-Infinity)
    this.last = -Infinity
  }
}

/** Does the fan of `q` reach a body `r` wide at (x, z)? */
export function inFan(q: Zone, x: number, z: number, r: number): boolean {
  const dx = x - q.x
  const dz = z - q.z
  const d = Math.hypot(dx, dz)
  if (d > q.r + r) return false
  return d < 0.8 + r || (dx * q.dx + dz * q.dz) / d >= Math.cos(FAN.half)
}

/** 0-1: how hard an element's burst was (the game's sizes run from 0.3 to about 2), and a blow that took this share of a health. */
export const burstPower = (size: number, fist: boolean): number => unit((size - 0.3) / 1.4) * (fist ? 0.6 : 1)
export const burstWidth = (size: number): number => 0.8 + Math.max(0, size) * 0.8

export type Tier = 'low' | 'medium' | 'high'
export const tierFrom = (s: string | undefined): Tier => (s === 'low' || s === 'high' ? s : 'medium')
/** Particles over one zone. */
export const PUFFS: Readonly<Record<Tier, number>> = { low: 10, medium: 18, high: 28 }
