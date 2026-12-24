// The way a caravan takes (pure): in through the city gate, round the court just inside it, and out again, as a smooth
// line that can be asked for any point. Metres; x and z of the city, the gate's own way out is +z at yaw 0.

export interface RoutePoint { readonly x: number; readonly z: number }

export interface CourtOptions {
  /** The middle of the gate's opening, on the inside. */
  readonly x: number
  readonly z: number
  /** Which way the gate looks out (0: +z). */
  readonly yaw?: number
  /** Half the way round the court (m), and how far its middle lies inside the gate. */
  readonly radius?: number
  readonly depth?: number
  /** How far outside the caravan comes into sight. */
  readonly road?: number
}

/** The starter base's own gate (`starterBaseLayout`: the opening is 10 m wide and starts at z 40). */
export const STARTER_GATE: CourtOptions = { x: 0, z: 40 }

/** In on one lane, round the court, out on the other. The caravan stands at the far side of the round. */
export function gateRoute(o: CourtOptions = STARTER_GATE): { points: RoutePoint[]; stop: RoutePoint } {
  const { yaw = 0, radius = 4.9, depth = 10.2, road = 34 } = o
  const c = Math.cos(yaw), s = Math.sin(yaw)
  const put = (x: number, z: number): RoutePoint => ({ x: o.x + x * c + z * s, z: o.z - x * s + z * c })
  const lane = 2.1
  const inward: [number, number][] = [[lane, road], [lane, road * 0.55], [lane, 7], [lane, 1.5], [lane + 0.1, -2.2], [radius * 0.78, -depth + radius * 0.86]]
  const turn = Array.from({ length: 9 }, (_, i): [number, number] => {
    const a = (i / 8) * Math.PI
    return [radius * Math.cos(a), -depth - radius * Math.sin(a)]
  })
  const back = inward.map(([x, z]): [number, number] => [-x, z]).reverse()
  return { points: [...inward, ...turn, ...back].map(([x, z]) => put(x, z)), stop: put(0, -depth - radius) }
}

const STEP = 0.2

/** A smooth line through points, measured along its length. Past either end it goes straight on. */
export class Route {
  readonly length: number
  private readonly xs: number[] = []
  private readonly zs: number[] = []

  constructor(points: readonly RoutePoint[]) {
    if (points.length < 2) throw new RangeError('Route: at least two points')
    // centripetal-ish Catmull-Rom, sampled finely, then laid out again at even steps
    const raw: [number, number][] = []
    const at = (i: number): RoutePoint => points[Math.min(points.length - 1, Math.max(0, i))]
    for (let i = 0; i < points.length - 1; i++) {
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
      const len = Math.hypot(c.x - b.x, c.z - b.z)
      const pull = (p: RoutePoint, q: RoutePoint, r: RoutePoint): [number, number] => {
        const w = Math.hypot(q.x - p.x, q.z - p.z) + Math.hypot(r.x - q.x, r.z - q.z)
        return w > 0 ? [((r.x - p.x) / w) * len, ((r.z - p.z) / w) * len] : [0, 0]
      }
      const m0 = pull(a, b, c), m1 = pull(b, c, d)
      const n = Math.max(4, Math.ceil(len / 0.05))
      for (let j = i ? 1 : 0; j <= n; j++) {
        const t = j / n, t2 = t * t, t3 = t2 * t
        const h = [2 * t3 - 3 * t2 + 1, t3 - 2 * t2 + t, -2 * t3 + 3 * t2, t3 - t2]
        raw.push([h[0] * b.x + h[1] * m0[0] + h[2] * c.x + h[3] * m1[0], h[0] * b.z + h[1] * m0[1] + h[2] * c.z + h[3] * m1[1]])
      }
    }
    let gone = 0, next = 0
    for (let i = 1; i < raw.length; i++) {
      const [ax, az] = raw[i - 1], [bx, bz] = raw[i]
      const d = Math.hypot(bx - ax, bz - az)
      while (next <= gone + d) {
        const k = d > 0 ? (next - gone) / d : 0
        this.xs.push(ax + (bx - ax) * k)
        this.zs.push(az + (bz - az) * k)
        next += STEP
      }
      gone += d
    }
    if (this.xs.length < 2) throw new RangeError('Route: too short')
    this.length = (this.xs.length - 1) * STEP
  }

  /** The point `s` metres along. */
  at(s: number): { x: number; z: number } {
    const last = this.xs.length - 1
    const f = s / STEP
    const i = Math.min(last - 1, Math.max(0, Math.floor(f)))
    const k = f - i
    return { x: this.xs[i] + (this.xs[i + 1] - this.xs[i]) * k, z: this.zs[i] + (this.zs[i + 1] - this.zs[i]) * k }
  }

  /** How far along the point nearest to (x, z) lies. */
  nearest(x: number, z: number): number {
    let best = 0, d = Infinity
    for (let i = 0; i < this.xs.length; i++) {
      const e = (this.xs[i] - x) ** 2 + (this.zs[i] - z) ** 2
      if (e < d) { d = e; best = i }
    }
    return best * STEP
  }
}

/** A wagon and its team, in metres (its own +z is ahead; 0 is under the rear axle). */
export const WAGON = {
  base: 1.9,
  /** From the front axle to the yoke, and to where the oxen's own origin is. */
  yoke: 3.05, ox: 2.33, apart: 0.48,
  /** The bed. */
  back: -0.78, front: 2.5, half: 0.7, floor: 0.88, side: 0.46,
  rear: { r: 0.58, x: 0.9 }, fore: { r: 0.38, x: 0.84 },
  /** From one wagon's rear axle to the next one's; how far the nose is ahead of the rear axle. */
  spacing: 9.1, nose: 6.1,
} as const

export interface Pose { readonly x: number; readonly z: number; readonly yaw: number }
export interface TeamPose {
  /** Under the rear axle; the bed looks along `yaw`. */
  readonly wagon: Pose
  /** Under the front axle, looking along the pole: the wheels and the oxen turn with it. */
  readonly pole: Pose
}

/** How wagon `i` stands when the first one's rear axle is `s` metres along. */
export function teamAt(route: Route, s: number, i: number): TeamPose {
  const rear = s - i * WAGON.spacing
  const a = route.at(rear), b = route.at(rear + WAGON.base)
  const yaw = Math.atan2(b.x - a.x, b.z - a.z)
  const front = { x: a.x + Math.sin(yaw) * WAGON.base, z: a.z + Math.cos(yaw) * WAGON.base }
  const c = route.at(rear + WAGON.base + WAGON.yoke)
  return { wagon: { x: a.x, z: a.z, yaw }, pole: { ...front, yaw: Math.atan2(c.x - front.x, c.z - front.z) } }
}

/** A point of something standing at `p`. */
export function placed(p: Pose, x: number, z: number): { x: number; z: number } {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw)
  return { x: p.x + x * c + z * s, z: p.z - x * s + z * c }
}
