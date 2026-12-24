// The stairs of a wall under a thumb (pure): which flight is in reach, and one press that walks it. Nobody is moved: it
// pushes the same stick a thumb would, so the feet take every step, and any push of the player's own takes over.
import type { WalkerInput } from '../../walker/index.ts'

export const CLIMB = {
  /** a flight can be taken from this near its foot or head, and stays in reach this much longer (m) */
  reach: 3,
  stay: 0.6,
  /** a point of the way counts as reached (m) */
  near: 0.4,
  /** it gives up after this long without getting nearer (s) */
  stuck: 1.2,
  /** a push this hard is the player's own */
  push: 0.25,
} as const

interface Spot {
  x: number
  z: number
}

/** A flight as the wall's plan has it (EB OV-32, `RampartStair`): before its lowest step, its landing, the wall walk. */
export interface Flight {
  id: string
  foot: Spot
  top: Spot
  join: Spot & { yaw: number }
}

export interface ClimbOffer {
  flight: Flight
  way: 'up' | 'down'
}

/** The flight in reach of somebody at `x, z`, up on the wall or not; `was` keeps the one on offer from flickering. */
export function flightNear(flights: readonly Flight[], x: number, z: number, up: boolean, was: ClimbOffer | null = null): ClimbOffer | null {
  const way = up ? 'down' : 'up'
  let best: Flight | null = null
  let bestD = Infinity
  for (const f of flights) {
    const ends = up ? [f.join, f.top] : [f.foot]
    const d = Math.min(...ends.map((e) => Math.hypot(e.x - x, e.z - z)))
    const mine = was?.flight.id === f.id && was.way === way
    if (d <= CLIMB.reach + (mine ? CLIMB.stay : 0) && d < bestD) {
      best = f
      bestD = d
    }
  }
  return best && { flight: best, way }
}

/** A way over the ground (world) as a stick seen from `camYaw`: `stickToWorld` turned round. */
export function worldToStick(wx: number, wz: number, camYaw: number): [number, number] {
  const s = Math.sin(camYaw)
  const c = Math.cos(camYaw)
  return [wz * s - wx * c, wx * s + wz * c]
}

export class ClimbAssist {
  private way: { points: Spot[]; i: number; best: number; since: number; out: number | null } | null = null
  /** the climb that has just ended on the wall: the way out over it (yaw), for one frame */
  arrived: number | null = null

  get active(): boolean {
    return this.way !== null
  }

  /** From `x, z`: a first point that they are past already is left out. */
  start(o: ClimbOffer, x: number, z: number): void {
    const { foot, top, join } = o.flight
    const points = o.way === 'up' ? [foot, top, join] : [join, top, foot]
    const far = (p: Spot): number => Math.hypot(p.x - x, p.z - z)
    this.way = { points, i: far(points[1]) < far(points[0]) ? 1 : 0, best: Infinity, since: 0, out: o.way === 'up' ? join.yaw : null }
  }

  stop(): void {
    this.way = null
  }

  /** The way it goes now (a yaw), for a camera that eases behind it. */
  heading(x: number, z: number): number | null {
    const p = this.way && this.way.points[this.way.i]
    return p ? Math.atan2(p.x - x, p.z - z) : null
  }

  /** Once a frame: writes its stick into `input`, unless the player pushes one of their own (or jumps). */
  drive(input: Pick<WalkerInput, 'moveX' | 'moveY' | 'sprint'> & { jump?: boolean }, x: number, z: number, camYaw: number, dt: number): boolean {
    this.arrived = null
    const w = this.way
    if (!w) return false
    if (input.jump || Math.hypot(input.moveX, input.moveY) > CLIMB.push) {
      this.way = null
      return false
    }
    let d = Math.hypot(w.points[w.i].x - x, w.points[w.i].z - z)
    while (d < CLIMB.near) {
      w.best = Infinity
      w.since = 0
      if (++w.i >= w.points.length) {
        this.arrived = w.out
        this.way = null
        return false
      }
      d = Math.hypot(w.points[w.i].x - x, w.points[w.i].z - z)
    }
    w.since = d < w.best - 0.05 ? 0 : w.since + dt
    w.best = Math.min(w.best, d)
    if (w.since > CLIMB.stuck) {
      this.way = null
      return false
    }
    const p = w.points[w.i]
    // it comes to rest on the last point, and turns the others at a walk
    const k = Math.min(1, w.i === w.points.length - 1 ? Math.max(0.3, d) : 1) / d
    ;[input.moveX, input.moveY] = worldToStick((p.x - x) * k, (p.z - z) * k, camYaw)
    input.sprint = false
    return true
  }
}
