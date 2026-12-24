// How each citizen moves (pure): every activity written as places for hands and feet over time, into one `Pose`.
import { ARM, FOOT, P, type Pose } from './rig.ts'
import type { CitizenRole } from './types.ts'

const TAU = Math.PI * 2
const mix = (a: number, b: number, k: number): number => a + (b - a) * k
const soft = (k: number): number => {
  const t = Math.max(0, Math.min(1, k))
  return t * t * (3 - 2 * t)
}

/** The smith's stroke. The hammer lands on the hot bar at `hit` of each beat; every few beats the bar is turned. */
export const SMITH = {
  beat: 1.18, hit: 0.56, beats: 7,
  /** strokes per round; the rest of it the bar is turned and looked over */
  strokes: 5,
  /** the bar's top on the anvil, in front of the smith */
  bar: [0.0, 0.872, 0.62] as readonly [number, number, number],
  /** the hammer's head along its handle, and its face from the handle's line */
  head: 0.27, face: 0.05,
} as const

export const WALK = {
  /** metres for two steps, and the share of it a foot is down */
  stride: 1.16, duty: 0.6,
  /** where a foot comes down ahead of the hip (m) */
  ahead: 0.27,
} as const

/** Strokes landed after `t` seconds of hammering: when this goes up, sparks fly. */
export function strokesBy(t: number): number {
  const beats = Math.floor(t / SMITH.beat + 1 - SMITH.hit)
  const rounds = Math.floor(beats / SMITH.beats)
  return rounds * SMITH.strokes + Math.min(SMITH.strokes, beats - rounds * SMITH.beats)
}

export interface Doing {
  role: CitizenRole
  /** seconds in this state, and of this person's life */
  t: number
  clock: number
  /** 0..1, one person's own manner */
  manner: number
  speaking: boolean
  basket: boolean
}

function arm(p: Pose, side: 1 | -1, x: number, y: number, z: number, follow = 1, ex = 0.35, ey = -0.3, ez = -1, wrist = 0): void {
  const o = side === 1 ? P.aL : P.aR
  p[o] = x * side
  p[o + ARM.y] = y
  p[o + ARM.z] = z
  p[o + ARM.follow] = follow
  p[o + ARM.ex] = ex * side
  p[o + ARM.ey] = ey
  p[o + ARM.ez] = ez
  p[o + ARM.wrist] = wrist
  p[o + ARM.ax] = 0
  p[o + ARM.ay] = 0
  p[o + ARM.az] = 1
  p[o + ARM.grip] = 0
}

function hold(p: Pose, side: 1 | -1, ax: number, ay: number, az: number): void {
  const o = side === 1 ? P.aL : P.aR
  p[o + ARM.ax] = ax
  p[o + ARM.ay] = ay
  p[o + ARM.az] = az
  p[o + ARM.grip] = 1
}

function foot(p: Pose, side: 1 | -1, x: number, z: number, yaw: number, lift = 0, pitch = 0): void {
  const o = side === 1 ? P.fL : P.fR
  p[o] = x * side
  p[o + FOOT.y] = 0.085 + lift
  p[o + FOOT.z] = z
  p[o + FOOT.pitch] = pitch
  p[o + FOOT.yaw] = yaw * side
}

/** Standing easy: weight on one leg and then the other, breathing, looking about. */
function stand(p: Pose, d: Doing): void {
  p.fill(0)
  const c = d.clock, side = d.manner < 0.5 ? 1 : -1
  const shift = Math.sin(c * 0.37 + d.manner * 9) * 0.5 + Math.sin(c * 0.151 + d.manner * 4) * 0.5
  const breath = Math.sin(c * TAU * 0.26)
  p[P.px] = shift * 0.032
  p[P.py] = -0.016 - Math.abs(shift) * 0.006
  p[P.pRoll] = -shift * 0.035
  p[P.sRoll] = shift * 0.045
  p[P.pYaw] = shift * 0.05
  p[P.sPitch] = 0.02 + breath * 0.012
  p[P.hPitch] = 0.03 - breath * 0.01
  // Glances: held a while, then on to the next thing.
  const look = (k: number): number => Math.sin(k * 12.9898 + d.manner * 78.233) * 0.5
  const g = c / 3.7, a = Math.floor(g), e = soft((g - a) * 5)
  p[P.hYaw] = mix(look(a), look(a + 1), e) * 0.9
  p[P.sYaw] = p[P.hYaw] * 0.18
  foot(p, 1, 0.115, side * 0.03, 0.2)
  foot(p, -1, 0.115, -side * 0.03, 0.2)
  arm(p, 1, 0.255, 0.935 + breath * 0.004, 0.075, 1, 0.45, -0.1, -1, -0.12)
  arm(p, -1, 0.255, 0.935 + breath * 0.004, 0.06, 1, 0.45, -0.1, -1, -0.12)
}

/** What the hands do while standing or walking, per trade. `stride` -1..1 swings the arms. */
function carry(p: Pose, d: Doing, standing: boolean): void {
  if (d.role === 'guard') {
    // The long weapon upright at the side, its foot on the ground; lifted clear to walk.
    arm(p, -1, 0.36, standing ? 1.15 : 1.21, standing ? 0.15 : 0.17, 0, 0.75, -0.5, -0.7)
    hold(p, -1, standing ? 0.02 : 0.05, 1, standing ? 0 : 0.07)
    if (standing) arm(p, 1, 0.2, 1.03, 0.1, 1, 1, -0.1, -0.55, -0.5)
  } else if (d.role === 'smith') {
    arm(p, -1, 0.265, 0.9, 0.12, 1, 0.5, -0.1, -1)
    hold(p, -1, 0.05, -0.25, 1)
    arm(p, 1, 0.265, 0.92, 0.1, 1, 0.5, -0.1, -1)
    hold(p, 1, -0.05, -0.35, 1)
  } else if (d.role === 'villager' && d.basket) {
    // A basket hanging from the hand, clear of the leg.
    arm(p, 1, 0.345, 0.95, 0.05, 1, 0.8, -0.1, -0.8, 0)
    p[P.aL + ARM.wrist] = 0.12
  } else if (standing && d.role === 'merchant') {
    arm(p, 1, 0.045, 1.045, 0.2, 1, 1, -0.2, -0.5, -0.2)
    arm(p, -1, 0.035, 1.075, 0.225, 1, 1, -0.2, -0.5, -0.2)
  } else if (standing && d.role === 'recruit') {
    // Hands at the belt.
    arm(p, 1, 0.15, 1.035, 0.13, 1, 1, 0, -0.75, -0.5)
    arm(p, -1, 0.15, 1.035, 0.13, 1, 1, 0, -0.75, -0.5)
  } else if (standing && d.manner > 0.55) {
    arm(p, 1, 0.05, 0.98, 0.17, 1, 1, -0.1, -0.6, -0.2)
    arm(p, -1, 0.04, 1.0, 0.19, 1, 1, -0.1, -0.6, -0.2)
  }
}

/** One foot over a whole stride: heel down, flat, off the toes, through. Returns ankle [forward, up, pitch]. */
export function step(phase: number, k: number): [number, number, number] {
  const f = phase - Math.floor(phase), travel = WALK.stride * WALK.duty
  const down = (s: number): [number, number, number] => {
    const z = (WALK.ahead - travel * s) * k
    if (s < 0.16) return [z, 0.085 + 0.012 * (1 - s / 0.16) * k, -0.3 * (1 - s / 0.16) * k]
    if (s < 0.58) return [z, 0.085, 0]
    // The heel comes up and the ankle turns about the ball of the foot.
    const t = 0.78 * Math.pow((s - 0.58) / 0.42, 1.35) * k
    return [z + 0.12 - 0.12 * Math.cos(t) + 0.065 * Math.sin(t), 0.02 + 0.12 * Math.sin(t) + 0.065 * Math.cos(t), t]
  }
  if (f < WALK.duty) return down(f / WALK.duty)
  const s = (f - WALK.duty) / (1 - WALK.duty), a = down(1), b = down(0)
  // Leaves and lands at the ground's own pace, quickest halfway.
  const e = soft(s) * 1.08 - 0.08 * s
  return [mix(a[0], b[0], e), mix(a[1], b[1], s) + Math.sin(s * Math.PI) * 0.045 * k, mix(a[2], b[2], soft(Math.min(1, s * 1.35)))]
}

/** Walking: `along` / `across` say which way the ground goes by (a unit direction in the body's own space). */
function walk(p: Pose, d: Doing, walked: number, speed: number, along: number, across: number): void {
  p.fill(0)
  const k = Math.max(0.35, Math.min(1.08, 0.3 + speed * 0.62))
  // The stride shortens with the pace, so the foot that is down never slides.
  const ph = walked / (WALK.stride * k)
  const l = step(ph, k), r = step(ph + 0.5, k)
  const narrow = 0.075
  foot(p, 1, narrow + l[0] * across, l[0] * along, 0.09, l[1] - 0.085, l[2] * along)
  foot(p, -1, narrow - r[0] * across, r[0] * along, 0.09, r[1] - 0.085, r[2] * along)
  const a = ph * TAU
  p[P.py] = -0.036 - 0.013 * k * Math.cos(a * 2 - 0.4)
  p[P.px] = 0.022 * Math.sin(a - 0.35)
  p[P.pYaw] = -0.09 * k * Math.cos(a) * along
  p[P.pRoll] = -0.035 * k * Math.sin(a - 0.2)
  p[P.sYaw] = 0.17 * k * Math.cos(a) * along
  p[P.sRoll] = 0.03 * k * Math.sin(a - 0.2)
  p[P.sPitch] = 0.045 * k
  p[P.pPitch] = 0.025
  p[P.hYaw] = -0.08 * k * Math.cos(a) + Math.sin(d.clock * 0.31 + d.manner * 7) * 0.22
  p[P.hPitch] = -0.02
  // Arms against the legs, the elbow closing as the hand comes forward.
  const swing = (side: 1 | -1, s: number): void => {
    const f = Math.max(0, s)
    arm(p, side, 0.25 - f * 0.04, 0.935 + f * 0.085 + Math.abs(s) * 0.015, 0.06 + s * 0.2 * k, 0.6, 0.4, -0.15, -1, -0.1)
  }
  swing(1, -Math.cos(a - 0.15))
  swing(-1, Math.cos(a - 0.15))
  carry(p, d, false)
}

/** Talking or listening. */
function converse(p: Pose, d: Doing): void {
  stand(p, d)
  const c = d.clock
  p[P.hYaw] = Math.sin(c * 0.7) * 0.06
  p[P.sYaw] = Math.sin(c * 0.45) * 0.07
  carry(p, d, true)
  if (d.speaking) {
    const beat = Math.sin(c * 3.1) * 0.6 + Math.sin(c * 1.9 + 1) * 0.4
    p[P.hPitch] = 0.02 + beat * 0.045
    p[P.hRoll] = Math.sin(c * 1.3) * 0.05
    arm(p, -1, 0.2 + 0.07 * Math.sin(c * 1.27), 1.14 + beat * 0.05, 0.31 + 0.04 * Math.sin(c * 2.1), 1, 0.8, -0.8, -0.6, 0.35 + beat * 0.2)
    if (!d.basket) arm(p, 1, 0.2 + 0.05 * Math.sin(c * 0.9 + 2), 1.09 + Math.max(0, Math.sin(c * 1.55)) * 0.08, 0.28, 1, 0.8, -0.8, -0.6, 0.3)
  } else {
    // Now and then a nod.
    const n = (c / 2.6) % 1
    p[P.hPitch] = 0.05 + (n < 0.22 ? Math.sin((n / 0.22) * TAU) * 0.09 : 0)
    p[P.hRoll] = 0.06 * Math.sin(c * 0.33 + d.manner * 5)
  }
}

/** The first moment with the player: a small bow, a hand to the chest or half raised, then plain listening. */
function greet(p: Pose, d: Doing): void {
  stand(p, d)
  p[P.hYaw] = Math.sin(d.clock * 0.5) * 0.05
  p[P.sYaw] = 0
  carry(p, d, true)
  const bow = Math.sin(soft(Math.min(1, d.t / 1.5)) * Math.PI)
  p[P.sPitch] += bow * (d.role === 'guard' ? 0.07 : 0.2)
  p[P.hPitch] += bow * 0.16
  if (d.role === 'merchant' || d.role === 'villager') {
    const up = soft((d.t - 0.2) / 0.5) * soft((3.4 - d.t) / 0.8)
    const o = P.aR, was = p.slice(o, o + 12)
    arm(p, -1, d.role === 'merchant' ? 0.3 : 0.03, d.role === 'merchant' ? 1.17 : 1.24, d.role === 'merchant' ? 0.33 : 0.17, 1, 0.9, -0.7, -0.5, d.role === 'merchant' ? 0.45 : 0)
    for (let i = 0; i < 12; i++) p[o + i] = mix(was[i], p[o + i], up)
  }
}

/** Minding the stall: showing the goods, offering, counting on the fingers, a hand on the table. */
function sell(p: Pose, d: Doing): void {
  stand(p, d)
  const round = d.clock / 4.4, n = Math.floor(round), u = round - n
  const pick = Math.floor(Math.abs(Math.sin(n * 7.13 + d.manner * 31)) * 4)
  const k = soft(u * 4.5) * soft((1 - u) * 4.5)
  carry(p, d, true)
  const rest = p.slice(P.aL, P.fL), q = p
  let head = 0, bend = 0, yaw = 0
  if (pick === 0) {
    // An open hand along the wares.
    const s = Math.sin((u - 0.2) * 5)
    arm(q, -1, 0.26 + s * 0.17, 1.07, 0.43, 0.4, 0.7, -0.8, -0.4, 0.5)
    head = 0.24
    bend = 0.15
    yaw = -s * 0.24 - 0.1
  } else if (pick === 1) {
    // Both hands out: what do you say?
    const b = Math.sin(u * 14) * 0.02
    arm(q, 1, 0.31, 1.15 + b, 0.31, 1, 0.9, -0.9, -0.4, 0.55)
    arm(q, -1, 0.31, 1.15 + b, 0.31, 1, 0.9, -0.9, -0.4, 0.55)
    head = -0.05
    bend = -0.02
  } else if (pick === 2) {
    // Counting it off on the fingers.
    const tap = Math.abs(Math.sin(u * 13))
    arm(q, 1, 0.07, 1.2, 0.28, 1, 0.9, -0.8, -0.4, 0.2)
    arm(q, -1, 0.045, 1.225 + tap * 0.045, 0.31, 1, 0.9, -0.5, -0.4, -0.3)
    head = 0.27
    bend = 0.05
  } else {
    // Leaning on the table, looking for custom.
    arm(q, 1, 0.3, 1.0, 0.44, 0, 0.9, 0.1, -0.7, 0.5)
    arm(q, -1, 0.2, 1.04, 0.42, 0.3, 0.8, -0.6, -0.5, 0.2)
    head = -0.08
    bend = 0.2
    yaw = Math.sin(u * 5) * 0.3
  }
  for (let i = 0; i < rest.length; i++) q[P.aL + i] = mix(rest[i], q[P.aL + i], k)
  q[P.sPitch] += bend * k
  q[P.hPitch] += head * k
  q[P.sYaw] = mix(q[P.sYaw], yaw * 0.5, k)
  q[P.hYaw] = mix(q[P.hYaw], yaw, k)
}

function hammer(p: Pose, d: Doing): void {
  stand(p, d)
  const b = d.t / SMITH.beat, n = Math.floor(b), u = b - n
  const stroke = n % SMITH.beats < SMITH.strokes
  // Up slowly, a breath at the top, down hard, and off the bar with a small bounce.
  let up: number
  if (u < SMITH.hit) up = u < 0.4 ? soft(u / 0.36) : 1 - Math.pow((u - 0.4) / (SMITH.hit - 0.4), 2.4)
  else up = Math.sin(Math.min(1, (u - SMITH.hit) / 0.26) * Math.PI) * 0.16
  const turnBar = stroke ? 0 : soft((n % SMITH.beats) + u - SMITH.strokes < 1 ? u * 2 : (1 - u) * 2)
  if (!stroke) up = 0.24 * turnBar
  const [bx, by, bz] = SMITH.bar
  // At the bar the handle lies level across to it; raised, it stands up and back over the shoulder.
  const ax = 0.2, az = Math.sqrt(1 - ax * ax)
  arm(p, -1, mix(-(bx - ax * SMITH.head), 0.27, up), mix(by + SMITH.face, 1.63, up), mix(bz - az * SMITH.head, 0.13, up) + Math.sin(up * Math.PI) * 0.1, 0, 0.75, -0.55, -0.6)
  hold(p, -1, mix(ax, 0.12, up), Math.sin(up * 1.95), Math.cos(up * 1.95) * az)
  // The tongs keep the bar on the anvil; between rounds it is lifted, turned and looked at.
  const lift = turnBar
  const gx = 0.2 + lift * 0.02, gy = 0.965 + lift * 0.19, gz = 0.34 + lift * 0.02
  arm(p, 1, gx, gy, gz, 0, 0.8, -0.4, -0.6)
  hold(p, 1, bx - gx, by - 0.012 + lift * 0.3 - gy, bz - gz - lift * 0.05)
  const down = 1 - up
  p[P.sPitch] = 0.2 + down * 0.1 - lift * 0.08
  p[P.pPitch] = 0.07
  p[P.pz] = -0.05
  p[P.sYaw] = mix(0.06, -0.24, up)
  p[P.sRoll] = up * 0.04
  p[P.py] = -0.035 - (stroke ? down * 0.014 : 0)
  p[P.px] = 0
  p[P.pRoll] = 0
  p[P.pYaw] = 0
  p[P.hPitch] = 0.2
  p[P.hYaw] = lift * 0.15
  p[P.hRoll] = -lift * 0.1
  foot(p, 1, 0.15, 0.13, 0.15)
  foot(p, -1, 0.16, -0.14, 0.5)
}

/** One shape of the drill: feet (x, z, yaw), hips, trunk, fists. */
interface Shape {
  l: readonly [number, number, number]
  r: readonly [number, number, number]
  low: number
  pz: number
  yaw: number
  twist: number
  fl: readonly [number, number, number]
  fr: readonly [number, number, number]
}
const HIP: readonly [number, number, number] = [0.13, 1.06, 0.09]
const READY: Shape = { l: [0.25, 0, 0.45], r: [0.25, 0, 0.45], low: 0.13, pz: 0, yaw: 0, twist: 0, fl: HIP, fr: HIP }
const DRILL: readonly Shape[] = [
  READY,
  // straight punches from the hip, right and left
  { ...READY, twist: 0.42, fr: [0.02, 1.32, 0.52] },
  { ...READY, twist: -0.42, fl: [0.02, 1.32, 0.52] },
  // a step into a long stance with a rising guard
  { l: [0.12, 0.33, 0.05], r: [0.15, -0.36, 0.6], low: 0.17, pz: 0.05, yaw: -0.25, twist: -0.1, fl: [0.02, 1.62, 0.3], fr: HIP },
  // the reverse punch out of it
  { l: [0.12, 0.33, 0.05], r: [0.15, -0.36, 0.6], low: 0.19, pz: 0.07, yaw: 0.05, twist: 0.42, fl: HIP, fr: [0.0, 1.3, 0.55] },
  // back on the rear leg, open hands before the body
  { l: [0.08, 0.22, 0.0], r: [0.12, -0.2, 0.95], low: 0.18, pz: -0.12, yaw: -0.45, twist: 0.15, fl: [0.06, 1.3, 0.42], fr: [0.03, 1.1, 0.2] },
  // a low sweep of the arm
  { l: [0.12, 0.33, 0.05], r: [0.15, -0.36, 0.6], low: 0.19, pz: 0.04, yaw: -0.2, twist: 0, fl: [0.2, 0.93, 0.36], fr: HIP },
]
export const DRILL_BEAT = 1.15

function drill(p: Pose, d: Doing): void {
  stand(p, d)
  const b = d.t / DRILL_BEAT, n = Math.floor(b), u = b - n
  const from = n === 0 ? READY : DRILL[(n - 1) % DRILL.length], to = DRILL[n % DRILL.length]
  // Feet settle first, then the hips, then the hand snaps out: a move, and a held shape.
  const f = soft(u / 0.38), h = soft((u - 0.06) / 0.4), a = Math.min(1, Math.max(0, (u - 0.16) / 0.26)), s = 1 - Math.pow(1 - a, 3)
  const breath = Math.sin(d.clock * 2.2) * 0.004
  const put = (side: 1 | -1, x: Shape['l'], y: Shape['l']): void => {
    const far = Math.hypot(x[0] - y[0], x[1] - y[1])
    foot(p, side, mix(x[0], y[0], f), mix(x[1], y[1], f), mix(x[2], y[2], f), Math.sin(f * Math.PI) * Math.min(0.06, far * 0.2))
  }
  put(1, from.l, to.l)
  put(-1, from.r, to.r)
  p[P.px] = 0
  p[P.pRoll] = 0
  p[P.sRoll] = 0
  p[P.py] = -mix(from.low, to.low, h) + breath
  p[P.pz] = mix(from.pz, to.pz, h)
  p[P.pYaw] = mix(from.yaw, to.yaw, h)
  p[P.sYaw] = mix(from.twist, to.twist, s)
  p[P.hYaw] = -p[P.pYaw] - p[P.sYaw]
  p[P.sPitch] = 0.05
  p[P.hPitch] = 0
  const fist = (side: 1 | -1, x: Shape['l'], y: Shape['l']): void => {
    const z = mix(x[2], y[2], s)
    // At the hip the elbow is behind, out in front it is below. The hip's fist goes with the trunk; a thrown one does not.
    const drop = p[P.py] * 0.92
    arm(p, side, mix(x[0], y[0], s), mix(x[1], y[1], s) + drop, z + p[P.pz], soft((0.34 - z) / 0.2), 0.45, -0.75, -0.7)
    const q = side === 1 ? P.aL : P.aR
    if (p[q + ARM.follow] > 0) {
      p[q + ARM.y] -= drop * p[q + ARM.follow]
      p[q + ARM.z] -= p[P.pz] * p[q + ARM.follow]
    }
  }
  fist(1, from.fl, to.fl)
  fist(-1, from.fr, to.fr)
}

export interface Going {
  state: 'idle' | 'walk' | 'work' | 'converse'
  attending: boolean
  speed: number
  walked: number
  /** which way the ground goes by, in the body's own space */
  along: number
  across: number
}

const other = new Float64Array(P.fR + 5)

/** The pose of somebody now. Walking comes in by the speed over the ground, whatever they are at. */
export function poseOf(p: Pose, d: Doing, g: Going): void {
  if (g.attending) greet(p, d)
  else if (g.state === 'work' && d.role === 'merchant') sell(p, d)
  else if (g.state === 'work' && d.role === 'smith') hammer(p, d)
  else if (g.state === 'work' && d.role === 'recruit') drill(p, d)
  else if (g.state === 'converse') converse(p, d)
  else {
    stand(p, d)
    carry(p, d, true)
  }
  const w = soft((g.speed - 0.04) / 0.3)
  if (w <= 0) return
  walk(other, d, g.walked, g.speed, g.along, g.across)
  for (let i = 0; i < p.length; i++) p[i] = mix(p[i], other[i], w)
}
