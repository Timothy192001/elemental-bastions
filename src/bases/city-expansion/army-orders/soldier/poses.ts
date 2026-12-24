// How a soldier stands, marches and fights in rank (pure): places for hands and feet over time, into one `Pose`.
import { footfall, fullness, running, soft } from './gait.ts'
import { ARM, FOOT, newPose, P, type Pose } from './rig.ts'
import type { Stance } from '../sim.ts'

const TAU = Math.PI * 2
const mix = (a: number, b: number, k: number): number => a + (b - a) * k

export interface Doing {
  stance: Stance
  clock: number
  /** 0..1, one person's own manner */
  manner: number
  /** m/s, and which way the ground goes by in the body's own space */
  speed: number
  along: number
  across: number
  phase: number
  slope: number
  turnRate: number
  thrust: number
  /** talking: gives the words a little nod and hand */
  speaking: boolean
  shield: boolean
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

/** The shield's hand; `turned` swings its face out to the side. */
function shield(p: Pose, x: number, y: number, z: number, lean = 0, follow = 0.6): void {
  arm(p, 1, x, y, z, follow, 0.75, -0.75, -0.4)
  hold(p, 1, 0, 1, lean)
}

/** Weapon and shield while standing. The long weapon's foot is on the ground wherever it is carried upright. */
function arms(p: Pose, d: Doing): void {
  const upright = (x: number, z: number): void => {
    arm(p, -1, x, 1.15, z, 0, 0.75, -0.5, -0.7)
    hold(p, -1, 0.01, 1, 0)
  }
  switch (d.stance) {
    case 'guard':
      arm(p, -1, 0.34, 1.17, 0.12, 0.2, 0.7, -0.5, -0.8)
      hold(p, -1, 0.02, 1, 0.3)
      if (d.shield) shield(p, 0.1, 1.16, 0.43)
      break
    case 'charge':
      // Under the arm, point low and forward.
      arm(p, -1, 0.27, 1.05, 0.1, 0.5, 0.5, 0.1, -1)
      hold(p, -1, 0.1, 0.1, 1)
      if (d.shield) shield(p, 0.12, 1.16, 0.43, 0.12)
      break
    case 'lock': {
      // Overhand above the shield's rim; a thrust goes out quickly and comes back slowly.
      const u = d.thrust, jab = u <= 0 ? 0 : u < 0.2 ? -0.35 * soft(u / 0.2) : u < 0.34 ? mix(-0.35, 1, soft((u - 0.2) / 0.14)) : soft(1 - (u - 0.34) / 0.45)
      arm(p, -1, 0.3 - Math.max(0, jab) * 0.04, 1.5, 0.12 + jab * 0.27, 0.35, 0.95, -0.25, -0.6)
      hold(p, -1, 0.05, -0.1, 1)
      if (d.shield) shield(p, 0.07, 1.12, 0.41)
      break
    }
    case 'brace':
      // Behind the first rank: spears slanted over their shoulders.
      arm(p, -1, 0.3, 1.2, 0.2, 0.3, 0.7, -0.5, -0.8)
      hold(p, -1, 0.03, 0.82, 0.57)
      if (d.shield) shield(p, 0.1, 1.14, 0.42)
      break
    case 'attention':
      upright(0.33, 0.13)
      if (d.shield) shield(p, 0.17, 1.03, 0.29, 0, 1)
      break
    default:
      upright(0.36, 0.15)
      if (d.shield) shield(p, 0.27, 0.93, 0.13, 0.06, 1)
  }
  if (d.shield) return
  // The captain's free hand.
  if (d.stance === 'point') arm(p, 1, 0.1, 1.45 + Math.sin(d.clock * 2.4) * 0.01, 0.5, 0.2, 0.7, -0.7, -0.2, 0.12)
  else if (d.stance === 'salute') arm(p, 1, 0.01, 1.3, 0.175, 1, 1, -0.35, -0.3, 0.15)
  else if (d.speaking) {
    const b = Math.sin(d.clock * 3.1) * 0.6 + Math.sin(d.clock * 1.9 + 1) * 0.4
    arm(p, 1, 0.22 + 0.05 * Math.sin(d.clock * 1.27), 1.14 + b * 0.05, 0.3, 1, 0.8, -0.8, -0.6, 0.3)
  } else if (d.stance === 'attention') arm(p, 1, 0.235, 0.9, 0.03, 1, 0.5, -0.1, -1, -0.05)
  else arm(p, 1, 0.19, 1.04, 0.09, 1, 1, -0.1, -0.55, -0.5)
}

/** Weight on one leg and then the other when at ease; squared off at attention; low and braced in a fighting stance. */
function stand(p: Pose, d: Doing): void {
  p.fill(0)
  const c = d.clock, low = d.stance === 'guard' || d.stance === 'charge' || d.stance === 'lock' || d.stance === 'brace'
  const loose = d.stance === 'ease' || d.stance === 'watch' ? 1 : 0.12
  const shift = (Math.sin(c * 0.37 + d.manner * 9) * 0.5 + Math.sin(c * 0.151 + d.manner * 4) * 0.5) * loose
  const breath = Math.sin(c * TAU * (low ? 0.36 : 0.26) + d.manner * 6)
  p[P.px] = shift * 0.032
  p[P.py] = -0.014 - Math.abs(shift) * 0.006
  p[P.pRoll] = -shift * 0.035
  p[P.sRoll] = shift * 0.045
  p[P.pYaw] = shift * 0.05
  p[P.sPitch] = 0.015 + breath * 0.012
  p[P.hPitch] = 0.02 - breath * 0.01
  // Glances: held a while, then on to the next thing. A lookout searches from side to side.
  const look = (k: number): number => Math.sin(k * 12.9898 + d.manner * 78.233) * 0.5
  const g = c / (d.stance === 'watch' ? 2.6 : 3.7) + d.manner, a = Math.floor(g), e = soft((g - a) * 5)
  p[P.hYaw] = mix(look(a), look(a + 1), e) * (d.stance === 'watch' ? 1.7 : loose * 0.9)
  p[P.sYaw] = p[P.hYaw] * 0.2
  if (low) {
    // Left foot and shield forward, half turned behind it.
    const deep = d.stance === 'charge' ? 0.13 : d.stance === 'lock' ? 0.105 : 0.07
    foot(p, 1, 0.12, 0.2 + deep * 0.6, 0.08)
    foot(p, -1, 0.15, -0.19 - deep * 0.8, 0.6)
    p[P.py] = -deep + breath * 0.003
    p[P.pYaw] = -0.22
    p[P.sYaw] = -0.02
    p[P.hYaw] = 0.22
    p[P.pPitch] = 0.05
    p[P.sPitch] = (d.stance === 'charge' ? 0.2 : 0.1) + breath * 0.01
    p[P.hPitch] = -0.08
    const u = d.thrust
    if (u > 0) {
      const t = u < 0.2 ? -0.3 * soft(u / 0.2) : u < 0.34 ? mix(-0.3, 1, soft((u - 0.2) / 0.14)) : soft(1 - (u - 0.34) / 0.45)
      p[P.sYaw] += t * 0.24
      p[P.hYaw] -= t * 0.24
      p[P.pz] = t * 0.05
    }
  } else if (d.stance === 'attention' || d.stance === 'salute') {
    foot(p, 1, 0.088, 0, 0.3)
    foot(p, -1, 0.088, 0, 0.3)
    p[P.py] = -0.008
    p[P.sPitch] = -0.02 + breath * 0.01
  } else {
    const side = d.manner < 0.5 ? 1 : -1
    foot(p, 1, 0.13, side * 0.03, 0.22)
    foot(p, -1, 0.13, -side * 0.03, 0.22)
  }
  arms(p, d)
  if (d.speaking) {
    const b = Math.sin(c * 3.1) * 0.6 + Math.sin(c * 1.9 + 1) * 0.4
    p[P.hPitch] += b * 0.045
    p[P.hRoll] = Math.sin(c * 1.3) * 0.05
  }
  // Turning on the spot: the feet lift in turn instead of spinning.
  const t = soft((Math.abs(d.turnRate) - 0.3) / 1.2) * (1 - soft(d.speed / 0.3))
  if (t > 0) for (const s of [1, -1] as const) {
    const o = s === 1 ? P.fL : P.fR
    p[o + FOOT.y] += Math.max(0, Math.sin(c * 11 + (s === 1 ? 0 : Math.PI))) * 0.055 * t
  }
}

/** Marching and running, arms by the stance. */
function walk(p: Pose, d: Doing): void {
  p.fill(0)
  const r = running(d.speed), k = mix(fullness(d.speed), 1, r), a = d.phase * TAU
  const low = d.stance === 'guard' || d.stance === 'charge' || d.stance === 'lock' || d.stance === 'brace' ? 1 : 0
  for (const s of [1, -1] as const) {
    const [z, y, pitch] = footfall(d.phase + (s === 1 ? 0 : 0.5), d.speed)
    foot(p, s, mix(0.078, 0.055, r) + low * 0.02 + z * d.across * s, z * d.along, 0.09, y - 0.085 + Math.max(-0.4, Math.min(0.4, z * d.along * d.slope)), pitch * d.along)
  }
  p[P.py] = -0.036 - low * 0.035 - 0.013 * k * Math.cos(a * 2 - 0.4) * (1 - r) - r * (0.075 + 0.03 * Math.cos(a * 2 - 1.1)) - Math.min(0.07, Math.abs(d.slope) * 0.09)
  p[P.px] = 0.022 * Math.sin(a - 0.35) * (1 - r * 0.5)
  p[P.pYaw] = -0.09 * k * Math.cos(a) * d.along
  p[P.pRoll] = -0.035 * k * Math.sin(a - 0.2)
  p[P.sYaw] = 0.13 * k * Math.cos(a) * d.along
  p[P.sRoll] = 0.03 * k * Math.sin(a - 0.2)
  p[P.pPitch] = 0.025 + r * 0.09
  p[P.sPitch] = 0.04 * k + r * 0.1 + low * 0.08 + Math.max(0, d.slope) * 0.18
  p[P.hYaw] = -0.05 * k * Math.cos(a) + (low ? 0 : Math.sin(d.clock * 0.31 + d.manner * 7) * 0.2)
  p[P.hPitch] = -0.03 - r * 0.14 - low * 0.05
  if (low) {
    arms(p, d)
    return
  }
  const beat = Math.cos(a - 0.15)
  // The weapon sloped a little forward, clear of the ground; at a run it is carried low at the trail.
  arm(p, -1, 0.35, mix(1.22, 1.0, r), 0.16 + beat * mix(0.035, 0.09, r), 0.3, 0.75, -0.4, -0.8)
  hold(p, -1, 0.05, mix(1, 0.45, r), mix(0.07, 0.9, r))
  if (d.shield) shield(p, mix(0.25, 0.2, r), mix(1.0, 1.08, r) + Math.sin(a * 2) * 0.008, mix(0.17, 0.27, r) - beat * mix(0.04, 0.06, r), 0.04, 1)
  else {
    const f = Math.max(0, -beat)
    arm(p, 1, 0.25 - f * 0.04, mix(0.935, 1.04, r) + f * mix(0.085, 0.14, r), 0.06 - beat * 0.2 * k + r * 0.1, 0.6, 0.4, -0.15, -1, -0.1)
  }
}

const other = newPose()

export function poseSoldier(p: Pose, d: Doing): void {
  stand(p, d)
  const w = soft((d.speed - 0.04) / 0.3)
  if (w <= 0) return
  walk(other, d)
  for (let i = 0; i < p.length; i++) p[i] = mix(p[i], other[i], w)
}
