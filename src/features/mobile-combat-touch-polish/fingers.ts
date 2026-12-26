// Which finger holds which control, and which presses are meant (pure: no page, times in seconds are handed in).
//
// A finger is known by its pointer id, its touch id, or both: most fight buttons listen to pointer events, the older ones
// (stick, camera, Punch, Jump) to touch events, and an order is a tap.

import { GUARD } from '../../game/guard.ts'

/** `charge`: a move that may be held; `guard`: Block; `tap`: acts once as the finger lands; `order`: a command to the army,
 * given as the finger lifts; `hold`: Punch and Jump; `pad`: the stick and the camera's half. */
export type Kind = 'charge' | 'dodge' | 'guard' | 'tap' | 'order' | 'hold' | 'pad'

interface Rule {
  /** a second finger on it counts for nothing while the first is there */
  one: boolean
  /** lands again this soon after it lifted (s): the thumb shook, no second press */
  bounce: number
  /** pressed again this soon after the last press (s): one press */
  again: number
}

export const PRESS: Readonly<Record<Kind, Rule>> = {
  charge: { one: true, bounce: 0.04, again: 0 },
  // (its cool-down is 0.95 s: a second press this early could only be refused, with a red flash)
  dodge: { one: true, bounce: 0.04, again: 0.22 },
  // no wait at all: a quick second Block is a parry
  guard: { one: true, bounce: 0, again: 0 },
  tap: { one: true, bounce: 0.04, again: 0 },
  // half of them are switches: a shaken tap would take back what it has just ordered
  order: { one: true, bounce: 0.04, again: 0.25 },
  // two thumbs drumming on Punch are two thumbs punching
  hold: { one: false, bounce: 0, again: 0 },
  pad: { one: false, bounce: 0, again: 0 },
}

export const ORDER = {
  /** a thumb rolls as it lifts: this far from where it landed is still a tap (px) */
  roll: 24,
} as const

/** Block shows in this many of the game's frames at least, however short the tap: it is read once a frame. */
export const GUARD_FRAMES = 2
/** ... and as long as a press of it can parry (s): a thumb's tap is over in half that time, and the blow it was meant for
 *  came through a guard already down. Any other button lets go of it at once. */
export const GUARD_TIME: number = GUARD.parryWindow

export interface Held<T> {
  readonly on: T
  readonly kind: Kind
  /** -1: none known */
  pointer: number
  touch: number
  /** a finger, not a mouse */
  readonly finger: boolean
  readonly x: number
  readonly y: number
  /** the game's frames and seconds since it landed */
  frames: number
  time: number
}

export interface Landing<T> {
  on: T
  kind: Kind
  pointer?: number
  touch?: number
  finger?: boolean
  x?: number
  y?: number
}

/** A tap that ended at (x, y): meant for what it began on? `inside`: it ended on the same control. */
export const isTap = (h: { x: number; y: number }, x: number, y: number, inside: boolean): boolean => inside || Math.hypot(x - h.x, y - h.y) <= ORDER.roll

export class Fingers<T extends object> {
  readonly held: Held<T>[] = []
  private readonly was = new WeakMap<T, { down: number; up: number }>()

  /** A finger lands at `now`. False: this press does not count. */
  land(l: Landing<T>, now: number): boolean {
    const rule = PRESS[l.kind]
    if (rule.one && this.by(l.on)) return false
    const was = this.was.get(l.on)
    if (was && (now - was.up < rule.bounce || now - was.down < rule.again)) return false
    if (was) was.down = now
    else this.was.set(l.on, { down: now, up: -Infinity })
    this.held.push({ on: l.on, kind: l.kind, pointer: l.pointer ?? -1, touch: l.touch ?? -1, finger: l.finger ?? true, x: l.x ?? 0, y: l.y ?? 0, frames: 0, time: 0 })
    return true
  }

  /** The touch that belongs to a pointer already known (a browser tells of each finger twice). */
  link(on: T, touch: number): void {
    const h = this.held.find((o) => o.on === on && o.pointer >= 0 && o.finger && o.touch < 0)
    if (h) h.touch = touch
  }

  by(on: T): Held<T> | null {
    return this.held.find((h) => h.on === on) ?? null
  }

  /** The control of this kind that is held, or null. */
  holding(kind: Kind): T | null {
    for (const h of this.held) if (h.kind === kind) return h.on
    return null
  }

  liftPointer(pointer: number, now: number): Held<T> | null {
    return this.lift(this.held.findIndex((h) => h.pointer === pointer), now)
  }

  /** Only for what is known by its touch alone: the others lift with their pointer. */
  liftTouch(touch: number, now: number): Held<T> | null {
    return this.lift(this.held.findIndex((h) => h.touch === touch && h.pointer < 0), now)
  }

  private lift(i: number, now: number): Held<T> | null {
    if (i < 0) return null
    const [h] = this.held.splice(i, 1)
    const was = this.was.get(h.on)
    if (was) was.up = now
    return h
  }

  /** Takes out every finger that is not on the glass any more though nobody said so (`down`: is this touch still there?). */
  lost(down: (touch: number) => boolean): Held<T>[] {
    return this.drop((h) => h.touch >= 0 && !down(h.touch))
  }

  /** The browser calls a finger the first on the glass: all the others are gone. */
  alone(): Held<T>[] {
    return this.drop((h) => h.finger)
  }

  clear(): Held<T>[] {
    return this.drop(() => true)
  }

  private drop(gone: (h: Held<T>) => boolean): Held<T>[] {
    if (!this.held.some(gone)) return []
    const out = this.held.filter(gone)
    const kept = this.held.filter((h) => !out.includes(h))
    this.held.length = 0
    this.held.push(...kept)
    // (no lift that anybody made: the next press counts, however soon)
    for (const h of out) this.was.delete(h.on)
    return out
  }
}
