// How a soldier of the walls stands, runs, strikes and falls (pure), on the townsfolk's skeleton: places for hands and feet
// over time, solved into bone turns by its `RigSolver`. Left is +x, forward +z.
import { WALK, step } from '../../bases/city-details/living-citizens/poses.ts'
import { ARM, FOOT, P, newPose, type Pose } from '../../bases/city-details/living-citizens/rig.ts'
import type { SoldierRole } from '../../bases/city-expansion/wall-defense/index.ts'

const TAU = Math.PI * 2
const mix = (a: number, b: number, k: number): number => a + (b - a) * k
const clamp = (k: number): number => Math.max(0, Math.min(1, k))
export const soft = (k: number): number => {
  const t = clamp(k)
  return t * t * (3 - 2 * t)
}
/** 0 before `from`, 1 after `to` */
const over = (t: number, from: number, to: number): number => soft((t - from) / (to - from))

export const RUN = {
  /** metres for two steps, and the share of it a foot is down: between two of them nobody touches the ground */
  stride: 2.35, duty: 0.35,
  /** where a foot comes down ahead of the hip (m) */
  ahead: 0.31,
  /** m/s: a walk below the first, a run above the second */
  from: 1.5, full: 2.5,
} as const
/** Seconds of a bow's shot: let go, a hand to the quiver, the arrow on the string, drawn. */
export const SHOT = { loose: 0.14, quiver: 0.55, nock: 0.95, draw: 1.75 } as const
/** Seconds after the last blow until arms are lowered. */
export const EASE = 4.5
/** Seconds of a fall: the knees give, then the ground. */
export const FALL = { knees: 0.32, ground: 0.8 } as const

export type Stance = 'ease' | 'ready' | 'shield' | 'gunner'

export interface Doing {
  role: SoldierRole
  stance: Stance
  /** a clock that runs on, and one person's own manner 0..1 */
  clock: number
  manner: number
  /** seconds since the last blow, and since they were last struck */
  since: number
  hurt: number
  /** m/s over the ground, metres run, and the way it goes by in the body's own space */
  speed: number
  stride: number
  along: number
  across: number
}

/** What an archer's right hand does: 1 while it holds the string, with an arrow on it; else 0. */
export interface Bow { pull: number }

function arm(p: Pose, side: 1 | -1, x: number, y: number, z: number, follow: number, ex: number, ey: number, ez: number, wrist = 0): void {
  const o = side === 1 ? P.aL : P.aR
  p[o] = x * side
  p[o + ARM.y] = y
  p[o + ARM.z] = z
  p[o + ARM.follow] = follow
  p[o + ARM.ex] = ex * side
  p[o + ARM.ey] = ey
  p[o + ARM.ez] = ez
  p[o + ARM.wrist] = wrist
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
const add = (p: Pose, i: number, x: number): void => void (p[i] += x)

/** Trunk and legs of somebody standing; `low`: how far the knees are bent (m), `wide`: one foot ahead of the other. */
function stand(p: Pose, d: Doing, low: number, wide: number): void {
  p.fill(0)
  const c = d.clock, breath = Math.sin(c * TAU * (d.since < EASE ? 0.42 : 0.26) + d.manner * 6)
  const shift = Math.sin(c * 0.37 + d.manner * 9) * 0.5 + Math.sin(c * 0.151 + d.manner * 4) * 0.5
  const loose = 1 - Math.min(1, wide * 3)
  p[P.px] = shift * mix(0.012, 0.03, loose)
  p[P.py] = -0.018 - low + breath * 0.003
  p[P.pRoll] = -shift * 0.03 * loose
  p[P.sRoll] = shift * 0.04 * loose
  p[P.sPitch] = 0.02 + breath * 0.012 + low * 0.5
  p[P.hPitch] = -low * 0.35 - breath * 0.008
  p[P.hYaw] = Math.sin(c * 0.29 + d.manner * 40) * 0.35 * loose
  foot(p, 1, 0.115 + wide * 0.12, wide, 0.16)
  foot(p, -1, 0.115 + wide * 0.16, -wide, 0.16 + wide * 1.7)
}

/** Shield before the body, spear planted; then level, and out with the hips behind it. */
function guard(p: Pose, d: Doing): void {
  const shut = d.stance === 'shield', ready = shut || d.stance === 'ready'
  stand(p, d, shut ? 0.15 : ready ? 0.07 : 0, ready ? 0.2 : 0.02)
  if (!ready) {
    arm(p, -1, 0.34, 1.13, 0.16, 0, 0.75, -0.5, -0.7)
    hold(p, -1, -0.02, 1, 0.02)
    arm(p, 1, 0.27, 0.97, 0.2, 0.7, 0.8, 0, -0.6)
    hold(p, 1, 0.05, 1, 0.12)
    return
  }
  // out at once, back slowly
  const out = d.since < 0.09 ? soft(d.since / 0.09) : 1 - over(d.since, 0.12, 0.55)
  p[P.pYaw] = -0.16 + out * 0.22
  p[P.sYaw] = -0.2 + out * 0.5
  p[P.hYaw] = -p[P.pYaw] - p[P.sYaw]
  add(p, P.sPitch, out * 0.12)
  p[P.pz] = 0.02 + out * 0.09
  const y = shut ? 1.22 : 1.04, dip = p[P.py] * 0.7
  arm(p, -1, mix(0.29, 0.2, out), y + dip + out * 0.13, mix(-0.02, 0.44, out), 0, 0.7, 0.05, -0.9)
  hold(p, -1, 0.04, shut ? 0.02 : 0.1 - out * 0.06, 1)
  arm(p, 1, 0.13, (shut ? 1.18 : 1.13) + dip, 0.37 - out * 0.07, 0, 0.8, -0.5, -0.4)
  hold(p, 1, -0.04, 1, 0.06)
}

/** Side on to the mark, the string to the jaw. Fills `b`. */
function archer(p: Pose, d: Doing, b: Bow): void {
  if (d.stance !== 'ready') {
    stand(p, d, 0, 0.03)
    arm(p, 1, 0.29, 0.95, 0.1, 0.8, 0.6, -0.1, -1)
    hold(p, 1, 0.1, 0.72, 0.7)
    arm(p, -1, 0.2, 1.02, 0.1, 1, 1, 0, -0.7, -0.4)
    b.pull = 0
    return
  }
  stand(p, d, 0.035, 0.2)
  foot(p, 1, 0.05, 0.21, -0.45)
  foot(p, -1, 0.05, -0.23, 0.95)
  p[P.pYaw] = -0.8
  p[P.sYaw] = -0.5
  p[P.hYaw] = 1.2
  const t = d.since, S = SHOT
  const loose = over(t, 0, S.loose), reach = over(t, S.loose, S.quiver), nock = over(t, S.quiver, S.nock), draw = over(t, S.nock + 0.1, S.draw)
  // the bow sinks a little while the hand is away
  const rest = reach * (1 - draw)
  const x = -0.09, y = 1.47 - rest * 0.2, z = 0.6 - rest * 0.08
  arm(p, 1, x, y, z, 0, 0.7, -0.7, 0.1)
  hold(p, 1, -rest * 0.3, 1, rest * 0.12)
  const string = z - 0.24
  // let go: the hand springs back past the jaw; then over the shoulder, to the string, and to the jaw again
  let hx = 0.1, hy = 1.49, hz = 0.0 - loose * 0.1
  hx = mix(hx, 0.17, reach); hy = mix(hy, 1.6, reach); hz = mix(hz, -0.17, reach)
  hx = mix(hx, 0.09, nock); hy = mix(hy, y + 0.01, nock); hz = mix(hz, string, nock)
  hx = mix(hx, 0.1, draw); hy = mix(hy, 1.49, draw); hz = mix(hz, 0.0, draw)
  arm(p, -1, hx, hy, hz, 0, 1, 0.12, -0.8)
  hold(p, -1, -0.1, 1, 0.15)
  p[P.sPitch] += draw * -0.03
  b.pull = nock > 0.98 ? 1 : 0
}

/** A staff at the side; raised, and the other hand thrown out, as the blow leaves. */
function caster(p: Pose, d: Doing): void {
  const ready = d.stance === 'ready', t = d.since
  stand(p, d, ready ? 0.05 : 0, ready ? 0.15 : 0.02)
  const out = t < 0.12 ? soft(t / 0.12) : 1 - over(t, 0.4, 1)
  // (gathered again before the next)
  const up = ready ? Math.max(out, over(t, 2.4, 3.9) * 0.45) : 0
  arm(p, -1, mix(0.33, 0.26, up), mix(1.14, 1.4, up), mix(0.17, 0.3, up), 0, 0.75, -0.5, -0.7)
  hold(p, -1, -0.03, 1, mix(0.03, 0.4, out * up))
  if (ready) arm(p, 1, mix(0.19, 0.08, out), mix(1.1, 1.4, Math.max(up, out)), mix(0.24, 0.52, out), 0, 0.9, -0.6, -0.4, 0.5 + out * 0.8)
  else arm(p, 1, 0.13, 1.03, 0.16, 1, 1, 0, -0.75, -0.4)
  p[P.sYaw] = out * -0.3 * up
  p[P.pz] = out * up * 0.06
}

function gunner(p: Pose, d: Doing): void {
  stand(p, d, 0.07, 0.14)
  const push = Math.sin(d.clock * 1.7 + d.manner * 6)
  add(p, P.sPitch, 0.24 + push * 0.03)
  add(p, P.hPitch, -0.2)
  for (const side of [1, -1] as const) {
    arm(p, side, 0.27, 1.0 + push * side * 0.03, 0.44, 0, 0.8, -0.3, -0.5)
    hold(p, side, side * 0.5, 0.3, 1)
  }
}

/** One foot of a run: down, off the toes, heel up behind, knee through. [forward, up, pitch] of the ankle. */
export function stridden(phase: number): [number, number, number] {
  const f = phase - Math.floor(phase), travel = RUN.stride * RUN.duty
  const down = (s: number): [number, number, number] => {
    const z = RUN.ahead - travel * s
    if (s < 0.45) return [z, 0.085, -0.12 * (1 - s / 0.45)]
    const t = 1.0 * Math.pow((s - 0.45) / 0.55, 1.3)
    // (about the ball of the foot, which stays where it is)
    return [z + 0.12 - 0.12 * Math.cos(t) + 0.065 * Math.sin(t), 0.02 + 0.12 * Math.sin(t) + 0.065 * Math.cos(t), t]
  }
  if (f < RUN.duty) return down(f / RUN.duty)
  const s = (f - RUN.duty) / (1 - RUN.duty), a = down(1), b = down(0)
  const lift = Math.sin(Math.pow(s, 0.8) * Math.PI)
  return [mix(a[0], b[0], soft(s)), mix(a[1], b[1], s) + lift * 0.27, mix(a[2], b[2], soft(s * 1.1)) + lift * 0.35]
}

/** Legs and trunk going somewhere, and arms with what they carry. */
function go(p: Pose, d: Doing, k: number): void {
  p.fill(0)
  const run = soft((d.speed - RUN.from) / (RUN.full - RUN.from))
  const pace = Math.max(0.35, Math.min(1.08, 0.3 + d.speed * 0.62))
  const wp = d.stride / (WALK.stride * pace), rp = d.stride / RUN.stride
  const feet = (off: number): [number, number, number] => {
    if (run <= 0) return step(wp + off, pace)
    const r = stridden(rp + off)
    if (run >= 1) return r
    const w = step(wp + off, pace)
    return [mix(w[0], r[0], run), mix(w[1], r[1], run), mix(w[2], r[2], run)]
  }
  const l = feet(0), r = feet(0.5), narrow = mix(0.075, 0.06, run)
  foot(p, 1, narrow + l[0] * d.across, l[0] * d.along, 0.08, l[1] - 0.085, l[2] * d.along)
  foot(p, -1, narrow - r[0] * d.across, r[0] * d.along, 0.08, r[1] - 0.085, r[2] * d.along)
  const a = (run > 0.5 ? rp : wp) * TAU
  // lowest over the foot that is down
  p[P.py] = mix(-0.036 - 0.013 * pace * Math.cos(a * 2 - 0.4), -0.075 - 0.03 * Math.cos(a * 2 - RUN.duty * TAU), run)
  p[P.px] = 0.016 * Math.sin(a - 0.35)
  p[P.pYaw] = -mix(0.09, 0.13, run) * Math.cos(a) * d.along
  p[P.pRoll] = -0.035 * Math.sin(a - 0.2)
  p[P.sYaw] = mix(0.15, 0.2, run) * Math.cos(a) * d.along
  p[P.sRoll] = 0.03 * Math.sin(a - 0.2)
  p[P.pPitch] = mix(0.025, 0.1, run) * d.along
  p[P.sPitch] = mix(0.045, 0.16, run) * d.along
  p[P.hPitch] = -mix(0.02, 0.17, run) * d.along
  p[P.hYaw] = -(p[P.pYaw] + p[P.sYaw])
  const swing = Math.cos(a) * k, bob = Math.sin(a * 2) * 0.012 * run
  if (d.role === 'guard') {
    // the spear level at the hip, the shield before the chest
    arm(p, -1, 0.31, mix(1.12, 1.0, run) + bob, mix(0.14, 0.02, run) + swing * 0.07, 0.4, 0.75, -0.1, -0.9)
    hold(p, -1, -0.03, mix(1, 0.24, run), mix(0.1, 1, run))
    arm(p, 1, 0.2, mix(1.05, 1.1, run) - bob, mix(0.26, 0.31, run) - swing * 0.05, 0.5, 0.9, -0.4, -0.5)
    hold(p, 1, 0, 1, 0.12)
  } else if (d.role === 'archer') {
    arm(p, 1, 0.29, mix(0.96, 1.02, run) + bob, 0.12 - swing * 0.14, 0.6, 0.6, -0.1, -1)
    hold(p, 1, 0.12, 0.5, 1)
    arm(p, -1, 0.24, mix(0.95, 1.1, run) + Math.max(0, swing) * 0.1, 0.1 + swing * mix(0.18, 0.24, run), 0.6, 0.5, -0.1, -1)
    hold(p, -1, 0.1, 0.2, 1)
  } else {
    // the staff carried aslant
    arm(p, -1, 0.29, mix(1.16, 1.08, run) + bob, 0.16 + swing * 0.09, 0.4, 0.75, -0.3, -0.8)
    hold(p, -1, 0.05, 1, mix(0.12, 0.55, run))
    arm(p, 1, 0.23, mix(0.97, 1.1, run) + Math.max(0, -swing) * 0.1, 0.1 - swing * mix(0.18, 0.24, run), 0.6, 0.5, -0.1, -1)
    hold(p, 1, 0.1, 0.2, 1)
  }
}

const going = newPose()
/** The living. `b` gets what the string does. */
export function poseSoldier(p: Pose, d: Doing, b: Bow): void {
  b.pull = 0
  if (d.stance === 'gunner') gunner(p, d)
  else if (d.role === 'guard') guard(p, d)
  else if (d.role === 'archer') archer(p, d, b)
  else caster(p, d)
  const w = soft((d.speed - 0.05) / 0.55)
  if (w > 0) {
    go(going, d, w)
    for (let i = 0; i < p.length; i++) p[i] = mix(p[i], going[i], w)
    if (w > 0.4) b.pull = 0
  }
  if (d.hurt < 0.4) {
    const k = Math.sin(Math.min(1, d.hurt / 0.4) ** 0.6 * Math.PI)
    add(p, P.sPitch, -0.2 * k)
    add(p, P.hPitch, 0.24 * k)
    add(p, P.sYaw, (d.manner - 0.5) * 0.6 * k)
    add(p, P.py, -0.03 * k)
  }
}

const lying = newPose(), buckled = newPose()
/** Falls from `was`, `t` seconds ago, on the back or on the face. */
export function poseFallen(p: Pose, was: Pose, t: number, manner: number): void {
  const back = manner < 0.6, s = back ? -1 : 1, aside = (manner * 7) % 1 - 0.5
  buckled.set(was)
  buckled[P.py] = -0.4
  buckled[P.pPitch] = s * 0.25
  buckled[P.sPitch] = back ? -0.1 : 0.45
  buckled[P.hPitch] = 0.35
  buckled[P.pz] = s * 0.12
  foot(buckled, 1, 0.13, back ? 0.2 : -0.12, 0.2, back ? 0 : 0.05, back ? 0 : 0.7)
  foot(buckled, -1, 0.15, back ? 0.08 : -0.32, 0.4, back ? 0 : 0.05, back ? 0 : 0.9)
  lying.fill(0)
  lying[P.py] = -0.815
  lying[P.pPitch] = s * 1.5
  lying[P.pRoll] = aside * 0.2
  lying[P.pz] = s * 0.3
  lying[P.hYaw] = aside * 1.6
  lying[P.hPitch] = back ? 0.05 : -0.2
  // (toes up on the back, down on the face; one knee drawn up)
  foot(lying, 1, 0.16, back ? 0.52 : -0.52, 0.3, 0.02, back ? -1.25 : 1.35)
  foot(lying, -1, 0.24, back ? 0.36 : -0.44, 0.7, back ? 0 : 0.02, back ? -0.35 : 1.35)
  arm(lying, 1, 0.5, back ? 1.2 : 1.55, back ? -0.08 : 0.1, 1, 0.5, 0.2, back ? -0.5 : 0.2)
  arm(lying, -1, 0.44, back ? 1.02 : 1.15, back ? -0.08 : 0.1, 1, 0.6, 0.2, back ? -0.5 : 0.2)
  hold(lying, 1, 0.5, 0.04, 1)
  hold(lying, -1, 0.35, 0.03, 1)
  const a = soft(t / FALL.knees)
  const down = clamp((t - FALL.knees * 0.6) / (FALL.ground - FALL.knees * 0.6)), c = down * down
  // (a small rebound off the ground)
  const bump = t > FALL.ground && t < FALL.ground + 0.22 ? Math.sin(((t - FALL.ground) / 0.22) * Math.PI) * 0.03 : 0
  for (let i = 0; i < p.length; i++) p[i] = mix(mix(was[i], buckled[i], a), lying[i], c)
  p[P.py] += bump
}
