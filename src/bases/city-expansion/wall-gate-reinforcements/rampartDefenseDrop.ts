// What the defenders tip from the deck over the War Gate, by faction. Pure rules: no DOM, no Three, no random numbers.
//
// `trigger()` tips it; it falls as long as the height takes, hits every enemy in front of the gate once, and pitch and
// frost go on hurting whoever stays. The cooldown runs from the trigger. Metres and seconds.
import type { FactionId } from '../../core/index.ts'
import { gateToWorld, worldToGate, type GateFrame } from './gateFrame.ts'

export interface DropSlow {
  /** The share of their speed they lose, and for how long. */
  share: number
  time: number
}

export interface DropSpec {
  name: string
  /** From the order to the load leaving the rim: the attackers' warning. */
  tip: number
  /** Seconds to the ground; null: it falls freely. */
  fall: number | null
  damage: number
  /** Shove away from the gate, m/s; 22 and up floors a siege soldier (`REACT.down.knock`). */
  knock: number
  /** Speed upward, m/s, for bodies that can leave the ground. */
  launch: number
  slow: DropSlow | null
  /** What stays on the ground. */
  lasts: { time: number; every: number; damage: number; slow: DropSlow | null } | null
  /** From the order until it can be given again. */
  cooldown: number
  /** How far out from the gate's face it reaches. */
  reach: number
}

/** Set against a siege soldier's 100 health and 5.2 m/s. First guesses: nobody has played them. */
export const RAMPART_DROPS: Readonly<Record<FactionId, Readonly<DropSpec>>> = {
  flame: {
    name: 'Ember Pitch', tip: 0.7, fall: null, damage: 30, knock: 0, launch: 0, slow: null,
    lasts: { time: 5, every: 0.5, damage: 6, slow: { share: 0.25, time: 0.7 } }, cooldown: 22, reach: 5,
  },
  tide: {
    name: 'Frost Cascade', tip: 0.6, fall: null, damage: 18, knock: 0, launch: 0, slow: { share: 0.65, time: 3 },
    lasts: { time: 5, every: 1, damage: 3, slow: { share: 0.65, time: 1.3 } }, cooldown: 20, reach: 5.5,
  },
  stone: {
    name: 'Boulder Drop', tip: 0.8, fall: null, damage: 65, knock: 24, launch: 0, slow: null,
    lasts: null, cooldown: 24, reach: 5,
  },
  gale: {
    name: 'Gale Blast', tip: 0.45, fall: 0.25, damage: 15, knock: 34, launch: 8, slow: null,
    lasts: null, cooldown: 16, reach: 7,
  },
}

export const DROP = {
  gravity: 9.81,
  /** The load leaves this far over the deck. */
  over: 1.2,
  /** Past the opening on either side, and back under the arch. */
  side: 0.6,
  under: 0.5,
  /** Feet higher than this are over the falling load's reach; `low` is for what lies on the ground. */
  high: 3,
  low: 0.6,
} as const

/** Anyone who can stand under it: a siege squad's soldier fits as it is. World x and z. */
export interface DropBody<Id extends string | number = string | number> {
  readonly id: Id
  x: number
  z: number
  radius: number
  hp: number
  /** Feet over the ground; left out, they are on it. */
  lift?: number
}

/** One body hurt. The fields fit the siege squads' `Blow`. */
export interface DropHit<Id extends string | number = string | number> {
  body: Id
  damage: number
  knock: number
  launch: number
  slow: DropSlow | null
  /** The shove goes away from here. */
  fromX: number
  fromZ: number
  faction: FactionId
  /** 0: the load itself; 1, 2, ...: what stays on the ground. */
  beat: number
}

export type DropPhase = 'ready' | 'tipping' | 'falling' | 'lasting' | 'cooling'

/** `tipped`: the order is given. `poured`: it leaves the rim. `landed`. `ready`: it can be tipped again. */
export interface DropEvent {
  type: 'tipped' | 'poured' | 'landed' | 'ready'
  faction: FactionId
  strength: number
  /** The middle of the ground it hits, in the world. */
  x: number
  z: number
}

export interface DropCallbacks<Id extends string | number> {
  /** Every body hurt, every time. */
  onDamage: (hit: DropHit<Id>) => void
  onEvent?: (e: DropEvent) => void
}

export class RampartDrop<Id extends string | number = string | number> {
  readonly spec: Readonly<DropSpec>
  /** Seconds the load is in the air. */
  readonly fall: number
  /** Seconds since the order; Infinity while ready. */
  since = Infinity
  private beats = 0
  readonly faction: FactionId
  private readonly frame: GateFrame
  private readonly on: DropCallbacks<Id>

  constructor(faction: FactionId, frame: GateFrame, on: DropCallbacks<Id>) {
    this.faction = faction
    this.frame = frame
    this.on = on
    this.spec = RAMPART_DROPS[faction]
    this.fall = this.spec.fall ?? Math.sqrt((2 * (frame.deck + DROP.over)) / DROP.gravity)
  }

  /** Seconds from the order to the ground. */
  get lands(): number {
    return this.spec.tip + this.fall
  }

  get phase(): DropPhase {
    const t = this.since
    if (t === Infinity) return 'ready'
    if (t < this.spec.tip) return 'tipping'
    if (t < this.lands) return 'falling'
    return t < this.lands + (this.spec.lasts?.time ?? 0) ? 'lasting' : 'cooling'
  }

  /** Seconds until it can be tipped again, and the same as 0 (just used) .. 1 (ready) for a button. */
  get left(): number {
    return Math.max(0, this.spec.cooldown - this.since)
  }

  get readiness(): number {
    return Math.min(1, this.since / this.spec.cooldown)
  }

  /** Tip it. False while it is still being filled again. */
  trigger(): boolean {
    if (this.since !== Infinity) return false
    this.since = 0
    this.beats = 0
    this.tell('tipped', 0.4)
    return true
  }

  /** Full again at once: a new siege. */
  reset(): void {
    this.since = Infinity
    this.beats = 0
  }

  /** Whether a body stands in the ground it covers. */
  covers(b: { x: number; z: number; radius: number }): boolean {
    const f = this.frame
    const p = worldToGate(f, b.x, b.z)
    return Math.abs(p.x) <= f.half + DROP.side + b.radius && p.z >= f.front - DROP.under - b.radius && p.z <= f.front + this.spec.reach + b.radius
  }

  /** One tick, after the bodies moved. Only those `isEnemy` says yes to are hurt. */
  update<B extends DropBody<Id>>(dt: number, bodies: readonly B[], isEnemy: (b: B) => boolean): void {
    if (this.since === Infinity || !(dt > 0)) return
    const { tip, lasts, cooldown } = this.spec
    const was = this.since
    const now = (this.since += dt)
    if (was < tip && now >= tip) this.tell('poured', 0.6)
    if (now >= this.lands && this.beats === 0) {
      this.tell('landed', 1)
      this.strike(bodies, isEnemy)
    }
    if (lasts && this.beats > 0) {
      const due = 1 + Math.min(Math.round(lasts.time / lasts.every), Math.floor((now - this.lands) / lasts.every + 1e-6))
      while (this.beats < due) this.strike(bodies, isEnemy)
    }
    if (now >= cooldown) {
      this.reset()
      this.tell('ready', 0.2)
    }
  }

  private strike<B extends DropBody<Id>>(bodies: readonly B[], isEnemy: (b: B) => boolean): void {
    const beat = this.beats++
    const s = this.spec
    const by = beat === 0 ? s : { ...s.lasts!, knock: 0, launch: 0 }
    const reach = beat === 0 ? DROP.high : DROP.low
    for (const b of bodies) {
      if (b.hp <= 0 || (b.lift ?? 0) > reach || !isEnemy(b) || !this.covers(b)) continue
      // shoved out along the road, a little to the side they already stand on
      const from = gateToWorld(this.frame, worldToGate(this.frame, b.x, b.z).x * 0.6, this.frame.back)
      this.on.onDamage({ body: b.id, damage: by.damage, knock: by.knock, launch: by.launch, slow: by.slow, fromX: from.x, fromZ: from.z, faction: this.faction, beat })
    }
  }

  private tell(type: DropEvent['type'], strength: number): void {
    const f = this.frame
    this.on.onEvent?.({ type, faction: this.faction, strength, ...gateToWorld(f, 0, f.front + this.spec.reach / 2) })
  }
}
