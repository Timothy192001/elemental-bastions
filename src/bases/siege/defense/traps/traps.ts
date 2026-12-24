// The defenders' elemental traps in a base siege. Pure rules: no DOM, no Three, no random numbers.
//
// A trap is laid (placement.ts), arms, waits for an enemy to step on it, and after a short fuse goes off, once.
// `stepTraps` returns what happened; the siege takes the damage off its own soldiers with each 'hit'.
// Metres and seconds, x and z on the ground.
import type { Cue } from '../../../../game/element-sfx.ts'
import type { FactionId } from '../../../core/index.ts'

export type TrapKind = 'lava-pit' | 'stone-spikes' | 'frost-snare' | 'wind-mine'
export const TRAP_KINDS: readonly TrapKind[] = ['lava-pit', 'stone-spikes', 'frost-snare', 'wind-mine']

export interface TrapSpec {
  name: string
  faction: FactionId
  /** Seconds from being laid until it can go off. */
  arm: number
  /** An enemy whose body comes this near its middle sets it off. */
  trigger: number
  /** Seconds from being stepped on to going off: the time to get out. */
  fuse: number
  /** Everybody this near is hit. */
  radius: number
  /** Damage to each body, every time it is hit. */
  damage: number
  /** `share` is how much of their speed they lose. */
  slow: { share: number; time: number } | null
  /** Knock-up: speed upward, m/s. */
  launch: number
  /** Shove away from the middle, m/s. 22 and up floors a soldier (`REACT.down.knock`). */
  knock: number
  /** A trap that goes on hitting whoever is in it. */
  lasts: { time: number; every: number } | null
  /** The game's own sounds, for `audio.element`. */
  sounds: { trigger: Cue; burst: Cue }
}

/** Set against a soldier's 100 health and 5.2 m/s. */
export const TRAPS: Readonly<Record<TrapKind, Readonly<TrapSpec>>> = {
  'lava-pit': {
    name: 'Lava Pit', faction: 'flame', arm: 4, trigger: 1.6, fuse: 0.35, radius: 2.4, damage: 12,
    slow: { share: 0.4, time: 0.7 }, launch: 0, knock: 0, lasts: { time: 8, every: 0.5 },
    sounds: { trigger: 'crack', burst: 'ignite' },
  },
  'stone-spikes': {
    name: 'Stone Spikes', faction: 'stone', arm: 3, trigger: 1.4, fuse: 0.25, radius: 2.2, damage: 45,
    slow: null, launch: 6, knock: 4, lasts: null,
    sounds: { trigger: 'groan', burst: 'quake' },
  },
  'frost-snare': {
    name: 'Frost Snare', faction: 'tide', arm: 2.5, trigger: 1.5, fuse: 0.2, radius: 3.2, damage: 10,
    slow: { share: 0.7, time: 4 }, launch: 0, knock: 0, lasts: null,
    sounds: { trigger: 'pull', burst: 'crack' },
  },
  'wind-mine': {
    name: 'Wind Mine', faction: 'gale', arm: 2, trigger: 1.3, fuse: 0.15, radius: 3, damage: 15,
    slow: null, launch: 9, knock: 24, lasts: null,
    sounds: { trigger: 'rustle', burst: 'thump' },
  },
}

/** Feet higher than this over the ground pass over a trap. */
export const TRAP_REACH = 0.6

export type TrapPhase = 'arming' | 'armed' | 'triggered' | 'active' | 'spent'

export interface Trap {
  readonly id: number
  readonly kind: TrapKind
  readonly x: number
  readonly z: number
  phase: TrapPhase
  /** Seconds in this phase. */
  t: number
  /** How often it has hit so far. */
  hits: number
}

/** Anyone who can stand on a trap: a siege soldier, the hero, or a whole squad as one body. */
export interface TrapBody<Id extends string | number = string | number> {
  readonly id: Id
  x: number
  z: number
  radius: number
  hp: number
  /** Height of the feet over the ground; left out, they are on it. */
  lift?: number
}

/** One body hit by a trap. The fields fit the siege squads' `Blow`. */
export interface TrapHit<Id extends string | number = string | number> {
  type: 'hit'
  trap: Trap
  body: Id
  damage: number
  slow: TrapSpec['slow']
  launch: number
  knock: number
  /** The shove goes away from here. */
  fromX: number
  fromZ: number
  faction: FactionId
}

export type TrapEvent<Id extends string | number = string | number> =
  | { type: 'placed' | 'armed' | 'burst' | 'spent' | 'removed'; trap: Trap }
  | { type: 'triggered'; trap: Trap; body: Id }
  | TrapHit<Id>

/** One base's traps for one siege. A trap that went off stays, and keeps its place in the count. */
export interface TrapField<Id extends string | number = string | number> {
  readonly level: number
  readonly traps: Trap[]
  nextId: number
  /** Who is slowed: read it with `trapSpeed`. */
  readonly slowed: Map<Id, { share: number; left: number }>
  /** What happened since the last step returned, and the list that step returned. */
  events: TrapEvent<Id>[]
  spare: TrapEvent<Id>[]
}

export function makeTrapField<Id extends string | number = string | number>(baseLevel: number): TrapField<Id> {
  return { level: baseLevel, traps: [], nextId: 1, slowed: new Map(), events: [], spare: [] }
}

/** What is left of someone's speed, 0-1. */
export function trapSpeed<Id extends string | number>(field: TrapField<Id>, body: Id): number {
  return 1 - (field.slowed.get(body)?.share ?? 0)
}

/** Whether a body on the ground reaches within `radius` of the trap's middle. */
function touches(trap: Trap, b: TrapBody, radius: number): boolean {
  if (b.hp <= 0 || (b.lift ?? 0) > TRAP_REACH) return false
  const dx = b.x - trap.x
  const dz = b.z - trap.z
  const r = radius + b.radius
  return dx * dx + dz * dz <= r * r
}

function enter(trap: Trap, phase: TrapPhase, over: number): void {
  trap.phase = phase
  trap.t = over
}

function strike<Id extends string | number, B extends TrapBody<Id>>(
  field: TrapField<Id>, trap: Trap, bodies: readonly B[], isEnemy: (b: B) => boolean, out: TrapEvent<Id>[],
): void {
  const { radius, damage, slow, launch, knock, faction } = TRAPS[trap.kind]
  trap.hits++
  for (const b of bodies) {
    if (!touches(trap, b, radius) || !isEnemy(b)) continue
    if (slow) {
      const now = field.slowed.get(b.id)
      if (!now) field.slowed.set(b.id, { share: slow.share, left: slow.time })
      else if (slow.share >= now.share) {
        now.left = slow.share > now.share ? slow.time : Math.max(now.left, slow.time)
        now.share = slow.share
      }
    }
    // Somebody right on the middle is thrown back toward their own camp, away from the wall (+z).
    const centred = Math.abs(b.x - trap.x) + Math.abs(b.z - trap.z) < 0.05
    out.push({
      type: 'hit', trap, body: b.id, damage, slow, launch, knock, faction,
      fromX: centred ? b.x : trap.x, fromZ: centred ? b.z + 0.5 : trap.z,
    })
  }
}

function stepTrap<Id extends string | number, B extends TrapBody<Id>>(
  field: TrapField<Id>, trap: Trap, bodies: readonly B[], isEnemy: (b: B) => boolean, dt: number, out: TrapEvent<Id>[],
): void {
  const spec = TRAPS[trap.kind]
  const eps = 1e-6
  trap.t += dt
  if (trap.phase === 'arming') {
    if (trap.t < spec.arm - eps) return
    enter(trap, 'armed', trap.t - spec.arm)
    out.push({ type: 'armed', trap })
  }
  if (trap.phase === 'armed') {
    for (const b of bodies) {
      if (!touches(trap, b, spec.trigger) || !isEnemy(b)) continue
      enter(trap, 'triggered', 0)
      out.push({ type: 'triggered', trap, body: b.id })
      break
    }
    return
  }
  if (trap.phase === 'triggered') {
    if (trap.t < spec.fuse - eps) return
    out.push({ type: 'burst', trap })
    enter(trap, spec.lasts ? 'active' : 'spent', trap.t - spec.fuse)
    if (!spec.lasts) {
      strike(field, trap, bodies, isEnemy, out)
      out.push({ type: 'spent', trap })
    }
  }
  if (trap.phase === 'active' && spec.lasts) {
    const { time, every } = spec.lasts
    const due = Math.min(Math.round(time / every), Math.floor(trap.t / every + eps) + 1)
    while (trap.hits < due) strike(field, trap, bodies, isEnemy, out)
    if (trap.t >= time - eps) {
      enter(trap, 'spent', trap.t - time)
      out.push({ type: 'spent', trap })
    }
  }
}

/**
 * One tick. `isEnemy` says who the traps are meant for; nobody else sets one off or is hurt by it.
 * Returns everything since the last step, traps laid and removed included. The list is good until the next step.
 */
export function stepTraps<Id extends string | number, B extends TrapBody<Id>>(
  field: TrapField<Id>, bodies: readonly B[], isEnemy: (b: B) => boolean, dt: number,
): readonly TrapEvent<Id>[] {
  const out = field.events
  field.events = field.spare
  field.events.length = 0
  field.spare = out
  for (const [id, s] of field.slowed) if ((s.left -= dt) <= 0) field.slowed.delete(id)
  for (const trap of field.traps) stepTrap(field, trap, bodies, isEnemy, dt, out)
  return out
}
