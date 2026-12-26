// The night watch as plain numbers (pure): when it is on duty, the way it walks along the walls, and how it walks it.
import { distanceToSegment, type Point, type Rect } from '../../bases/layout/index.ts'
import { pushOut, type Shape } from '../../bases/walker/index.ts'

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v))
const soft = (t: number): number => {
  const k = clamp(t, 0, 1)
  return k * k * (3 - 2 * k)
}

// ---- the hour

/** By the city's own lantern level (`AtmosphereLook.lamps`: 0 at midday, 0.35 in the golden hour, 0.55 at dawn, 0.9 at
 *  twilight, 1 at night). The watch turns out above `out` and goes home below `home`. */
export const DUTY = { out: 0.75, home: 0.62 } as const
export const onDuty = (lamps: number, was: boolean): boolean => lamps > (was ? DUTY.home : DUTY.out)

/** How much of the dusk has fallen: 0 by day and in the golden hour .. 1 from twilight on. */
export const duskOf = (lamps: number): number => soft((lamps - 0.4) / 0.5)

/** The yard's own lantern and fire light leans this far toward this colour (linear) once it is dark. It
 *  is deeper than every faction's own flame, Flame's too, so none of them turns cooler. */
export const WARM = { r: 1, g: 0.4, b: 0.06, share: 0.4 } as const

// ---- the way

export const BEAT = {
  /** metres from the wall's inner line: as near as may be, where they would like to walk, and as far as they step round things */
  near: 1.1, like: 1.6, far: 7.6, step: 0.5,
  /** metres between two places looked at along the wall */
  every: 0.75,
  /** room round a guard's middle */
  body: 0.62,
  /** kept clear: the War Gate's road, and the Citadel's back door */
  gate: 6, back: 2,
  /** a shorter beat than this is none, and a longer one is cut at the far end */
  least: 12, most: 60,
} as const

/** What a step from one row to the next costs, against metres off the row they like. */
const ASIDE = 0.8

/** Somebody's place, and how far round it nobody walks. */
export interface Keep extends Point { r: number }

/** A way as corners, with how far along it each one is. */
export interface Way { x: Float64Array; z: Float64Array; at: Float64Array; length: number }

export function wayOf(points: readonly Point[]): Way {
  const at = new Float64Array(points.length)
  for (let i = 1; i < points.length; i++) at[i] = at[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z)
  return { x: Float64Array.from(points, (p) => p.x), z: Float64Array.from(points, (p) => p.z), at, length: at[at.length - 1] ?? 0 }
}

/** The place `s` metres along, and the way it leads there. Allocates nothing. */
export function along(w: Way, s: number, out: { x: number; z: number; yaw: number }): void {
  let a = 0
  let b = w.at.length - 1
  while (b - a > 1) {
    const m = (a + b) >> 1
    if (w.at[m] <= s) a = m
    else b = m
  }
  const dx = w.x[b] - w.x[a]
  const dz = w.z[b] - w.z[a]
  const k = clamp((s - w.at[a]) / (w.at[b] - w.at[a] || 1), 0, 1)
  out.x = w.x[a] + dx * k
  out.z = w.z[a] + dz * k
  out.yaw = Math.atan2(dx, dz)
}

/** From the War Gate along one half of the walls (`side` 1: +x) to the Citadel's back: `d` metres in from them, `u` 0..1. */
function wallPoint(inner: Rect, side: 1 | -1, leg: number, t: number, d: number): Point {
  const x = side === 1 ? inner.maxX - d : inner.minX + d
  const front = inner.maxZ - d
  const back = inner.minZ + d
  if (leg === 0) return { x: side * BEAT.gate + (x - side * BEAT.gate) * t, z: front }
  if (leg === 1) return { x, z: front + (back - front) * t }
  return { x: x + (side * BEAT.back - x) * t, z: back }
}

/** One guard's beat: close by the foot of the walls, round whatever stands there. Of several free stretches the longest
 *  counts, the one nearer the gate if they are about as long. Null where there is no room for one. */
export function beatOf(inner: Rect, side: 1 | -1, shapes: readonly Shape[], keep: readonly Keep[]): Way | null {
  const free = (p: Point): boolean => {
    for (const k of keep) if ((k.x - p.x) ** 2 + (k.z - p.z) ** 2 < k.r * k.r) return false
    const o = pushOut(shapes, p.x, p.z, BEAT.body)
    return Math.abs(o.x - p.x) + Math.abs(o.z - p.z) < 1e-6
  }
  const lengths = [(inner.maxX - inner.minX) / 2 - BEAT.gate, inner.maxZ - inner.minZ, (inner.maxX - inner.minX) / 2 - BEAT.back]
  const legs = lengths.flatMap((l, leg) => {
    const n = Math.ceil(l / BEAT.every)
    return Array.from({ length: n + (leg === 2 ? 1 : 0) }, (_, i) => ({ leg, t: i / n }))
  })
  const rows = Math.round((BEAT.far - BEAT.near) / BEAT.step) + 1
  const off = (j: number): number => BEAT.near + j * BEAT.step
  // the cheapest way through column after column of places; a column nobody gets through ends a stretch
  const stretches: { first: number; way: number[] }[] = []
  let cost: number[] = []
  let first = 0
  /** for each column of the stretch so far: the row before each row */
  let run: number[][] = []
  const close = (): void => {
    if (run.length > 1) {
      let j = cost.indexOf(Math.min(...cost))
      const way = [j]
      for (let i = run.length - 1; i > 0; i--) way.unshift((j = run[i][j]))
      stretches.push({ first, way })
    }
    run = []
  }
  legs.forEach(({ leg, t }, i) => {
    const own = Array.from({ length: rows }, (_, j) => (free(wallPoint(inner, side, leg, t, off(j))) ? Math.abs(off(j) - BEAT.like) : Infinity))
    const from = own.map((_, j) => {
      let best = j
      if (run.length) for (const k of [j - 1, j + 1]) if (k >= 0 && k < rows && cost[k] + ASIDE < cost[best]) best = k
      return best
    })
    let next = own.map((c, j) => c + (run.length ? cost[from[j]] + (from[j] === j ? 0 : ASIDE) : 0))
    if (next.every((c) => c === Infinity)) {
      close()
      next = own
      if (next.every((c) => c === Infinity)) return
    }
    if (!run.length) first = i
    run.push(from)
    cost = next
  })
  close()

  let best: Point[] = []
  let score = 0
  for (const { first: start, way } of stretches) {
    const points = way.map((j, i) => wallPoint(inner, side, legs[start + i].leg, legs[start + i].t, off(j)))
    // corners, and steps from row to row, are drawn out into easy curves as far as there is room
    for (let n = 0; n < 16; n++) for (let i = 1; i < points.length - 1; i++) {
      const [a, b, c] = [points[i - 1], points[i], points[i + 1]]
      const p = { x: (a.x + b.x * 2 + c.x) / 4, z: (a.z + b.z * 2 + c.z) / 4 }
      if (free(p)) points[i] = p
    }
    const { length } = wayOf(points)
    const s = Math.min(length, BEAT.most * 0.75)
    if (length >= BEAT.least && s > score) [best, score] = [points, s]
  }
  if (!best.length) return null
  const { at } = wayOf(best)
  return wayOf(best.filter((_, i) => at[i] <= BEAT.most))
}

/** Metres from a way: for checks, and for whoever wants to keep off it. */
export function distanceToWay(w: Way, x: number, z: number): number {
  let best = Infinity
  for (let i = 1; i < w.at.length; i++) best = Math.min(best, distanceToSegment({ x: w.x[i - 1], z: w.z[i - 1] }, { x: w.x[i], z: w.z[i] }, x, z))
  return best
}

// ---- the walk

export const WALK = {
  /** m/s, and how fast they set off (m/s²); they stop three times as fast */
  pace: 1.05, gain: 1.1,
  /** radians a second: round a corner, and on the spot */
  turn: 2.6, about: 1.7,
  /** seconds they look out at each end */
  rest: [2.5, 4.5],
  /** they let the player by: metres before them */
  way: 1.7,
} as const

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

/** One guard, to and fro on a beat. Nothing is allocated in a step. */
export class Sentry {
  x = 0
  z = 0
  yaw = 0
  speed = 0
  /** metres walked, for the stride */
  walked = 0
  s = 0
  heading: 1 | -1 = 1
  private rest = 0
  private turns = 0
  private way: Way
  private readonly p = { x: 0, z: 0, yaw: 0 }

  constructor(way: Way) {
    this.way = way
    this.stand(0)
  }

  /** Another way, for something stands on the old one: they go on from the place on it that is nearest to them. */
  take(way: Way): void {
    let best = 0
    let far = Infinity
    for (let i = 0; i < way.at.length; i++) {
      const d = (way.x[i] - this.x) ** 2 + (way.z[i] - this.z) ** 2
      if (d < far) [best, far] = [i, d]
    }
    this.way = way
    this.s = way.at[best]
    this.rest = 0
    this.place()
  }

  /** Put down `s` metres along, on the longer way still to go. */
  stand(s: number): void {
    this.s = clamp(s, 0, this.way.length)
    this.heading = this.s > this.way.length / 2 ? -1 : 1
    this.speed = this.rest = 0
    this.place()
    this.yaw = this.ahead()
  }

  private place(): void {
    along(this.way, this.s, this.p)
    this.x = this.p.x
    this.z = this.p.z
  }

  private ahead(): number {
    return this.heading === 1 ? this.p.yaw : wrap(this.p.yaw + Math.PI)
  }

  step(dt: number, player: Point | null): void {
    if (!(dt > 0)) return
    const { way } = this
    if (this.rest > 0) {
      this.rest -= dt
      if (this.rest <= 0) this.heading = this.heading === 1 ? -1 : 1
    }
    const off = wrap(this.ahead() - this.yaw)
    const left = this.heading === 1 ? way.length - this.s : this.s
    // (nobody walks sideways: they face about first)
    const go = this.rest <= 0 && Math.abs(off) < 0.7 && !this.shut(player)
    // as fast as still lets them stop at the end of the beat
    const want = go ? Math.min(WALK.pace, Math.sqrt(2 * WALK.gain * left) + 0.05) : 0
    this.speed += clamp(want - this.speed, -WALK.gain * 3 * dt, WALK.gain * dt)
    const move = Math.min(left, this.speed * dt)
    this.s += move * this.heading
    this.walked += move
    if (this.rest <= 0 && left - move < 0.02) {
      // (what is left of their speed fades by itself, for at rest they want none)
      this.rest = WALK.rest[0] + (WALK.rest[1] - WALK.rest[0]) * ((++this.turns * 0.618034) % 1)
    }
    if (this.rest <= 0) {
      const most = (this.speed > 0.1 ? WALK.turn : WALK.about) * dt
      this.yaw = wrap(this.yaw + clamp(off, -most, most))
    }
    this.place()
  }

  private shut(player: Point | null): boolean {
    if (!player) return false
    const dx = player.x - this.x
    const dz = player.z - this.z
    return dx * dx + dz * dz < WALK.way * WALK.way && dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw) > 0
  }
}

// ---- the lantern

/** A small flame's breath, about 1. `calm`: for people who asked for less motion. */
export const waver = (t: number, i: number, calm: boolean): number =>
  calm ? 1 : 1 + 0.05 * Math.sin(t * 2.1 + i * 2.4) + 0.035 * Math.sin(t * 5.7 + i * 4.1) + 0.02 * Math.sin(t * 11.3 + i)

/** How far a lantern swings in the hand (radians): with every stride, and hardly at all on somebody who stands. */
export const swing = (walked: number, speed: number, t: number, i: number, calm: boolean): number =>
  calm ? 0 : 0.11 * Math.min(1, speed / WALK.pace) * Math.sin(walked * 4.3 + i) + 0.018 * Math.sin(t * 1.3 + i * 2)
