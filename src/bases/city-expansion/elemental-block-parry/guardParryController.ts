// Who blocks what, what a timed parry sends back, and the counter it earns (pure: no DOM, no three.js, no randomness).
//
// The timing is the game's own (src/game/guard.ts): the same window, the same perfect part of it, the same shrinking for
// whoever mashes the button, so a parry learnt in a match is the same parry here. What this adds: one answer for fists and
// shots alike (a shot is sent off to the side), the attacker's stagger as a callback, and the counter-stance.
import { deflectOf, type Deflection } from './deflection.ts'
import { GUARD, dropGuard, makeGuard, resolveGuard, stepGuard, wasPerfect, type GuardState } from '../../../game/guard.ts'
import { REWARD, parryExtra } from '../../../game/rewards.ts'
import { toElement, type FactionId } from '../../core/index.ts'

export type { Deflection } from './deflection.ts'

export const COUNTER = {
  /** seconds the counter-stance waits for a strike after a perfect parry, and what that strike is worth */
  time: REWARD.perfect.riposteTime,
  damage: REWARD.perfect.riposteDmg,
  balance: REWARD.perfect.riposteBal,
  /** two perfect parries closer together than this (s) share one burst */
  burstGap: 0.12,
  /** how far a parried attacker is pushed back (m/s, for the host's knock-back) */
  push: { parried: 2.5, perfect: 5 },
} as const

export type AttackerId = string | number

/** An attack about to land on the defender. */
export interface IncomingAttack {
  kind: 'melee' | 'projectile'
  /** who struck or shot it (nobody: a trap, a tower) */
  attacker?: AttackerId
  /** where it comes from in the world: the attacker for a fist, the shot itself for a shot */
  fromX: number
  fromZ: number
  /** a shot's velocity (m/s) */
  vx?: number
  vy?: number
  vz?: number
  damage: number
  knock?: number
  /** cannot be guarded against at all */
  unblockable?: boolean
}

export type DefenceKind = 'hit' | 'blocked' | 'parried' | 'perfect'

export interface DefenceResult {
  kind: DefenceKind
  /** what gets through */
  damage: number
  knock: number
  /** the way a guarded shot flies on (null: a fist, or it struck) */
  deflect: Deflection | null
  /** unit vector from the defender to where it came from */
  dirX: number
  dirZ: number
}

export interface Stagger {
  /** how long the attacker is stopped (s) */
  seconds: number
  /** the way they reel, and how fast (m/s) */
  dirX: number
  dirZ: number
  push: number
  element: FactionId
  perfect: boolean
}

/** A counter burst goes off: around (x, y, z), toward `yaw`. */
export interface CounterBurst {
  element: FactionId
  x: number
  y: number
  z: number
  yaw: number
}

export interface GuardCallbacks {
  /** an attacker whose fist met a parry; a shooter stands too far off to be reeled */
  onStagger?: (attacker: AttackerId, stagger: Stagger) => void
  /** the element answers a perfect parry */
  onCounter?: (burst: CounterBurst) => void
  /** every attack, with how it ended (sounds, hit-stop, sparks) */
  onDefence?: (result: DefenceResult, attack: IncomingAttack) => void
}

/** The defender this tick. */
export interface DefenderInput {
  /** Block is held down */
  held: boolean
  x: number
  /** the feet */
  y: number
  z: number
  /** 0 faces +Z */
  yaw: number
  /** false while staggered, rolling or striking: no guard, and no counter-stance either (default true) */
  able?: boolean
}

export class GuardParryController {
  element: FactionId
  readonly guard: GuardState = makeGuard()
  /** seconds of the counter-stance left (0: none) */
  counterLeft = 0
  /** -1 / 1: the side the last parry swept to (1 = to the defender's left) */
  sweep = 1
  private readonly on: GuardCallbacks
  private x = 0
  private y = 0
  private z = 0
  private yaw = 0
  private sinceBurst = 99

  constructor(element: FactionId, callbacks: GuardCallbacks = {}) {
    this.element = element
    this.on = callbacks
  }

  get guarding(): boolean {
    return this.guard.holding
  }
  get countering(): boolean {
    return this.counterLeft > 0
  }
  /** What an attack landing right now would be met with. */
  get window(): 'perfect' | 'parry' | 'block' | 'none' {
    const g = this.guard
    return !g.holding ? 'none' : g.parryT <= 0 ? 'block' : g.sincePress < g.perfectLen ? 'perfect' : 'parry'
  }

  /** Once a tick, before the tick's attacks land. */
  step(dt: number, me: DefenderInput): void {
    this.x = me.x
    this.y = me.y
    this.z = me.z
    this.yaw = me.yaw
    this.sinceBurst += dt
    this.counterLeft = Math.max(0, this.counterLeft - dt)
    stepGuard(this.guard, me.held, dt, parryExtra(toElement(this.element)))
    if (me.able === false) this.drop()
  }

  /** An attack lands. Tells the callbacks, and says what gets through. */
  receive(a: IncomingAttack): DefenceResult {
    const vx = a.vx ?? 0
    const vz = a.vz ?? 0
    let dx = a.fromX - this.x
    let dz = a.fromZ - this.z
    let len = Math.hypot(dx, dz)
    if (len < 1e-4 && a.kind === 'projectile') {
      // it struck dead centre: it came from where it flew from
      dx = -vx
      dz = -vz
      len = Math.hypot(dx, dz)
    }
    if (len > 1e-6) {
      dx /= len
      dz /= len
    } else dx = dz = 0
    const g = this.guard
    const met = a.unblockable ? 'hit' : resolveGuard(g, Math.sin(this.yaw), Math.cos(this.yaw), dx, dz)
    const kind: DefenceKind = met === 'parried' && wasPerfect(g) ? 'perfect' : met
    const parried = kind === 'parried' || kind === 'perfect'
    const r: DefenceResult = {
      kind,
      damage: kind === 'hit' ? a.damage : kind === 'blocked' ? a.damage * GUARD.blockDamage : 0,
      knock: kind === 'hit' ? (a.knock ?? 0) : kind === 'blocked' ? (a.knock ?? 0) * GUARD.blockKnock : 0,
      deflect: null,
      dirX: dx,
      dirZ: dz,
    }
    if (kind === 'hit') this.counterLeft = 0
    else if (a.kind === 'projectile') {
      r.deflect = deflectOf(vx, vz, dx, dz, this.sweep, parried)
    }
    if (parried) {
      // the hand sweeps the way the shot goes; against fists, one side and then the other
      this.sweep = r.deflect ? this.sideOf(r.deflect.vx, r.deflect.vz) : -this.sweep
      this.parry(a, r, kind === 'perfect')
    }
    this.on.onDefence?.(r, a)
    return r
  }

  /** The strike out of the counter-stance: what it is worth, once; null when there is none to be had. */
  takeCounter(): { damage: number; balance: number; element: FactionId } | null {
    if (!this.countering) return null
    this.counterLeft = 0
    return { damage: COUNTER.damage, balance: COUNTER.balance, element: this.element }
  }

  /** Guard and counter-stance down at once (staggered, thrown, striking). Block has to be pressed again for a parry. */
  drop(): void {
    dropGuard(this.guard)
    this.counterLeft = 0
  }

  private parry(a: IncomingAttack, r: DefenceResult, perfect: boolean): void {
    if (perfect) {
      this.counterLeft = COUNTER.time
      if (this.sinceBurst >= COUNTER.burstGap) {
        this.sinceBurst = 0
        this.on.onCounter?.({ element: this.element, x: this.x, y: this.y, z: this.z, yaw: Math.atan2(r.dirX, r.dirZ) })
      }
    }
    if (a.kind !== 'melee' || a.attacker === undefined) return
    this.on.onStagger?.(a.attacker, {
      seconds: perfect ? GUARD.perfectStagger : GUARD.parryStagger,
      dirX: r.dirX,
      dirZ: r.dirZ,
      push: perfect ? COUNTER.push.perfect : COUNTER.push.parried,
      element: this.element,
      perfect,
    })
  }

  private sideOf(vx: number, vz: number): number {
    // left of the way the defender faces is (cos yaw, -sin yaw)
    return vx * Math.cos(this.yaw) - vz * Math.sin(this.yaw) >= 0 ? 1 : -1
  }
}
