// How a turret's crew stands, works and falls (pure): the places of hands and feet that the siege's own crew poses give
// (`turrets-visuals/rules.ts`), put on the townsfolk's skeleton. Turret frame: +z is where it shoots, y up from the platform.
import { ARM, FOOT, GRIP, P, type Pose } from '../../bases/city-details/living-citizens/rig.ts'
import type { CitizenRole } from '../../bases/city-details/living-citizens/types.ts'
import type { FactionId } from '../../bases/core/index.ts'
import type { CrewPose } from '../../bases/siege/turrets-visuals/rules.ts'
import type { Detail, Quality } from '../realistic-ai-characters/rules.ts'

/** Two to a machine: who loads it, and who works its wheel (`hero-grade-npcs/wardrobe.ts`). */
export const TRADES: Readonly<Record<FactionId, readonly [CitizenRole, CitizenRole]>> = {
  // a hide apron before the fire, battle gear at the wheel
  flame: ['smith', 'recruit'],
  stone: ['recruit', 'smith'],
  // robes, for they move the water with their hands
  tide: ['villager', 'villager'],
  gale: ['recruit', 'villager'],
}
export const PER_TURRET = 2
/** Hands that move the water are raised no more than a little over this (m). */
const LIFT = 1.22

/** Who gets how many triangles (`bandOf`): a crew is few, and most of it stands on the wall, a road's length away. */
export const DETAIL: Readonly<Record<Quality, Detail>> = {
  low: { most: [2, 4], reach: [6, 14], every: [1, 2, 4], shadows: [true, false, false] },
  medium: { most: [2, 6], reach: [9, 22], every: [1, 1, 3], shadows: [true, true, false] },
  high: { most: [4, 10], reach: [12, 30], every: [1, 1, 2], shadows: [true, true, true] },
}

export const FALL = {
  /** s until the platform takes them, and how fast it does (m/s) */
  lie: 5, sink: 0.42,
  /** s in which they are turned, so that they fall along the parapet and not over it */
  turn: 0.55,
  /** s after the fall began in which they are still posed */
  posed: 1.6,
  /** s until nobody is left to be drawn */
  gone: 7,
} as const

const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x)
/** An angle brought into -pi .. pi. */
export const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

export interface Look { yaw: number; pitch: number }
/**
 * Where the head goes: down to the hands while there is work, out over the field when the machine stands loaded, and there
 * slowly from side to side (`turn`: how far round, 0 .. 2 pi). `manner` 0..1 is each person's own.
 */
export function lookOf(w: CrewPose, loaded: boolean, turn: number, manner: number, out: Look): Look {
  if (loaded) {
    out.yaw = clamp(-wrap(w.yaw) + 0.3 * Math.sin(turn + manner * 40) + 0.12 * Math.sin(turn * 3 + manner * 11), -1.05, 1.05)
    out.pitch = 0.1 + 0.05 * Math.sin(turn * 2 + manner * 23) - w.lean
  } else {
    const h = w.hands, x = (h[0] + h[3]) / 2, y = (h[1] + h[4]) / 2, z = (h[2] + h[5]) / 2
    // (hands lifted over the head are followed half the way, not stared at)
    out.yaw = clamp(Math.atan2(x, Math.max(0.2, z)), -0.5, 0.5)
    out.pitch = clamp(Math.atan2(1.55 - w.crouch - y, Math.max(0.3, z)) * 0.55, -0.3, 0.5) - w.lean * 0.4
  }
  return out
}

/**
 * The pose of one of them. (All are of one height: hands belong on the machine.)
 * `works`: hands round a handle (1), round something carried (0), or open, commanding the water (-1).
 */
export function pose(p: Pose, w: CrewPose, look: Look, works: number): Pose {
  p.fill(0)
  p[P.py] = -w.crouch - 0.02
  // (the hips go back as the chest comes forward)
  p[P.pz] = -Math.sin(w.lean) * 0.16
  p[P.pPitch] = w.lean * 0.4
  p[P.sPitch] = w.lean * 0.6
  p[P.hYaw] = look.yaw * 0.8
  p[P.sYaw] = look.yaw * 0.2
  p[P.hPitch] = look.pitch
  const sin = Math.sin(w.yaw), cos = Math.cos(w.yaw)
  for (let i = 0; i < 2; i++) {
    const side = i ? -1 : 1, a = i ? P.aR : P.aL, f = i ? P.fR : P.fL, o = i * 3
    p[a] = w.hands[o]
    p[a + ARM.y] = w.hands[o + 1]
    p[a + ARM.z] = w.hands[o + 2]
    p[a + ARM.ex] = 0.6 * side
    p[a + ARM.ey] = -0.8
    p[a + ARM.ez] = -0.45
    if (works > 0) {
      p[a + ARM.ax] = 1
      p[a + ARM.grip] = 1
    } else if (works === 0) {
      p[a + ARM.ax] = 0.25 * side
      p[a + ARM.ay] = 0.35
      p[a + ARM.az] = 1
      p[a + ARM.grip] = 1
    } else {
      // before the chest and not before the eyes; and it is the wrist, not the palm, that the skeleton is told
      const y = w.hands[o + 1], over = Math.max(0, y - LIFT)
      p[a + ARM.y] = y - over * 0.75
      p[a + ARM.z] = w.hands[o + 2] + over * 0.45 - GRIP * 0.7
      p[a + ARM.wrist] = -0.45
      p[a + ARM.az] = 1
    }
    // a step is given in the turret's frame
    const dx = w.feet[o], dz = w.feet[o + 2], up = w.feet[o + 1]
    p[f] = side * 0.16 + dx * cos - dz * sin
    p[f + FOOT.y] = 0.085 + up
    p[f + FOOT.z] = side * 0.1 + dx * sin + dz * cos
    p[f + FOOT.pitch] = up * 1.8
    p[f + FOOT.yaw] = side * 0.16
  }
  return p
}

/** What their hands are at. */
export const worksOf = (kind: FactionId, second: boolean): number => (kind === 'tide' ? -1 : second ? 1 : 0)

/** How far somebody at (x, z) on the platform who faces `yaw` is turned as they fall, to lie along the parapet. */
export function fallTurn(x: number, z: number, yaw: number): number {
  const along = Math.atan2(z, -x), a = wrap(along - yaw), b = wrap(along + Math.PI - yaw)
  return Math.abs(a) < Math.abs(b) ? a : b
}
