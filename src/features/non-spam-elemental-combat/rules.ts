// Fights that reward timing, as rules (pure: no page, no three.js, no randomness, nothing allocated in a tick).
//
// `Flow` judges the player's presses. A press in time with the blow that is landing carries the flow on, 1, 2, 3, and the
// third blow of a clean flow is worth more; presses before the blow is out, or several for one blow, heat the hands, and hot
// hands are slow and weak. `HeldStrike` is Punch held down: the charge, the wind-up, the blow, the recovery. Who beats whom:
//   - a strike beats a guard-break: it knocks it out of the hands that wind it up
//   - a guard-break beats a guard, a timed one too
//   - a guard, timed or not, beats a strike
import type { ChargeElement } from '../../game/hold-charge.ts'

export const FLOW = {
  /** a press this long before the blow lands is already in time (s) */
  early: 0.05,
  /** ... and until this long after the blow is over; a later one still carries the chain on, but not the flow (s) */
  late: 0.14,
  /** after this long without anything the flow is over (s) */
  gap: 1.15,
  full: 3,
  /** what a blow's harm is multiplied by at flow 0, 1, 2, 3 */
  damage: [1, 1, 1.08, 1.25] as readonly number[],
  /** stamina a full flow gives back as it lands */
  back: 9,
  /** the world is held this long when it does (s) */
  hold: 0.085,
} as const

export const MASH = {
  /** what an early or a second press adds, and what cools off in a second */
  press: 1,
  cool: 1.2,
  most: 5,
  /** from this heat on, one step more for each whole one */
  from: 2,
  speed: [1, 0.86, 0.74, 0.64] as readonly number[],
  damage: [1, 0.8, 0.65, 0.5] as readonly number[],
  /** so many blows of the same button in a row, in time or not, and each one after them does less */
  same: 6,
  dull: 0.08,
  dullest: 0.68,
} as const

/** How a press was: in time, too soon or once too often, only carrying the chain on, or the first of a chain. */
export type Timing = 'timed' | 'mashed' | 'late' | 'first'

export class Flow {
  /** 0..3 */
  level = 0
  heat = 0
  /** strikes in a row with nothing else in between */
  same = 0
  /** seconds since the last thing done */
  since = 99
  /** a press has been counted for the blow under way */
  private taken = false
  /** the blow to come was asked for in time */
  private timed = false

  reset(): void {
    this.level = this.heat = this.same = 0
    this.since = 99
    this.taken = this.timed = false
  }

  /** `charging`: a held strike gathers. It is the next step already, however long it takes. */
  step(dt: number, charging = false): void {
    if (!charging) this.since += dt
    if (this.heat > 0) this.heat = Math.max(0, this.heat - MASH.cool * dt)
    if (this.since > FLOW.gap && (this.level || this.same)) this.level = this.same = 0
  }

  /**
   * Punch goes down. `t`: seconds into the blow under way (-1: none), `hitAt` and `dur`: that blow's; `after`: seconds since
   * the last blow was over.
   */
  press(t: number, hitAt: number, dur: number, after: number): Timing {
    if (t < 0 && after > FLOW.late) {
      this.timed = false
      return this.since > FLOW.gap || !this.level ? 'first' : 'late'
    }
    if (this.taken || (t >= 0 && t < hitAt - FLOW.early && t < dur)) {
      this.heat = Math.min(MASH.most, this.heat + MASH.press)
      return 'mashed'
    }
    this.taken = this.timed = true
    return 'timed'
  }

  private get open(): boolean {
    return this.level > 0 && this.level < FLOW.full && this.since <= FLOW.gap
  }

  /** A blow begins. (One after a move or a charged strike needs no timing of its own: changing hands is the rhythm.) */
  strike(): void {
    let next = 1
    if (this.open) {
      next = this.level + (this.timed || this.same === 0 ? 1 : 0)
      // (hot hands never reach the third)
      if (next === FLOW.full && this.heat >= MASH.from) next--
    }
    this.level = next
    this.same++
    this.since = 0
    this.taken = this.timed = false
  }

  /** Another kind of attack goes off: it carries the flow on, and the hands cool. */
  other(): void {
    this.level = this.open ? this.level + 1 : 1
    this.same = 0
    this.heat = Math.max(0, this.heat - 1)
    this.since = 0
    this.taken = this.timed = false
  }

  /** A blow in time turned away: as good as one landed. */
  parried(): void {
    this.level = Math.min(FLOW.full - 1, this.level + 1)
    this.heat = this.same = 0
    this.since = 0
    this.taken = this.timed = false
  }

  /** It met nobody, a guard, or they were struck themselves. */
  broken(): void {
    this.level = 0
    this.timed = false
  }

  /** The blow under way has had its press: another one is one too many. */
  get asked(): boolean {
    return this.taken
  }

  /** 0 = cool hands, 1..3 = how hot. */
  get hot(): number {
    return this.heat < MASH.from ? 0 : Math.min(MASH.speed.length - 1, 1 + Math.floor(this.heat - MASH.from))
  }
  get speed(): number {
    return MASH.speed[this.hot]
  }
  get damage(): number {
    const over = this.same - MASH.same
    const dull = over > 0 ? Math.max(MASH.dullest, 1 - over * MASH.dull) : 1
    const { hot } = this
    return (hot ? MASH.damage[hot] : FLOW.damage[this.level]) * dull
  }
}

/** How far a blow under way may go in this tick: hot hands are slow, but what has landed does not land twice. */
export function heldBack(t: number, hitAt: number, step: number, speed: number): number {
  if (speed >= 1) return t
  const back = t - step * (1 - speed)
  return t >= hitAt ? Math.max(hitAt, back) : Math.max(0, back)
}

// ---- Punch held down -------------------------------------------------------------------------------------------------

export const HELD = {
  /** held this long, and the first blow landed: the stance is taken (s). Longer than any tap in a rhythm. */
  tap: 0.26,
  /** from there to a full charge (s) */
  full: 1.05,
  /** let go below this: a feint. Nothing is thrown, and they are out of the stance after `feint` seconds */
  least: 0.12,
  feint: 0.24,
  /** stamina a whole charge drinks, and what there has to be to begin */
  cost: 24,
  need: 8,
  /** what a held move's button costs on top, at a full charge: its charge was free before */
  move: 12,
  /** m: how far the blow reaches (and as much more at a full charge), how wide (cosine), how many it takes */
  reach: 2.5,
  longer: 0.7,
  wide: 0.45,
  most: 3,
  /** a miss leaves them open this much longer */
  miss: 1.4,
  /** the share of its harm that comes through a guard it breaks */
  through: 0.7,
  /** in an open field `STRIKES`' harm counts for a fighter whose plain blow does this much */
  unit: 12.5,
  /** how long whoever held that guard stands open (s) */
  open: 0.85,
} as const

export interface Strike {
  /** the wind-up everybody can see, and how long they stand after it (s) */
  readonly wind: number
  readonly rest: number
  /** harm at no charge, and what a full one adds */
  readonly damage: number
  readonly more: number
  /** shove and lift at a full charge (m/s), and the step in (m/s) */
  readonly knock: number
  readonly launch: number
  readonly lunge: number
  readonly soak: boolean
}
/** Stone is slow and heavy, Flame quick to go in, Tide in between and wet, Gale light and far-throwing. */
export const STRIKES: Readonly<Record<ChargeElement, Strike>> = {
  stone: { wind: 0.24, rest: 0.5, damage: 10, more: 13, knock: 9, launch: 3, lunge: 4, soak: false },
  flame: { wind: 0.16, rest: 0.36, damage: 8, more: 12, knock: 6, launch: 1, lunge: 7, soak: false },
  tide: { wind: 0.2, rest: 0.42, damage: 8, more: 11, knock: 8, launch: 1, lunge: 5, soak: true },
  gale: { wind: 0.14, rest: 0.34, damage: 7, more: 10, knock: 12, launch: 2.5, lunge: 6, soak: false },
}
export const strikeDamage = (el: ChargeElement, level: number): number => STRIKES[el].damage + STRIKES[el].more * level

export type HeldPhase = 'free' | 'charge' | 'wind' | 'rest'
/** What a tick of `HeldStrike` came to. */
export type HeldEvent = '' | 'begin' | 'dry' | 'feint' | 'loose' | 'blow' | 'over'

/** What it is told each tick. One object, written anew. */
export interface HeldInput {
  down: boolean
  /** nothing else has the body: a charge may begin */
  free: boolean
  /** a blow is still on its way */
  busy: boolean
  stamina: number
  /** how much quicker it climbs now (after a parry) */
  quick: number
}

export class HeldStrike {
  phase: HeldPhase = 'free'
  /** 0..1; kept through the wind-up and the blow */
  level = 0
  /** seconds Punch has been down */
  held = 0
  /** seconds left of the wind-up or the recovery */
  left = 0
  /** stamina to be taken in this tick */
  drink = 0
  /** this press is used up: it has to come up before the next charge */
  spent = false
  private el: ChargeElement = 'stone'

  reset(): void {
    this.phase = 'free'
    this.level = this.held = this.left = this.drink = 0
    this.spent = false
  }

  /** The charge or the wind-up is knocked out of their hands. False: there was none. */
  lose(): boolean {
    const was = this.phase === 'charge' || this.phase === 'wind'
    if (this.phase !== 'free') {
      this.phase = 'free'
      this.spent = true
    }
    this.level = this.left = 0
    return was
  }

  step(dt: number, el: ChargeElement, i: HeldInput): HeldEvent {
    this.drink = 0
    if (!i.down) {
      this.spent = false
      this.held = 0
    } else this.held += dt
    switch (this.phase) {
      case 'free':
        if (!i.down || this.spent || this.held < HELD.tap || i.busy || !i.free) return ''
        if (i.stamina < HELD.need) {
          this.spent = true
          return 'dry'
        }
        this.phase = 'charge'
        this.level = 0
        this.el = el
        return 'begin'
      case 'charge': {
        if (!i.down) {
          if (this.level < HELD.least) {
            this.phase = 'rest'
            this.left = HELD.feint
            this.level = 0
            return 'feint'
          }
          this.phase = 'wind'
          this.left = STRIKES[this.el].wind
          return 'loose'
        }
        // as far as the breath goes
        const step = Math.min(1 - this.level, (dt / HELD.full) * i.quick, Math.max(0, i.stamina) / HELD.cost)
        this.level += step
        this.drink = step * HELD.cost
        return ''
      }
      case 'wind':
        this.left -= dt
        if (this.left > 0) return ''
        this.phase = 'rest'
        this.left = STRIKES[this.el].rest
        return 'blow'
      default:
        this.left -= dt
        if (this.left > 0) return ''
        this.phase = 'free'
        this.level = 0
        return 'over'
    }
  }

  /** The second half of a recovery gives way to a jump or a guard. */
  get givesWay(): boolean {
    return this.phase === 'rest' && this.left < STRIKES[this.el].rest / 2
  }

  /** The blow met nobody. */
  missed(): void {
    if (this.phase === 'rest') this.left *= HELD.miss
  }

  /** Their feet are held and no strike comes. */
  get holds(): boolean {
    return this.phase !== 'free'
  }
}

// ---- a blow turned away in time ----------------------------------------------------------------------------------------

export interface Parry {
  /** how much longer whoever struck stands open (s), and how they are moved (m/s; under 0: drawn in) */
  readonly stun: number
  readonly push: number
  /** stamina it gives back, and how much quicker a charge climbs while the window is open */
  readonly back: number
  readonly quick: number
}
export const PARRY_WINDOW = 1.2
/** Stone holds them, Flame answers soonest, Tide draws them in and gives its breath back, Gale throws them off. */
export const PARRIES: Readonly<Record<ChargeElement, Parry>> = {
  stone: { stun: 0.35, push: 0, back: 10, quick: 1.7 },
  flame: { stun: 0.1, push: 0, back: 10, quick: 2.4 },
  tide: { stun: 0.2, push: -4, back: 18, quick: 1.8 },
  gale: { stun: 0.12, push: 8, back: 12, quick: 1.9 },
}

// ---- who beats whom ----------------------------------------------------------------------------------------------------

export const TRIANGLE = {
  /** a strike on somebody winding up a heavy blow: they are held this long (s), once in this long */
  held: 0.6,
  again: 2.4,
} as const
export type Stance = 'strike' | 'break' | 'guard'
/** 1: `a` beats `b`, -1: the other way round, 0: neither. */
export const beats = (a: Stance, b: Stance): -1 | 0 | 1 =>
  a === b ? 0 : (a === 'strike' && b === 'break') || (a === 'break' && b === 'guard') || (a === 'guard' && b === 'strike') ? 1 : -1
