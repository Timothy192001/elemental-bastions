// The Flame breach: a Flame squad channels fire onto a gate or wall until it catches, then burns through it over time.
// Timber catches sooner and burns faster than stone, stays alight when the squad leaves, and lights timber beside it.
// Pure: no DOM, no Three, no chance. Time runs in whole ticks, so any frame rate burns the same.
//
// The parts belong to the siege's walls (their `WallPart` fits `FlamePart` as it is). This only reads them: damage goes
// out through `hurt`, so the walls keep the say over health, element multipliers and what opens.
import { clamp } from '../../../core/index.ts'

export type Material = 'wood' | 'stone'

/** A box on the ground. */
export interface FlameBox {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

/** What this needs to know of a gate or a stretch of wall. */
export interface FlamePart {
  readonly id: string
  readonly kind: 'wall' | 'gate'
  readonly box: Readonly<FlameBox>
  readonly maxHp: number
  readonly hp: number
  /** Seconds of frost left: a frozen part must thaw before it can catch. */
  readonly frozenLeft?: number
  /** Left out: gates are timber, walls are stone. */
  readonly material?: Material
}

/** A Flame squad that may be channelling. */
export interface FlameSquad {
  x: number
  z: number
  soldiers: number
  /** Multiplier on its soldiers' fire; 1 when left out. */
  power?: number
  /** The part it channels at, or null while it does something else. */
  target: string | null
}

/** Every tuning number. Times in seconds, distances in metres. */
export const FLAME_BREACH = {
  tick: 0.25,
  /** How close to a part a squad must stand to channel at it. */
  reach: 8,
  /** Times below are for a squad this big; several squads add up, to `mostCrew` soldiers' worth. */
  squad: 6,
  mostCrew: 12,
  /** From cold to alight. */
  ignite: { wood: 2.5, stone: 5 },
  /** Damage a second from each channelling soldier, before the walls' own multipliers (a plain soldier deals 6). */
  dps: { wood: 12, stone: 6 },
  /** A fire nobody feeds burns on this long, as hard as `embers` soldiers would make it. */
  linger: { wood: 12, stone: 3 },
  embers: 2,
  /** Heat lost a second (1 = alight) by a part that is neither channelled at nor burning. */
  cool: 0.15,
  /** Timber alight for `after` starts warming timber no further than `gap` away, which catches in `time`. */
  spread: { after: 3, time: 5, gap: 0.75 },
  /** Thawing a frozen part, and the blow (a share of its full health) that breaks the ice. */
  thaw: { time: 2, blow: 0.01 },
} as const

export type FlameEvent =
  /** `spread`: the fire came from the timber beside it. */
  | { type: 'ignite'; id: string; spread: boolean }
  /** The fire died before the part fell. */
  | { type: 'out'; id: string }
  /** It fell while alight. */
  | { type: 'burnt-through'; id: string }

export interface PartFire {
  readonly part: FlamePart
  readonly material: Material
  /** Timber close enough to catch from this one. */
  readonly beside: PartFire[]
  /** 0 cold .. 1 alight. */
  heat: number
  burning: boolean
  /** Seconds alight so far, and seconds left without anybody feeding it. */
  age: number
  left: number
  /** Share of the ice melted. */
  thaw: number
  /** Burnt out once: only a squad can light it again, so two parts never keep each other burning. */
  charred: boolean
  /** This tick's soldiers' worth of fire on it, and warmth from burning timber beside it. */
  crew: number
  warmth: number
}

export interface FlameBreach {
  readonly fires: readonly PartFire[]
  /** What the last `stepFlameBreach` did; filled anew by each. */
  readonly events: FlameEvent[]
  /** Time not yet made into a tick. */
  carry: number
}

const materialOf = (p: FlamePart): Material => p.material ?? (p.kind === 'gate' ? 'wood' : 'stone')

/** Metres between two boxes, 0 where they touch. */
function gapBetween(a: Readonly<FlameBox>, b: Readonly<FlameBox>): number {
  return Math.hypot(Math.max(0, a.minX - b.maxX, b.minX - a.maxX), Math.max(0, a.minZ - b.maxZ, b.minZ - a.maxZ))
}

function distanceTo(b: Readonly<FlameBox>, x: number, z: number): number {
  return Math.hypot(x - clamp(x, b.minX, b.maxX), z - clamp(z, b.minZ, b.maxZ))
}

/** One for a siege, over the walls' live parts. */
export function makeFlameBreach(parts: readonly FlamePart[]): FlameBreach {
  const fires = parts.map(
    (part): PartFire => ({
      part, material: materialOf(part), beside: [],
      heat: 0, burning: false, age: 0, left: 0, thaw: 0, charred: false, crew: 0, warmth: 0,
    }),
  )
  for (const a of fires)
    for (const b of fires)
      if (a !== b && a.material === 'wood' && b.material === 'wood' && gapBetween(a.part.box, b.part.box) <= FLAME_BREACH.spread.gap)
        a.beside.push(b)
  return { fires, events: [], carry: 0 }
}

export function fireOn(breach: FlameBreach, id: string): PartFire | undefined {
  for (const f of breach.fires) if (f.part.id === id) return f
  return undefined
}

/** Whether a squad here can channel at this part. */
export const inFlameReach = (part: FlamePart, x: number, z: number): boolean =>
  part.hp > 0 && distanceTo(part.box, x, z) <= FLAME_BREACH.reach

/** What a Flame squad should burn: the nearest timber still standing within `seek` metres, else the nearest part there. */
export function pickFlameTarget(breach: FlameBreach, x: number, z: number, seek: number): string | null {
  let best: PartFire | null = null
  let near = Infinity
  for (const f of breach.fires) {
    const d = distanceTo(f.part.box, x, z)
    if (f.part.hp <= 0 || d > seek) continue
    const better = best === null || (f.material === best.material ? d < near : f.material === 'wood')
    if (better) {
      best = f
      near = d
    }
  }
  return best ? best.part.id : null
}

function quench(f: PartFire): void {
  f.burning = false
  f.heat = f.age = f.left = 0
}

/** Water on a part: its fire goes out and it is cold again. True if it was burning. */
export function douseFlame(breach: FlameBreach, id: string): boolean {
  const f = fireOn(breach, id)
  if (!f) return false
  const was = f.burning
  quench(f)
  return was
}

/** The soldiers' worth of fire each part gets from the squads that stand in reach of it. */
function countCrews(breach: FlameBreach, squads: readonly FlameSquad[]): void {
  for (const f of breach.fires) f.crew = 0
  for (const s of squads) {
    if (s.target === null) continue
    const f = fireOn(breach, s.target)
    const worth = s.soldiers * (s.power ?? 1)
    if (f && worth > 0 && inFlameReach(f.part, s.x, s.z)) f.crew = Math.min(FLAME_BREACH.mostCrew, f.crew + worth)
  }
}

function warmNeighbours(breach: FlameBreach): void {
  const { tick, spread } = FLAME_BREACH
  for (const f of breach.fires) f.warmth = 0
  for (const f of breach.fires)
    if (f.burning && f.age >= spread.after)
      for (const n of f.beside) if (!n.burning && !n.charred) n.warmth += tick / spread.time
}

function burnTick(f: PartFire, events: FlameEvent[], hurt: (id: string, damage: number) => void): void {
  const { tick, squad, ignite, dps, linger, embers, cool, thaw } = FLAME_BREACH
  const { part, material } = f
  if (part.hp > 0 && (part.frozenLeft ?? 0) > 0) {
    if (f.burning) events.push({ type: 'out', id: part.id })
    quench(f)
    f.thaw += ((f.crew / squad) * tick) / thaw.time
    if (f.thaw >= 1) {
      f.thaw = 0
      hurt(part.id, part.maxHp * thaw.blow)
    }
    return
  }
  f.thaw = 0
  if (part.hp > 0 && !f.burning) {
    const gain = ((f.crew / squad) * tick) / ignite[material] + f.warmth
    f.heat = clamp(f.heat + (gain > 0 ? gain : -cool * tick), 0, 1)
    // A hair under 1 counts: many small steps do not add up to it exactly.
    if (f.heat < 1 - 1e-9) return
    f.heat = 1
    f.burning = true
    f.left = linger[material]
    events.push({ type: 'ignite', id: part.id, spread: f.crew === 0 })
    return
  }
  if (!f.burning) return
  if (part.hp > 0) {
    f.age += tick
    f.left = f.crew > 0 ? linger[material] : f.left - tick
    hurt(part.id, Math.max(f.crew, embers) * dps[material] * tick)
  }
  if (part.hp <= 0) {
    events.push({ type: 'burnt-through', id: part.id })
    quench(f)
  } else if (f.left <= 0) {
    events.push({ type: 'out', id: part.id })
    quench(f)
    f.charred = true
  }
}

/**
 * `dt` seconds of channelling and burning. `hurt` must take the damage off the part at once; pass it the walls' Flame blow.
 * Returns `breach.events`, which the next call empties.
 */
export function stepFlameBreach(
  breach: FlameBreach,
  dt: number,
  squads: readonly FlameSquad[],
  hurt: (id: string, damage: number) => void,
): readonly FlameEvent[] {
  breach.events.length = 0
  if (!Number.isFinite(dt) || dt <= 0) return breach.events
  breach.carry += dt
  // The hair's breadth again: 15 frames of 1/60 s are a quarter of a second.
  while (breach.carry >= FLAME_BREACH.tick - 1e-9) {
    breach.carry = Math.max(0, breach.carry - FLAME_BREACH.tick)
    countCrews(breach, squads)
    warmNeighbours(breach)
    for (const f of breach.fires) burnTick(f, breach.events, hurt)
  }
  return breach.events
}

/** How a part looks, each 0-1: `glow` it reddens before it catches and melts as it gives way, `flame` how high the fire stands. */
export interface FlameLook {
  glow: number
  flame: number
}

/** Fills `out`, so asking every frame makes nothing new. */
export function flameLook(f: PartFire, out: FlameLook): FlameLook {
  const lost = f.part.maxHp > 0 ? clamp(1 - f.part.hp / f.part.maxHp, 0, 1) : 1
  const { squad, embers } = FLAME_BREACH
  out.glow = f.burning ? 0.5 + 0.5 * lost : 0.5 * f.heat
  out.flame = f.burning ? clamp(Math.max(f.crew, embers) / squad, 0, 1) : 0
  return out
}
