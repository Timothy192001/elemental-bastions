// The shield walls (pure): every number, the clock from one call to the next, and what a wall stops. No page, no Three.
// A wall is a straight line on the ground with a height; `yaw` is the way it looks, towards the enemy. Only what comes from
// before it to behind it is stopped: soldiers of both sides walk through, and the defenders shoot out through it.

export const WALL = {
  /** seconds it stands, and from one call to the next */
  time: 8,
  again: 26,
  /** what one wall stops before it breaks */
  stops: 5,
  /** seconds to come up, to fade when its time is over, and to break */
  raise: 0.35,
  fade: 0.9,
  break: 0.45,
  /** it stops nothing until it is this far up */
  solid: 0.5,
  /** walls at once */
  most: 4,
  /** seconds a blow is seen on it */
  flash: 0.6,
  /** a blow from nearer than this is a blade's, not a shot */
  blade: 3,
  /**
   * Before a squad: half its width at least and at most, room at each end, how far ahead of the front rank, its height, and how
   * readily it goes where they go (1/s) */
  squad: { least: 2.4, widest: 5.5, room: 1.1, ahead: 1.2, tall: 2.7, pace: 9 },
} as const

export interface Wall {
  on: boolean
  /** the middle of its foot; `lift`: over the ground, for one on the ramparts */
  x: number
  y: number
  z: number
  lift: number
  yaw: number
  half: number
  tall: number
  /** what it can still stop */
  left: number
  /** seconds since it was raised, and since it began to go (-1: not yet), and how long that takes */
  age: number
  going: number
  goes: number
  /** the last blow on it: along it (-1..1), up it (0..1), seconds ago */
  hitU: number
  hitV: number
  hitAge: number
}

const makeWall = (): Wall => ({ on: false, x: 0, y: 0, z: 0, lift: 0, yaw: 0, half: 1, tall: 1, left: 0, age: 0, going: -1, goes: 1, hitU: 0, hitV: 0, hitAge: 9 })

/** How far up it is, 0-1. */
export const risen = (w: Wall): number => (w.on ? Math.min(1, w.age / WALL.raise) : 0)
/** How much of it is to be seen, 0-1. */
export const seen = (w: Wall): number => (!w.on ? 0 : w.going < 0 ? 1 : Math.max(0, 1 - w.going / w.goes))
const stands = (w: Wall): boolean => w.on && w.going < 0 && w.left > 0 && risen(w) >= WALL.solid

export class ShieldWalls {
  /** made up front and used again */
  readonly list: readonly Wall[] = Array.from({ length: WALL.most }, makeWall)
  /** seconds until the next call; how often it was called, and what was stopped, in this battle */
  wait = 0
  calls = 0
  stopped = 0
  /** where the last thing stopped met its wall */
  readonly at = { x: 0, y: 0, z: 0, lift: 0 }
  private n = 0

  /** Seconds the walls still stand; 0: none does. */
  get left(): number {
    for (const w of this.list) if (w.on && w.going < 0) return Math.max(0, WALL.time - w.age)
    return 0
  }

  /** A new call: `add` follows for each wall. False: not yet. */
  call(): boolean {
    if (this.wait > 0) return false
    this.wait = WALL.again
    this.calls++
    this.n = 0
    for (const w of this.list) w.on = false
    return true
  }

  add(x: number, y: number, z: number, yaw: number, half: number, tall: number, lift = 0): Wall | null {
    const w = this.list[this.n]
    if (!w) return null
    this.n++
    w.on = true
    w.x = x
    w.y = y
    w.z = z
    w.lift = lift
    w.yaw = yaw
    w.half = half
    w.tall = tall
    w.left = WALL.stops
    w.age = 0
    w.going = -1
    w.hitAge = 9
    return w
  }

  step(dt: number): void {
    if (!(dt > 0)) return
    this.wait = Math.max(0, this.wait - dt)
    for (const w of this.list) {
      if (!w.on) continue
      w.age += dt
      w.hitAge += dt
      if (w.going >= 0) {
        if ((w.going += dt) >= w.goes) w.on = false
      } else if (w.age >= WALL.time) this.go(w, WALL.fade)
    }
  }

  private go(w: Wall, goes: number): void {
    w.going = 0
    w.goes = goes
  }

  /** Nobody holds it up any more, or the battle has moved on: it fades, whatever is left of it. */
  drop(w: Wall): void {
    if (w.on && w.going < 0) this.go(w, WALL.fade)
  }

  dropAll(): void {
    for (const w of this.list) this.drop(w)
  }

  /**
   * Something flies straight from a to b; heights are over the ground a wall stands on. True: a wall has stopped it, `at` says
   * where, and the wall is the weaker for it. `from`, `to`: the part of its way (0-1) it covers now.
   */
  stop(ax: number, ay: number, az: number, bx: number, by: number, bz: number, from = 0, to = 1): boolean {
    let first: Wall | null = null
    let best = Infinity
    let u = 0
    let v = 0
    for (const w of this.list) {
      if (!stands(w)) continue
      const sin = Math.sin(w.yaw)
      const cos = Math.cos(w.yaw)
      const da = (ax - w.x) * sin + (az - w.z) * cos
      const db = (bx - w.x) * sin + (bz - w.z) * cos
      if (da <= 0 || db > 0) continue
      const t = da / (da - db)
      if (t <= from || t > to || t >= best) continue
      const along = (ax + (bx - ax) * t - w.x) * cos - (az + (bz - az) * t - w.z) * sin
      const up = ay + (by - ay) * t - w.lift
      if (Math.abs(along) > w.half || up < -0.6 || up > w.tall) continue
      best = t
      first = w
      u = along / w.half
      v = Math.max(0, up / w.tall)
    }
    if (!first) return false
    first.hitU = u
    first.hitV = v
    first.hitAge = 0
    if (--first.left <= 0) this.go(first, WALL.break)
    this.stopped++
    this.at.x = ax + (bx - ax) * best
    this.at.z = az + (bz - az) * best
    this.at.lift = first.lift + v * first.tall
    this.at.y = first.y + v * first.tall
    return true
  }
}

// ---- what the drawer says ----

export type ShieldState = 'ready' | 'on' | 'wait'
export const stateOf = (s: ShieldWalls): ShieldState => (s.left > 0 ? 'on' : s.wait > 0 ? 'wait' : 'ready')
export const wordOf = (s: ShieldWalls): string => {
  const { left } = s
  return left > 0 ? `Shields up ${Math.ceil(left)} s` : s.wait > 0 ? `Next in ${Math.ceil(s.wait)} s` : 'Raise shields'
}
/** How full the bar is: it empties while they stand and fills until the next call. */
export const shareOf = (s: ShieldWalls): number => {
  const { left } = s
  return left > 0 ? left / WALL.time : Math.max(0, 1 - s.wait / (WALL.again - WALL.time))
}

/** One battle, as the tile and the pictures know it. */
export interface Shielded {
  readonly walls: ShieldWalls
  /** Hold Line was pressed. True: they rise. False: the order does not stand, there is nobody, or it is too soon. */
  hold(): boolean
  dispose(): void
}
