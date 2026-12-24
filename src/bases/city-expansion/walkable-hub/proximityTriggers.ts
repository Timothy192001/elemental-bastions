// Who is close enough to a station for its prompt, and when its panel opens and closes (pure: no DOM, no three.js).
//
//   within `TRIGGER.near` (4.5 m)   the prompt floats and the ring brightens; E or a tap opens the panel
//   inside the ring                 the panel opens by itself
//   past `TRIGGER.leave`            it closes: stepping away is enough
//
// A panel shut by hand stays shut until its ring has been left, so nobody is caught in a doorway.
import type { StationSpot } from './site.ts'

export const TRIGGER = {
  /** the prompt appears within this, and goes past `far` (m) */
  near: 4.5,
  far: 4.9,
  /** an open panel closes past this (m) */
  leave: 5,
  /** how far out of the ring counts as having left it (m) */
  clear: 0.5,
  /** another station has to be this much nearer to take the prompt over (m) */
  swap: 0.6,
  /** on another floor: not here at all (m) */
  floor: 2.2,
} as const

export type TriggerEvent =
  | { kind: 'near'; spot: StationSpot | null }
  | { kind: 'open'; spot: StationSpot; by: 'step' | 'use' }
  | { kind: 'close'; spot: StationSpot; by: 'left' | 'hand' }
  | { kind: 'route'; spot: StationSpot }

export interface TriggerFrame {
  x: number
  /** feet over the city's floor (m) */
  y: number
  z: number
  /** E, a tap or the controller's button went down */
  use: boolean
  /** being walked by a route: nothing opens on the way */
  passing?: boolean
}

export class ProximityTriggers {
  readonly spots: readonly StationSpot[]
  near: StationSpot | null = null
  open: StationSpot | null = null
  /** the ring that has to be left before it opens by itself again */
  private latched: string | null = null
  private first = true

  constructor(spots: readonly StationSpot[]) {
    this.spots = spots
  }

  /** How far a place is from a station (m); endless on another floor. */
  static distance(s: StationSpot, x: number, y: number, z: number): number {
    return Math.abs(y - s.y) > TRIGGER.floor ? Infinity : Math.hypot(x - s.x, z - s.z)
  }

  /** One frame. The events come in the order they happened. */
  update(f: TriggerFrame): TriggerEvent[] {
    const out: TriggerEvent[] = []
    const d = (s: StationSpot): number => ProximityTriggers.distance(s, f.x, f.y, f.z)
    if (this.open && d(this.open) > TRIGGER.leave) {
      out.push({ kind: 'close', spot: this.open, by: 'left' })
      this.open = null
    }
    const was = this.near
    let best: StationSpot | null = was && d(was) <= TRIGGER.far ? was : null
    for (const s of this.spots) {
      const at = d(s)
      if (at > TRIGGER.near || s === best) continue
      if (!best || at < d(best) - (best === was ? TRIGGER.swap : 0)) best = s
    }
    // (while a panel is open its own station keeps the prompt)
    if (this.open) best = this.open
    if (best !== was) {
      this.near = best
      out.push({ kind: 'near', spot: best })
    }
    if (this.latched) {
      const held = this.spots.find((s) => s.key === this.latched)
      if (!held || d(held) > held.ring + TRIGGER.clear) this.latched = null
    }
    const inside = best && !this.open && d(best) <= best.ring ? best : null
    // spawned (or put down) in a ring: that is no walking up to it
    if (this.first && inside) this.latched = inside.key
    this.first = false
    if (best && !this.open) {
      if (best.route) {
        if (f.use) out.push({ kind: 'route', spot: best })
      } else if (f.use || (inside && !f.passing && this.latched !== inside.key)) {
        this.open = best
        this.latched = null
        out.push({ kind: 'open', spot: best, by: f.use ? 'use' : 'step' })
      }
    }
    return out
  }

  /** Esc or the Close button. */
  close(): TriggerEvent | null {
    const spot = this.open
    if (!spot) return null
    this.open = null
    this.latched = spot.key
    return { kind: 'close', spot, by: 'hand' }
  }

  /** The walker was put somewhere else: whatever ring it stands in waits to be left first. */
  moved(): TriggerEvent | null {
    const e = this.close()
    this.latched = null
    this.first = true
    return e
  }
}
