// The camera on a high wall (pure: no DOM, no three.js). Behind a battlement the usual camera sees merlons and sky; the
// enemy stands below them. Up there and looking out, this one tips forward and rises until the ground where the enemy is
// clears the merlons, and leans out over the hero's shoulder, so that hero and battlement lie low in the picture.
//
// It lies on top of whatever camera the host has: `apply` takes that one's spot and gives back another, the same one
// where there is nothing to help with. The player's own look stays theirs: it is added to, never pulled back.
import { easeYaw, wrapAngle } from '../../../game/smooth.ts'
import { type CameraSpot, ORBIT, type Shape, castLine } from '../../walker/index.ts'

export const ASSIST = {
  /** feet this high over the field: from here, and in full (m) */
  height: [2.5, 5],
  /** this near the battlement: in full, and up to here (m) */
  gap: [4, 7],
  /** how squarely the look goes out over it (cosine): from here, and in full */
  out: [0.1, 0.6],
  /** a merlon's top over the walk, what the look passes over it by, and how high up an enemy is looked at (m) */
  merlon: 1.95,
  clear: 0.25,
  body: 0.9,
  /** with nobody down there it looks this far out; squads count between these, this wide to either side (m, radians) */
  field: 15,
  squads: [6, 45],
  wide: 0.6,
  /** the most it tips (radians); how far it leans out and to the side, and what it may rise where tipping is not enough (m) */
  tilt: 0.5,
  lean: 1.5,
  side: 0.8,
  lift: 1.2,
  /** eased: in and out, and from one squad to the next (share of the gap a second) */
  ease: 4,
  track: 1.3,
  /** no new squad while somebody looks about, and for this long after (s) */
  hold: 0.8,
  /** a turn it was asked for (`face`): how fast (a second), and near enough (radians) */
  turn: 4,
  there: 0.03,
} as const

/** The battlement nearest to somebody: the way out over it (yaw), and how far off it is (m). */
export interface WallEdge {
  out: number
  gap: number
}

export interface AssistFrame {
  x: number
  z: number
  /** feet over the ground outside (m) */
  height: number
  /** null: no battlement near */
  edge: WallEdge | null
  /** enemy squads, or enemies: anything on the ground outside */
  squads: readonly { x: number; z: number }[]
  /** px of look in this frame */
  lookX: number
  lookY: number
  /** width by height of the picture */
  aspect: number
  /** what the camera must not go through at the hero's side, `y` measured as `height` is (left out: open) */
  shapes?: readonly Shape[]
  /** the feet's height for `shapes` */
  floor?: number
  /** false: something else has the camera (a cannon, a scene) */
  active?: boolean
}

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v))
const ramp = (v: number, [a, b]: readonly [number, number]): number => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/** What is missing (m, below 0: nothing) for a camera `dist` m behind somebody, leaning out, to see an enemy `target` m
 *  ahead of them over the merlons. */
export function hidden(pitch: number, dist: number, height: number, gap: number, target: number): number {
  const back = Math.cos(pitch) * dist - ASSIST.lean
  const up = ORBIT.aim + Math.sin(pitch) * dist
  // its height over the walk where the look passes the merlons, and how much of a rise is felt there
  const past = (back + gap) / (back + target)
  if (!(target > gap) || back + gap <= 0) return 0
  return (ASSIST.merlon + ASSIST.clear + (height - ASSIST.body) * past) / (1 - past) - up
}

/** How far to tip (radians) from the usual pitch, and to rise (m), to see over the merlons. */
export function overMerlons(dist: number, height: number, gap: number, target: number): { tip: number; lift: number } {
  const lacks = (tip: number): number => hidden(ORBIT.pitch + tip, dist, height, gap, target)
  if (lacks(0) <= 0) return { tip: 0, lift: 0 }
  const left = lacks(ASSIST.tilt)
  if (left > 0) return { tip: ASSIST.tilt, lift: Math.min(ASSIST.lift, left) }
  let a = 0
  let b: number = ASSIST.tilt
  for (let i = 0; i < 12; i++) {
    const m = (a + b) / 2
    if (lacks(m) <= 0) b = m
    else a = m
  }
  return { tip: b, lift: 0 }
}

/** The battlement of a four-sided wall (its outer faces less the parapet) that a look `yaw` goes out over. */
export function boxEdge(b: { minX: number; maxX: number; minZ: number; maxZ: number }, x: number, z: number, yaw: number): WallEdge {
  const sides: WallEdge[] = [
    { out: 0, gap: b.maxZ - z },
    { out: Math.PI / 2, gap: b.maxX - x },
    { out: Math.PI, gap: z - b.minZ },
    { out: -Math.PI / 2, gap: x - b.minX },
  ]
  // at a corner the one that is looked over, else the nearest
  const near = sides.filter((s) => s.gap < ASSIST.gap[1])
  const cos = (s: WallEdge): number => Math.cos(wrapAngle(yaw - s.out))
  return near.length ? near.reduce((p, s) => (cos(s) > cos(p) ? s : p)) : sides.reduce((p, s) => (s.gap < p.gap ? s : p))
}

/** The battlement of a round wall. */
export function roundEdge(cx: number, cz: number, radius: number, x: number, z: number): WallEdge {
  return { out: Math.atan2(x - cx, z - cz), gap: radius - Math.hypot(x - cx, z - cz) }
}

export class RampartCameraAssist {
  /** 0 (the host's own camera) .. 1 */
  weight = 0
  /** how far out it looks now (m) */
  range: number = ASSIST.field
  private quiet = Infinity
  private turnTo: number | null = null
  private readonly strength: number

  /** `strength` 0..1: how much of it (0: off). */
  constructor(strength = 1) {
    this.strength = clamp(strength, 0, 1)
  }

  /** Turns the view this way, gently, unless somebody looks about: up the stairs, and out over the wall. */
  face(yaw: number | null): void {
    this.turnTo = yaw
  }

  /** The asked-for turn: call before the host works out its camera. */
  turn(orbit: { yaw: number }, dt: number, lookX = 0): void {
    if (this.turnTo === null) return
    if (lookX || Math.abs(wrapAngle(this.turnTo - orbit.yaw)) < ASSIST.there) {
      this.turnTo = null
      return
    }
    orbit.yaw = easeYaw(orbit.yaw, this.turnTo, dt, ASSIST.turn)
  }

  /** A cut (a teleport, a new fight). */
  reset(): void {
    this.weight = 0
    this.range = ASSIST.field
    this.turnTo = null
  }

  /** One frame: the host's camera, helped. */
  apply(spot: CameraSpot, f: AssistFrame, dt: number): CameraSpot {
    const bx = spot.x - spot.aimX
    const by = spot.y - spot.aimY
    const bz = spot.z - spot.aimZ
    const flat = Math.hypot(bx, bz)
    const dist = Math.hypot(flat, by)
    if (!(flat > 1e-4)) return spot
    // the way it looks over the ground
    const dx = -bx / flat
    const dz = -bz / flat
    const yaw = Math.atan2(dx, dz)
    const square = f.edge ? Math.cos(wrapAngle(yaw - f.edge.out)) : 0
    const { height, gap, out } = ASSIST
    const want = f.edge && f.active !== false ? this.strength * ramp(f.height, height) * (1 - ramp(f.edge.gap, gap)) * ramp(square, out) : 0
    const ease = (from: number, to: number, rate: number): number => from + (to - from) * (1 - Math.exp(-rate * Math.max(0, dt)))
    this.weight = ease(this.weight, want, ASSIST.ease)
    if (want === 0 && this.weight < 0.002) this.weight = 0

    this.quiet = f.lookX || f.lookY ? 0 : this.quiet + dt
    if (this.quiet >= ASSIST.hold) this.range = ease(this.range, want > 0 ? this.nearest(f, dx, dz) : ASSIST.field, ASSIST.track)
    if (!this.weight || !f.edge) return spot

    const pitch = Math.atan2(by, flat)
    const over = f.edge.gap / Math.max(0.3, square)
    const { tip, lift } = overMerlons(dist, f.height, Math.max(0.4, over), this.range)
    // somebody who already looks down gets less, so every drag still moves the view, right to the end of it
    const left = clamp((ORBIT.pitchMax - pitch) / (ORBIT.pitchMax - ORBIT.pitch), 0, 1)
    const p = pitch + tip * left * this.weight
    // to the right shoulder, as far as there is room
    const rx = -dz
    const rz = dx
    let side = ASSIST.side * Math.min(1, f.aspect) * this.weight
    if (f.shapes) side = Math.max(0, Math.min(side, castLine(f.shapes, spot.aimX, spot.aimZ, rx, rz, side + ORBIT.pad, spot.aimY - (f.floor ?? 0)) - ORBIT.pad))
    // (only the middle of the picture goes out over the edge: the camera itself stays behind the hero)
    const lean = Math.min(ASSIST.lean, Math.cos(p) * dist * 0.6) * this.weight
    const aimX = spot.aimX + rx * side + dx * lean
    const aimY = spot.aimY + lift * this.weight
    const aimZ = spot.aimZ + rz * side + dz * lean
    const back = Math.cos(p) * dist
    return { x: aimX - dx * back, y: aimY + Math.sin(p) * dist, z: aimZ - dz * back, aimX, aimY, aimZ }
  }

  /** How far the nearest squad in the picture is (m). */
  private nearest(f: AssistFrame, dx: number, dz: number): number {
    const [from, to] = ASSIST.squads
    let best = Infinity
    for (const s of f.squads) {
      const sx = s.x - f.x
      const sz = s.z - f.z
      const d = Math.hypot(sx, sz)
      // (on this side of the battlement it is no enemy at the foot of the wall)
      const out = f.edge ? sx * Math.sin(f.edge.out) + sz * Math.cos(f.edge.out) - f.edge.gap : 1
      if (d < best && d <= to && out > 0 && (sx * dx + sz * dz) / (d || 1) >= Math.cos(ASSIST.wide)) best = d
    }
    return best === Infinity ? ASSIST.field : Math.max(from, best)
  }
}
