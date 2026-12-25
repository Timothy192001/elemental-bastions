// Where the Duel's camera should be instead of where the game has put it: how far back, how low, how far to the side, for
// one foe or three. Everything here is a small difference on top of the game's own camera, never a camera of its own, so
// turning by hand, the walls and the filmed moments stay the game's. Pure: no three.js, no page, nothing allocated a frame.
import { HEAVY } from '../../game/heavy.ts'

export const FOOTWORK = {
  /** the outermost share of half the picture a foe may stand in, and half a body's width (m) */
  margin: 0.82,
  body: 0.6,
  /** steps back at most this far to have everybody in the picture (m) */
  most: 2.4,
  /** a foe counts fully this near to the player and not at all from there on (m) */
  near: 12,
  far: 19,
  /** ... and only when before them: cosine to the way the camera looks, from none to all of it */
  ahead: [-0.35, 0.25],
  /** the aim goes this share of the way to the middle of the foes, at most so far (m) */
  side: 0.34,
  sideMost: 1.3,
  /** toe to toe the eye comes down toward the shoulders by this much (m): all of it from the first distance down, none from the second up */
  low: 0.42,
  close: [3.6, 8],
  /** a dash: from this speed to that one (m/s; a sprint is about 8), the eye trails (m), the aim leads (m), and it opens up (m) */
  dash: [9.5, 15],
  trail: 0.45,
  lead: 0.6,
  open: 0.4,
  /** the player's own charged blow: in on the shoulder (m), never nearer than this (m, flat) */
  push: 0.7,
  nearest: 2.6,
  /** a foe winds up a heavy within this far (m): a little room to see it coming (m) */
  braceIn: 9,
  brace: 0.45,
  braceFor: 1,
  /** a heavy is all wound up after this long (s) */
  wound: HEAVY.stage2,
  /** keeps this far off a wall (m): the first makes it give way in good time, the second it never goes under */
  pad: 0.6,
  hard: 0.35,
  /** ... and looks this far ahead of its own way for one (s): a dash is past a column in a few frames */
  foresee: 0.36,
  /** a wall somebody has raised is looked over: so far above its top (m), rising to that from this far off it (m) */
  over: 0.35,
  overFrom: 1.4,
  /** gives way to a wall at this share a second but no faster than so many m/s, and takes the room again at that share */
  giveIn: 20,
  giveMost: 10,
  takeBack: 1.6,
  /** the game's camera is being filmed with (an Art, an Ultimate, the last blow) once it has left its place by so much (m): it is left alone */
  filmed: [0.7, 1.6],
  /** seconds until it has taken over as a fight begins, and until it has let go once it is over */
  comeIn: 1.2,
  goOut: 0.4,
  /** ... and until it has given way to a filmed moment */
  yield: 0.45,
  /** the player is this much further in one frame (m): a new round, a Shed Step. That is no dash */
  cut: 3,
} as const

/** The channels, each on a spring of its own, and how long each takes (s) to come and to go. */
export const LANE = { back: 0, low: 1, side: 2, runX: 3, runZ: 4, push: 5, brace: 6 } as const
const COME = [0.42, 0.6, 0.5, 0.13, 0.13, 0.42, 0.28]
const GO = [0.8, 0.6, 0.5, 0.38, 0.38, 0.3, 0.6]
const LANES = COME.length

export interface Sprung {
  readonly at: Float64Array
  readonly speed: Float64Array
  /** where each is going */
  readonly to: Float64Array
}
export const makeSprung = (): Sprung => ({ at: new Float64Array(LANES), speed: new Float64Array(LANES), to: new Float64Array(LANES) })

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v)
/** 0 at `a`, 1 at `b`, soft at both ends. */
export function ramp(a: number, b: number, v: number): number {
  const u = clamp((v - a) / (b - a), 0, 1)
  return u * u * (3 - 2 * u)
}

/** One frame: critically damped, so it starts and ends softly and never goes past its goal. */
export function stepSprung(s: Sprung, dt: number): void {
  if (!(dt > 0)) return
  for (let i = 0; i < LANES; i++) {
    const w = 2 / (Math.abs(s.to[i]) > Math.abs(s.at[i]) ? COME[i] : GO[i])
    const e = Math.exp(-w * dt)
    const gap = s.at[i] - s.to[i]
    const k = (s.speed[i] + w * gap) * dt
    s.at[i] = s.to[i] + (gap + k) * e
    s.speed[i] = (s.speed[i] - w * k) * e
  }
}

export interface Body {
  x: number
  z: number
}

/** The game's camera and the player this frame. `fx`, `fz`: the way it looks over the ground (unit). */
export interface Look {
  ex: number
  ez: number
  fx: number
  fz: number
  /** half the picture's width a metre in front of it */
  half: number
  /** 0: a wide picture, 1: an upright phone's, whose player the game keeps on the middle line (portrait-cam.ts) */
  upright: number
  px: number
  pz: number
  /** feet over the ground (m), and speed over it (m/s) */
  py: number
  vx: number
  vz: number
  /** how far the player's own blow is wound up, 0..1, and seconds since a foe near them began a heavy */
  charge: number
  threat: number
  /** a raised wall stands on the field: the game looks over it from above */
  walled: boolean
  calm: boolean
}

/** What the camera should go for, into `s.to`. `foes`: whoever still stands on the other side. */
export function wish(s: Sprung, v: Look, foes: readonly Body[], count = foes.length): void {
  const F = FOOTWORK
  const to = s.to
  const rx = -v.fz
  const rz = v.fx
  let back = 0
  let close = 0
  let sum = 0
  let all = 0
  for (let i = 0; i < count; i++) {
    const f = foes[i]
    const dx = f.x - v.px
    const dz = f.z - v.pz
    const d = Math.hypot(dx, dz)
    if (d >= F.far) continue
    const cos = d > 1e-3 ? (dx * v.fx + dz * v.fz) / d : 1
    const w = (1 - ramp(F.near, F.far, d)) * ramp(F.ahead[0], F.ahead[1], cos)
    const x = (f.x - v.ex) * rx + (f.z - v.ez) * rz
    const deep = (f.x - v.ex) * v.fx + (f.z - v.ez) * v.fz
    back = Math.max(back, w * clamp((Math.abs(x) + F.body) / (v.half * F.margin) - deep, 0, F.most))
    close = Math.max(close, 1 - ramp(F.close[0], F.close[1], d))
    sum += x * w
    all += w
  }
  const wide = 1 - v.upright
  to[LANE.back] = back
  // (weighted against one more who stands in the middle, so that a foe coming into range never pulls at once)
  to[LANE.side] = clamp((sum / (1 + all)) * F.side * 2, -F.sideMost, F.sideMost) * wide
  to[LANE.low] = v.calm || v.walled ? 0 : F.low * close * wide * (1 - ramp(0.3, 1.6, v.py))
  const speed = Math.hypot(v.vx, v.vz)
  const run = v.calm ? 0 : ramp(F.dash[0], F.dash[1], speed)
  to[LANE.runX] = run > 0 ? (v.vx / speed) * run : 0
  to[LANE.runZ] = run > 0 ? (v.vz / speed) * run : 0
  to[LANE.push] = v.calm ? 0 : clamp(v.charge, 0, 1)
  to[LANE.brace] = v.calm || !(v.threat >= 0 && v.threat < F.braceFor) ? 0 : 1
}

/** What the springs make of it: metres back along the line of sight, over the ground for the eye and the aim, and down. */
export interface Shift {
  back: number
  low: number
  eyeX: number
  eyeZ: number
  aimX: number
  aimZ: number
}

/** `dist`: how far the game's camera is from the player over the ground (m): what is near already is not pushed in. */
export function shiftOf(s: Sprung, v: Look, dist: number, out: Shift): Shift {
  const F = FOOTWORK
  const a = s.at
  const runX = a[LANE.runX]
  const runZ = a[LANE.runZ]
  const room = clamp(dist - F.nearest, 0, F.push)
  // (a blow does not push in on a fight that needs the room to be seen)
  const push = a[LANE.push] * room * (1 - clamp(a[LANE.back] / F.most, 0, 1))
  out.back = a[LANE.back] + F.open * Math.min(1, Math.hypot(runX, runZ)) + F.brace * a[LANE.brace] * (1 - a[LANE.push]) - push
  out.low = a[LANE.low]
  const wide = 1 - v.upright
  // the eye trails a dash; one toward the camera must not bring it nearer still
  const near = Math.min(0, runX * v.fx + runZ * v.fz)
  out.eyeX = -(runX - near * v.fx) * F.trail * wide
  out.eyeZ = -(runZ - near * v.fz) * F.trail * wide
  out.aimX = (runX * F.lead - v.fz * a[LANE.side]) * wide
  out.aimZ = (runZ * F.lead + v.fx * a[LANE.side]) * wide
  return out
}

export type Solid = (x: number, z: number, pad: number) => boolean

/** How much (0..1) of the way from the eye (x, z) by (dx, dz) is clear of walls, `pad` m from them. */
export function clearShare(x: number, z: number, dx: number, dz: number, pad: number, solid: Solid): number {
  const len = Math.hypot(dx, dz)
  if (len < 1e-4) return 1
  const n = Math.max(1, Math.ceil(len / 0.2))
  for (let i = 1; i <= n; i++) if (solid(x + (dx * i) / n, z + (dz * i) / n, pad)) return (i - 1) / n
  return 1
}

/**
 * The share of the way at which the eye itself stands clear: `share`, or as much less as it takes. A post that only crosses
 * the line behind the eye does not count here (`clearShare` has it come forward past that softly).
 */
export function outOf(share: number, x: number, z: number, dx: number, dz: number, pad: number, solid: Solid): number {
  const len = Math.hypot(dx, dz)
  if (len < 1e-4) return share
  let k = share
  while (k > 0 && solid(x + dx * k, z + dz * k, pad)) k -= 0.05 / len
  return Math.max(0, k)
}

export interface Post extends Body {
  r: number
  top: number
}

/** The height for an eye at (x, y, z) among raised walls: soft on the way to one, over its top when right at it. */
export function overPosts(x: number, y: number, z: number, posts: readonly Post[]): number {
  let up = y
  for (const p of posts) {
    const want = p.top + FOOTWORK.over
    if (want > y) up = Math.max(up, y + (want - y) * (1 - ramp(FOOTWORK.hard, FOOTWORK.overFrom, Math.hypot(p.x - x, p.z - z) - p.r)))
  }
  return up
}

/** The share of the way (`len` m) it takes now: soft into a wall's lee, slower out again. */
export function stepFree(was: number, clear: number, dt: number, len: number): number {
  if (clear >= was) return Math.min(clear, was + FOOTWORK.takeBack * dt)
  return Math.max(clear + (was - clear) * Math.exp(-FOOTWORK.giveIn * dt), was - (FOOTWORK.giveMost * dt) / Math.max(0.1, len))
}
