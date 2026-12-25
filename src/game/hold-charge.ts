// Holding a move's button to charge it (pure: no DOM, no three.js). The same rules for a key, a controller and a thumb,
// for the moves of a match and for the throws from a city's wall:
//   - let go within `HOLD.tap` seconds: the move goes off as it always did, on the spot
//   - held longer: the hero plants their feet, the element gathers, and the charge climbs from 0 to 1
//   - let go then: the move goes off, as much bigger and harder as the charge says (`boostOf`)
//   - a blow that stuns, a jump, a guard, another button or a lost touch: the charge is gone and nothing is thrown
// `HoldCharge` is the button; `chargeNow` is what everybody else reads (the bar, the glow, the stance).

export type ChargeElement = 'stone' | 'flame' | 'tide' | 'gale'
export const CHARGE_ELEMENTS: readonly ChargeElement[] = ['stone', 'flame', 'tide', 'gale']

export const HOLD = {
  /** let go before this (s): a tap */
  tap: 0.18,
  /** from the end of the tap to a full charge (s) */
  full: 1.15,
  /** how much of the extra size goes into shoves and throws: they carry bodies about, and a field has an edge */
  push: 0.35,
  /** a release above this share sends a shock out round the hero as well */
  shock: 0.3,
} as const

/** What a full charge makes of a move, per element: how many times as big, and how many times the damage. */
export const FULL_CHARGE: Readonly<Record<ChargeElement, { readonly size: number; readonly damage: number }>> = {
  stone: { size: 2.6, damage: 2.2 },
  flame: { size: 2.4, damage: 2.1 },
  tide: { size: 2.3, damage: 2 },
  gale: { size: 2.2, damage: 1.9 },
}

/** The shock round the hero as a charged move goes off, at a full charge: how far (m), and what it does there. */
export const SHOCK: Readonly<Record<ChargeElement, { readonly r: number; readonly damage: number; readonly knock: number; readonly launch: number }>> = {
  stone: { r: 4.6, damage: 12, knock: 9, launch: 4.5 },
  flame: { r: 3.4, damage: 7, knock: 6, launch: 1.5 },
  tide: { r: 3.4, damage: 6, knock: 8, launch: 1.5 },
  gale: { r: 3.8, damage: 4, knock: 11, launch: 3 },
}

/** How a move is changed: all 1 = not at all. */
export interface Boost {
  readonly size: number
  readonly damage: number
  readonly push: number
}

const clamp01 = (v: number): number => (v > 0 ? Math.min(1, v) : 0)

/** The charge after so many seconds of holding, 0..1. */
export const chargeLevel = (held: number): number => clamp01((held - HOLD.tap) / HOLD.full)

/** What a charge of `level` makes of a move, evenly from nothing to full. */
export function boostOf(el: ChargeElement, level: number): Boost {
  const k = clamp01(level)
  const f = FULL_CHARGE[el]
  const size = 1 + (f.size - 1) * k
  return { size, damage: 1 + (f.damage - 1) * k, push: 1 + (size - 1) * HOLD.push }
}

/** The element names of a match in the city's words. */
const FACTION: Readonly<Record<string, ChargeElement>> = { earth: 'stone', fire: 'flame', water: 'tide', air: 'gale', stone: 'stone', flame: 'flame', tide: 'tide', gale: 'gale' }
export const chargeElement = (el: string): ChargeElement => FACTION[el] ?? 'stone'

// ---- the button -----------------------------------------------------------------------------------------------------

/** What a tick asks of the move under the button: it may charge, it must wait (another move has the body), or it cannot be. */
export type ChargeLeave = 'yes' | 'wait' | 'no'

export interface Released<T> {
  id: T
  /** 0 = a tap: the move as it is */
  charge: number
}

/** One hero's held button. `down` / `up` as the button moves, `step` once a tick; what they return is to be thrown now. */
export class HoldCharge<T extends string> {
  /** the move under the button, or null */
  id: T | null = null
  /** seconds it has been held */
  held = 0
  /** the hero has taken the stance and the charge climbs */
  charging = false

  get level(): number {
    return this.charging ? chargeLevel(this.held) : 0
  }

  /** The button goes down. (A second one while the first is held takes its place: the first is dropped.) */
  down(id: T): void {
    this.id = id
    this.held = 0
    this.charging = false
  }

  /** ... and up again. Another button than the one that counts: nothing. */
  up(id: T): Released<T> | null {
    if (this.id !== id) return null
    const out = { id, charge: this.level }
    this.cancel()
    return out
  }

  /** The charge is lost; nothing is thrown. Returns whether there was one. */
  cancel(): boolean {
    const was = this.charging
    this.id = null
    this.held = 0
    this.charging = false
    return was
  }

  /**
   * A tick. Past the tap the move charges if it may. While another move still has the body it waits at the edge; a move
   * that cannot be made now is thrown as a tap, so the usual "not ready" is heard at once. A charge that may no longer
   * go on is lost.
   */
  step(dt: number, leave: ChargeLeave): Released<T> | null {
    if (this.id === null) return null
    this.held += dt
    if (this.charging) {
      if (leave === 'no') this.cancel()
      return null
    }
    if (this.held < HOLD.tap) return null
    if (leave === 'yes') this.charging = true
    else if (leave === 'wait') this.held = HOLD.tap
    else {
      const id = this.id
      this.cancel()
      return { id, charge: 0 }
    }
    return null
  }
}

// ---- what everybody else sees ----------------------------------------------------------------------------------------

/** The hero's charge as the bar, the glow and the stance read it. One object, written by whoever has the button. */
export interface ChargeView {
  on: boolean
  el: ChargeElement
  /** 0..1 */
  level: number
  /** the way they face (radians, 0 = +Z) */
  yaw: number
  /** goes up with every charged throw; `thrown` = its charge, `thrownEl` = its element */
  throws: number
  thrown: number
  thrownEl: ChargeElement
  /** goes up as such a move goes off: the blow itself, a moment after the throw began */
  blows: number
}

const newView = (): ChargeView => ({ on: false, el: 'stone', level: 0, yaw: 0, throws: 0, thrown: 0, thrownEl: 'stone', blows: 0 })

/** `match`: the moves of a match; `wall`: the throws from a city's wall. */
export const chargeNow: { readonly match: ChargeView; readonly wall: ChargeView } = { match: newView(), wall: newView() }

export function showCharge(v: ChargeView, on: boolean, el: ChargeElement = v.el, level = 0, yaw = v.yaw): void {
  v.on = on
  v.el = el
  v.level = on ? level : 0
  v.yaw = yaw
}

/** A charged move goes off now. */
export function tellThrown(v: ChargeView, el: ChargeElement, level: number): void {
  if (level <= 0) return
  v.throws++
  v.thrown = level
  v.thrownEl = el
}
