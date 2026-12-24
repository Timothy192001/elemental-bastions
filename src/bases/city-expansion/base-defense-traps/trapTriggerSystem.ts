// The traps at work during a siege's waves: armed, stepped on, on, cooling, armed again. Pure rules: no DOM, no Three,
// no random numbers. It hurts nobody itself: `update` returns what happened and the Wave Manager deals it out.
import type { FactionId } from '../../core/index.ts'
import { DEFENSE_TRAPS, DEFENSE_TRAP_KINDS, inTrapArea, type DefenseTrapKind, type DefenseTrapSpec, type PlacedTrap } from './trapCatalog.ts'

/** `setup` being built, `armed` waiting, `fuse` stepped on, `active` on, `cooldown` drawing breath. */
export type TrapPhase = 'setup' | 'armed' | 'fuse' | 'active' | 'cooldown'

export interface LiveTrap extends PlacedTrap {
  phase: TrapPhase
  /** Seconds in this phase. */
  t: number
  /** Hits dealt since it last went off. */
  beats: number
}

/** Anyone who can stand on a trap. A siege squad's `Soldier` fits as it is. */
export interface TrapBody<Id extends string | number = number> {
  readonly id: Id
  x: number
  z: number
  radius: number
  hp: number
  /** Height of the feet over the ground; left out, they are on it. */
  lift?: number
}

/** One body hit once. The fields fit the siege squads' `Blow`. */
export interface TrapHit<Id extends string | number = number> {
  type: 'hit'
  trap: LiveTrap
  body: Id
  damage: number
  launch: number
  knock: number
  /** The shove goes away from here. */
  fromX: number
  fromZ: number
  faction: FactionId
}

export type TrapEvent<Id extends string | number = number> =
  | { type: 'armed' | 'fired' | 'ended'; trap: LiveTrap }
  | { type: 'triggered'; trap: LiveTrap; body: Id }
  | TrapHit<Id>

/** Feet higher than this over the ground pass over a trap. */
export const TRAP_LIFT = 0.6
/** The longest step worked out at once: a slow frame is cut up, so nobody runs over a trap between two looks. */
const TICK = 1 / 30
const EPS = 1e-6

/** How long a phase lasts; an armed trap waits for ever. */
export function phaseTime(spec: DefenseTrapSpec, phase: TrapPhase): number {
  return phase === 'armed' ? Infinity : spec[phase]
}

/** 0 just gone off or just begun .. 1 ready: for a ring on the ground or a HUD. */
export function readiness(t: Pick<LiveTrap, 'kind' | 'phase' | 't'>): number {
  if (t.phase === 'armed') return 1
  if (t.phase === 'fuse' || t.phase === 'active') return 0
  return Math.min(1, t.t / phaseTime(DEFENSE_TRAPS[t.kind], t.phase))
}

export class TrapSystem<Id extends string | number = number, B extends TrapBody<Id> = TrapBody<Id>> {
  readonly traps: LiveTrap[] = []
  /** Between waves nothing goes off, and nobody is slowed. */
  live = false
  /** Seconds of slowing left for each body, by kind of trap. */
  private readonly slowed = new Map<Id, Record<DefenseTrapKind, number>>()
  private readonly isEnemy: (b: B) => boolean
  private events: TrapEvent<Id>[] = []

  /** `traps` stand armed. `isEnemy` says who they are meant for: nobody else sets one off or is touched by it. */
  constructor(traps: readonly PlacedTrap[], isEnemy: (b: B) => boolean) {
    this.isEnemy = isEnemy
    for (const t of traps) this.add(t, true)
  }

  /** One more trap. Built during a wave it takes its `setup` first; `ready` skips that. */
  add(trap: PlacedTrap, ready = !this.live): LiveTrap {
    const t: LiveTrap = { ...trap, phase: ready ? 'armed' : 'setup', t: 0, beats: 0 }
    this.traps.push(t)
    return t
  }

  remove(id: number): boolean {
    const i = this.traps.findIndex((t) => t.id === id)
    if (i >= 0) this.traps.splice(i, 1)
    return i >= 0
  }

  /** The wave is on. Every trap is ready for it, unless `rearm` is false. */
  beginWave(rearm = true): void {
    this.live = true
    if (rearm) this.rest()
  }

  /** The wave is over: what is on goes out, and every trap is made ready again. */
  endWave(): void {
    this.live = false
    this.rest()
    this.slowed.clear()
  }

  private rest(): void {
    for (const t of this.traps) enter(t, 'armed', 0)
  }

  /** What is left of someone's speed, 0-1: multiply their walking speed by it. The strongest slow counts, not the sum. */
  speedOf(body: Id): number {
    const s = this.slowed.get(body)
    let share = 0
    if (s) for (const kind of DEFENSE_TRAP_KINDS) if (s[kind] > 0) share = Math.max(share, DEFENSE_TRAPS[kind].slow?.share ?? 0)
    return 1 - share
  }

  /** One tick, after the bodies moved. Returns what happened, in order; the list is good until the next call. */
  update(dt: number, bodies: readonly B[]): readonly TrapEvent<Id>[] {
    this.events = []
    if (!this.live || !(dt > 0)) return this.events
    const steps = Math.ceil(dt / TICK - EPS)
    for (let i = 0; i < steps; i++) this.step(dt / steps, bodies)
    return this.events
  }

  private step(dt: number, bodies: readonly B[]): void {
    for (const [id, s] of this.slowed) {
      let left = 0
      for (const kind of DEFENSE_TRAP_KINDS) left = Math.max(left, (s[kind] -= dt))
      if (left <= 0) this.slowed.delete(id)
    }
    for (const t of this.traps) this.run(t, dt, bodies)
  }

  private run(t: LiveTrap, dt: number, bodies: readonly B[]): void {
    const spec = DEFENSE_TRAPS[t.kind]
    t.t += dt
    const over = t.t - phaseTime(spec, t.phase)
    if ((t.phase === 'setup' || t.phase === 'cooldown') && over >= -EPS) {
      enter(t, 'armed', 0)
      this.events.push({ type: 'armed', trap: t })
    } else if (t.phase === 'fuse' && over >= -EPS) {
      enter(t, 'active', Math.max(0, over))
      this.events.push({ type: 'fired', trap: t })
    }
    if (t.phase === 'armed') {
      const b = bodies.find((o) => this.touches(t, spec.trigger, o))
      if (b) {
        enter(t, 'fuse', 0)
        this.events.push({ type: 'triggered', trap: t, body: b.id })
      }
    }
    if (t.phase === 'active') {
      // the first hit as it goes off, then one every `every` seconds for as long as it is on
      const due = spec.every > 0 ? Math.min(Math.round(spec.active / spec.every), Math.floor(t.t / spec.every + EPS) + 1) : 1
      while (t.beats < due) {
        t.beats++
        for (const b of bodies) if (this.touches(t, spec.reach, b)) this.events.push(this.hit(t, spec, b))
      }
      if (t.t >= spec.active - EPS) {
        enter(t, 'cooldown', Math.max(0, t.t - spec.active))
        this.events.push({ type: 'ended', trap: t })
      }
    }
    if (spec.slow && (t.phase === 'active' || (spec.slow.always && t.phase !== 'setup'))) {
      for (const b of bodies) {
        if (!this.touches(t, spec.reach, b)) continue
        let s = this.slowed.get(b.id)
        if (!s) this.slowed.set(b.id, (s = { 'spike-barricade': 0, 'frost-slick': 0, 'ember-pit': 0, 'gust-vent': 0 }))
        s[t.kind] = Math.max(s[t.kind], spec.slow.linger)
      }
    }
  }

  private touches(t: LiveTrap, area: DefenseTrapSpec['reach'], b: B): boolean {
    return b.hp > 0 && (b.lift ?? 0) <= TRAP_LIFT && inTrapArea(t, area, b.x, b.z, b.radius) && this.isEnemy(b)
  }

  private hit(t: LiveTrap, spec: DefenseTrapSpec, b: B): TrapHit<Id> {
    const { damage, launch, knock, faction } = spec
    // Somebody right on the middle has no way out of their own: they go the way it faces.
    const forward = spec.shove === 'forward' || Math.abs(b.x - t.x) + Math.abs(b.z - t.z) < 0.05
    const fromX = forward ? b.x - Math.sin(t.yaw) : t.x
    const fromZ = forward ? b.z - Math.cos(t.yaw) : t.z
    return { type: 'hit', trap: t, body: b.id, damage, launch, knock, fromX, fromZ, faction }
  }
}

function enter(t: LiveTrap, phase: TrapPhase, over: number): void {
  t.phase = phase
  t.t = over
  t.beats = 0
}
