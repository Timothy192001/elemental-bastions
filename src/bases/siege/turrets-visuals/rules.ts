// How the siege turrets look, as plain numbers: how each machine moves through its firing cycle, how its crew works it,
// how shots fly and how marks fade. Pure: no DOM, no Three. Nothing here decides a hit (that is the turret simulation).
// Turret frame: +z is where it shoots, +x its left, y up from the platform it stands on. Metres, seconds, radians.
import { clamp, type FactionId } from '../../core/index.ts'

// ---- what the simulation hands over (its own `Turret`, `TurretShot` and `TurretEvent` fit these) ----

export interface TurretView {
  readonly id: string
  readonly kind: FactionId
  readonly x: number
  /** Height of the muzzle. */
  readonly y: number
  readonly z: number
  readonly yaw: number
  readonly phase: 'ready' | 'windup' | 'reload' | 'destroyed'
  /** Seconds left of the wind-up or the reload. */
  readonly timer: number
}

export interface ShotView {
  readonly id: number
  readonly kind: FactionId
  readonly turret: string
  readonly x: number
  readonly y: number
  readonly z: number
  readonly vx: number
  readonly vy: number
  readonly vz: number
}

/** 'fired' and 'impact' are shown; every other type is passed over. */
export interface TurretFxEvent {
  readonly type: string
  readonly kind?: FactionId
  readonly turret?: string
  readonly shot?: number
  readonly x?: number
  readonly y?: number
  readonly z?: number
  readonly radius?: number
}

export type LookTier = 'low' | 'medium' | 'high'

export const LIMITS = {
  turrets: 16,
  /** Shots in the air, and those whose trail is still fading. */
  shots: 96,
  decals: 64,
  /** Flying pieces of each sort (rock, ice). */
  pieces: 140,
  /** Share of an impact's pieces and of the puffs behind shots. */
  share: { low: 0.45, medium: 0.75, high: 1 },
  /** Puffs let go behind all the shots together, a second. */
  puffs: { low: 18, medium: 40, high: 70 },
} as const

/** The platform lies this far under the simulation's muzzle height. */
export const FLOOR_DROP = 1

const smooth = (t: number): number => {
  const c = clamp(t, 0, 1)
  return c * c * (3 - 2 * c)
}
/** 0 before `a`, 1 after `b`, eased between. */
export const ease = (u: number, a: number, b: number): number => smooth((u - a) / (b - a))
const mix = (a: number, b: number, k: number): number => a + (b - a) * k

// ---- the machines ----

export interface MachineSpec {
  /** Where the moving part turns. */
  pivotY: number
  pivotZ: number
  /** Where the ammunition lies on the moving part, in that part's own frame. */
  seatY: number
  seatZ: number
  /** -1: the moving part points along +z and tips up; 1: it lies along -z and swings up and over. */
  swing: -1 | 1
  /** Seconds its shot takes to come from the model's muzzle onto the simulation's line. */
  join: number
}

export const MACHINES: Readonly<Record<FactionId, Readonly<MachineSpec>>> = {
  flame: { pivotY: 0.86, pivotZ: -0.1, seatY: 0, seatZ: 0.98, swing: -1, join: 0.3 },
  stone: { pivotY: 1.55, pivotZ: 0, seatY: 0.14, seatZ: -1.85, swing: 1, join: 0.35 },
  gale: { pivotY: 1.12, pivotZ: 0, seatY: 0.13, seatZ: 0.2, swing: -1, join: 0.03 },
  tide: { pivotY: 1.05, pivotZ: -0.1, seatY: 0, seatZ: 1.02, swing: -1, join: 0.3 },
}

export interface MachinePose {
  /** How far the moving part is tipped up. */
  pitch: number
  /** Recoil along the barrel (m). */
  slide: number
  /** How far the string is drawn, 0-1 (the Skypiercer). */
  draw: number
  /** Size of the ammunition to be seen, 0-1. */
  ammo: number
  /** 0 it is in the loader's hands, 1 it lies in its seat. */
  seated: number
  /** Light in the coals, the runes and the cold, 0-1. */
  glow: number
}

export const makePose = (): MachinePose => ({ pitch: 0, slide: 0, draw: 0, ammo: 0, seated: 1, glow: 0 })

const COCKED = -0.6
const RELEASE = 1.35

/**
 * The machine `u` (0-1) of the way through its reload, or `w` (0-1) through its wind-up (0 while it is not winding up),
 * `since` seconds after its last shot. A ready machine is one at u = 1.
 */
export function machinePose(kind: FactionId, u: number, w: number, since: number, out: MachinePose): MachinePose {
  const kick = Math.exp(-since * 9) * (since < 1 ? 1 : 0)
  out.slide = out.draw = 0
  out.seated = 1
  out.ammo = 1
  switch (kind) {
    case 'flame': {
      // the barrel dips to be fed, and comes up again
      const dip = ease(u, 0.12, 0.3) * (1 - ease(u, 0.66, 0.9))
      out.pitch = mix(1.02, 0.42, dip)
      out.slide = -0.3 * kick
      out.ammo = u < 0.2 ? 0 : 1 - ease(u, 0.6, 0.66) // (it drops down the barrel)
      out.seated = ease(u, 0.52, 0.6)
      out.glow = 0.35 + 0.65 * Math.max(w * w, kick)
      break
    }
    case 'stone': {
      // the arm is thrown in the last of the wind-up, so the boulder leaves it just as the shot is made
      const thrown = Math.max(0, (w - 0.84) / 0.16)
      const down = ease(u, 0.16, 0.56)
      const spent = RELEASE + 0.28 * Math.sin(Math.min(since, 0.6) * 14) * Math.exp(-since * 5)
      out.pitch = w > 0 ? mix(COCKED - 0.06 * smooth(w * 1.4), RELEASE, thrown * thrown) : mix(spent, COCKED, down)
      out.ammo = u < 0.4 ? 0 : 1
      out.seated = ease(u, 0.74, 0.84)
      out.glow = 0.25 + 0.75 * w
      break
    }
    case 'gale':
      out.pitch = -0.04
      out.slide = -0.1 * kick
      out.draw = ease(u, 0.12, 0.72)
      out.ammo = u < 0.72 ? 0 : 1
      out.glow = 0.3 + 0.7 * Math.max(w, kick)
      break
    case 'tide':
      out.pitch = 0.62 + 0.05 * w
      out.slide = -0.24 * kick
      out.ammo = ease(u, 0.22, 0.92) // (the ice grows in its cradle)
      out.glow = 0.3 + 0.4 * out.ammo + 0.3 * w
      break
  }
  return out
}

/** Where the ammunition lies, in the turret frame. */
export function seatAt(kind: FactionId, pose: MachinePose, out: { y: number; z: number }): void {
  const m = MACHINES[kind]
  const a = pose.pitch * m.swing
  const z = m.seatZ + pose.slide - (kind === 'gale' ? pose.draw * 0.75 : 0)
  out.y = m.pivotY + m.seatY * Math.cos(a) - z * Math.sin(a)
  out.z = m.pivotZ + m.seatY * Math.sin(a) + z * Math.cos(a)
}

// ---- the crews ----

export const BODY = {
  hip: 0.92, hipX: 0.1, shoulder: 0.5, shoulderX: 0.2,
  upperArm: 0.29, foreArm: 0.3, thigh: 0.46, shin: 0.46,
  /** An elbow or a knee is never straighter than this (the angle inside it). */
  straightest: (162 * Math.PI) / 180,
} as const

/**
 * One moment of a crew member's work: u, x, z, facing, lean forward, crouch (m), then the left and the right hand
 * (left +x, up from the floor, forward) in the member's own frame, and how hard the hands turn a crank (m).
 */
type Key = readonly [
  u: number, x: number, z: number, yaw: number, lean: number, crouch: number,
  lx: number, ly: number, lz: number, rx: number, ry: number, rz: number, crank: number,
]

const HALF = Math.PI / 2

/** Per faction, its crew; the first carries the ammunition where there is some to carry. */
export const CREW: Readonly<Record<FactionId, readonly (readonly Key[])[]>> = {
  flame: [
    [
      [0, 1.75, 0.1, -HALF, 0.3, 0.2, 0.2, 1.5, 0.2, -0.2, 1.5, 0.2, 0], // turned from the blast, arms up
      [0.12, 1.75, 0.1, -0.2, 0.7, 0.32, 0.16, 0.6, 0.45, -0.16, 0.6, 0.45, 0], // to the rack
      [0.24, 1.7, 0.2, -0.5, 0.1, 0.05, 0.16, 1.1, 0.38, -0.16, 1.1, 0.38, 0],
      [0.5, 0.8, 1.35, -HALF - 0.5, 0.05, 0, 0.15, 1.3, 0.46, -0.15, 1.3, 0.46, 0],
      [0.6, 0.72, 1.3, -HALF - 0.5, 0.25, 0.04, 0.15, 1.2, 0.54, -0.15, 1.2, 0.54, 0], // in it goes
      [0.7, 0.9, 1.3, -HALF, 0, 0, 0.24, 1, 0.2, -0.24, 1, 0.2, 0],
      [0.95, 1.75, 0.1, -HALF, 0.1, 0.1, 0.22, 1.1, 0.25, -0.22, 1.1, 0.25, 0],
      [1, 1.75, 0.1, -HALF, 0.15, 0.14, 0.22, 1.2, 0.25, -0.22, 1.2, 0.25, 0],
    ],
    [ // at the elevating wheel
      [0, -1.15, -0.45, HALF, 0.05, 0.05, 0.16, 1.1, 0.36, -0.16, 1.05, 0.36, 0],
      [0.1, -1.15, -0.45, HALF, 0.22, 0.12, 0.13, 1, 0.42, -0.13, 1, 0.42, 0.12],
      [0.32, -1.15, -0.45, HALF, 0.2, 0.1, 0.13, 1, 0.42, -0.13, 1, 0.42, 0],
      [0.64, -1.15, -0.45, HALF, 0.22, 0.1, 0.13, 1, 0.42, -0.13, 1, 0.42, 0.12],
      [0.92, -1.15, -0.45, HALF, 0.1, 0.06, 0.13, 1, 0.42, -0.13, 1, 0.42, 0],
      [1, -1.15, -0.45, HALF, 0.05, 0.05, 0.14, 1.05, 0.4, -0.2, 1.05, 0.36, 0],
    ],
  ],
  stone: [
    [
      [0, 1.7, -0.7, -0.3, 0.15, 0.1, 0.24, 1, 0.24, -0.24, 1, 0.24, 0],
      [0.28, 1.7, -0.7, HALF * 1.2, 0.85, 0.36, 0.2, 0.5, 0.44, -0.2, 0.5, 0.44, 0], // a boulder off the heap
      [0.42, 1.6, -0.9, HALF * 1.2, 0, 0.12, 0.2, 0.98, 0.34, -0.2, 0.98, 0.34, 0],
      [0.68, 0.78, -1.62, -HALF, 0.05, 0.12, 0.2, 0.95, 0.36, -0.2, 0.95, 0.36, 0],
      [0.82, 0.72, -1.62, -HALF, 0.6, 0.28, 0.19, 0.68, 0.52, -0.19, 0.68, 0.52, 0], // into the cradle
      [0.9, 0.95, -1.5, -HALF, 0.1, 0.05, 0.24, 1, 0.26, -0.24, 1, 0.26, 0],
      [1, 1.5, -1, -HALF * 0.7, 0.05, 0.03, 0.24, 0.95, 0.2, -0.24, 0.95, 0.2, 0],
    ],
    [ // at the windlass
      [0, -1.2, -0.8, HALF, 0.1, 0.05, 0.18, 1, 0.34, -0.18, 1, 0.34, 0],
      [0.14, -1.2, -0.8, HALF, 0.3, 0.14, 0.14, 0.94, 0.44, -0.14, 0.94, 0.44, 0.02],
      [0.2, -1.2, -0.8, HALF, 0.34, 0.14, 0.14, 0.94, 0.42, -0.14, 0.94, 0.42, 0.17],
      [0.54, -1.2, -0.8, HALF, 0.34, 0.14, 0.14, 0.94, 0.42, -0.14, 0.94, 0.42, 0.17],
      [0.62, -1.2, -0.8, HALF, 0.1, 0.05, 0.16, 1, 0.36, -0.16, 1, 0.36, 0],
      [1, -1.2, -0.8, HALF, 0.06, 0.04, 0.2, 1.02, 0.34, -0.14, 0.98, 0.38, 0], // hand on the trigger
    ],
  ],
  gale: [
    [ // feeds the bolt box: no steps, for this one shoots more than once a second
      [0, 0.72, -0.35, -HALF, 0.1, 0.06, 0.2, 1.1, 0.3, -0.18, 1.1, 0.32, 0],
      [0.45, 0.72, -0.35, -HALF, 0.16, 0.08, 0.2, 1.15, 0.34, -0.12, 1.42, 0.4, 0],
      [0.75, 0.72, -0.35, -HALF, 0.2, 0.08, 0.18, 1.2, 0.38, -0.1, 1.34, 0.46, 0],
      [1, 0.72, -0.35, -HALF, 0.1, 0.06, 0.2, 1.1, 0.3, -0.18, 1.1, 0.32, 0],
    ],
    [
      [0, -0.75, -0.95, HALF, 0.15, 0.08, 0.14, 1.05, 0.4, -0.14, 1.05, 0.4, 0],
      [0.14, -0.75, -0.95, HALF, 0.24, 0.12, 0.13, 1, 0.42, -0.13, 1, 0.42, 0.13],
      [0.7, -0.75, -0.95, HALF, 0.24, 0.12, 0.13, 1, 0.42, -0.13, 1, 0.42, 0.13],
      [1, -0.75, -0.95, HALF, 0.15, 0.08, 0.14, 1.05, 0.4, -0.14, 1.05, 0.4, 0],
    ],
  ],
  tide: [
    [ // both command the water: palms sweep up as the ice grows, and out as it flies
      [0, 1.35, -0.25, -0.35, 0.28, 0.2, 0.16, 1.3, 0.56, -0.16, 1.3, 0.56, 0],
      [0.2, 1.35, -0.25, -0.5, 0.2, 0.26, 0.3, 0.7, 0.28, -0.3, 0.7, 0.28, 0],
      [0.6, 1.35, -0.25, -0.5, 0, 0.12, 0.26, 1.25, 0.4, -0.26, 1.25, 0.4, 0],
      [0.9, 1.35, -0.25, -0.4, -0.08, 0.06, 0.2, 1.62, 0.3, -0.2, 1.62, 0.3, 0],
      [1, 1.35, -0.25, -0.35, -0.06, 0.08, 0.2, 1.5, 0.24, -0.2, 1.5, 0.24, 0],
    ],
    [
      [0, -1.35, -0.25, 0.35, 0.28, 0.2, 0.16, 1.3, 0.56, -0.16, 1.3, 0.56, 0],
      [0.26, -1.35, -0.25, 0.5, 0.2, 0.26, 0.32, 0.75, 0.24, -0.28, 0.7, 0.3, 0],
      [0.66, -1.35, -0.25, 0.5, 0, 0.12, 0.3, 1.2, 0.36, -0.22, 1.3, 0.42, 0],
      [0.92, -1.35, -0.25, 0.4, -0.08, 0.06, 0.2, 1.6, 0.3, -0.2, 1.6, 0.3, 0],
      [1, -1.35, -0.25, 0.35, -0.06, 0.08, 0.2, 1.5, 0.24, -0.2, 1.5, 0.24, 0],
    ],
  ],
}

/** Whether the first of the crew carries the ammunition by hand. */
export const CARRIES: Readonly<Record<FactionId, boolean>> = { flame: true, stone: true, gale: false, tide: false }

export interface CrewPose {
  x: number
  z: number
  yaw: number
  lean: number
  crouch: number
  /** Hands in the member's own frame: left x, y, z, right x, y, z. */
  hands: Float64Array
  /** Each foot's step: ahead (turret frame x, z) and up. Left, then right. */
  feet: Float64Array
}

export const makeCrewPose = (): CrewPose => ({ x: 0, z: 0, yaw: 0, lean: 0, crouch: 0, hands: new Float64Array(6), feet: new Float64Array(6) })

const CRANK_TURNS = 5

/** A crew member `u` (0-1) through the reload; `time` keeps them breathing. */
export function crewPose(keys: readonly Key[], u: number, time: number, out: CrewPose): CrewPose {
  let i = 0
  while (i < keys.length - 2 && u > keys[i + 1][0]) i++
  const a = keys[i], b = keys[i + 1]
  const k = ease(u, a[0], b[0])
  out.x = mix(a[1], b[1], k)
  out.z = mix(a[2], b[2], k)
  out.yaw = mix(a[3], b[3], k)
  out.lean = mix(a[4], b[4], k) + Math.sin(time * 1.9 + a[1] * 3) * 0.012
  out.crouch = mix(a[5], b[5], k)
  for (let j = 0; j < 6; j++) out.hands[j] = mix(a[6 + j], b[6 + j], k)
  const crank = mix(a[12], b[12], k)
  if (crank > 0) {
    const w = u * CRANK_TURNS * Math.PI * 2
    for (let h = 0; h < 2; h++) {
      out.hands[h * 3 + 1] += Math.sin(w + h * Math.PI) * crank
      out.hands[h * 3 + 2] += Math.cos(w + h * Math.PI) * crank
    }
  }
  // Steps: as many as the way needs, one foot after the other.
  const dx = b[1] - a[1], dz = b[2] - a[2]
  const way = Math.sqrt(dx * dx + dz * dz)
  out.feet.fill(0)
  if (way > 0.12) {
    const steps = Math.max(2, Math.round(way / 0.5))
    const swing = Math.sin(k * Math.PI) ** 0.5 * 0.2
    for (let f = 0; f < 2; f++) {
      const p = k * steps * Math.PI + f * Math.PI
      out.feet[f * 3] = (dx / way) * Math.sin(p) * swing
      out.feet[f * 3 + 1] = Math.max(0, Math.cos(p)) * swing * 0.6
      out.feet[f * 3 + 2] = (dz / way) * Math.sin(p) * swing
    }
  }
  return out
}

/**
 * Bends a limb of two parts, `a` then `b` long. `at` holds the joint it hangs from, where the hand or foot should be and
 * which way the middle joint points (x, y, z each); the middle joint and the end are written to `out` (x, y, z each).
 * The end falls short where the limb would have to be straighter than a living one goes.
 * (Numbers go in and out in arrays: passed one by one, each would be a small thing made on the heap, a thousand a tick.)
 */
export function bendLimb(at: Float64Array, a: number, b: number, out: Float64Array): void {
  let dx = at[3] - at[0], dy = at[4] - at[1], dz = at[5] - at[2]
  const far = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6
  dx /= far
  dy /= far
  dz /= far
  const most = Math.sqrt(a * a + b * b - 2 * a * b * Math.cos(BODY.straightest))
  const d = Math.min(most, Math.max(Math.abs(a - b) + 0.12, far))
  const along = (a * a - b * b + d * d) / (2 * d)
  const off = Math.sqrt(Math.max(0, a * a - along * along))
  // the pole, square to the limb
  const dot = at[6] * dx + at[7] * dy + at[8] * dz
  let nx = at[6] - dx * dot, ny = at[7] - dy * dot, nz = at[8] - dz * dot
  let n = Math.sqrt(nx * nx + ny * ny + nz * nz)
  if (n < 1e-5) {
    nx = -dz
    ny = 0
    nz = dx
    n = Math.sqrt(nx * nx + nz * nz) || 1
  }
  out[0] = at[0] + dx * along + (nx / n) * off
  out[1] = at[1] + dy * along + (ny / n) * off
  out[2] = at[2] + dz * along + (nz / n) * off
  out[3] = at[0] + dx * d
  out[4] = at[1] + dy * d
  out[5] = at[2] + dz * d
}

// ---- shots ----

export interface ShotLook {
  /** Size of the thing thrown (m). */
  size: number
  /** Turns a second. */
  spin: number
  /** The trail: how far back it reaches (s), how wide it is (m), how long it hangs after the shot has landed (s). */
  trail: number
  width: number
  linger: number
  /** Puffs it would like to let go, a second. */
  puffs: number
}

export const SHOTS: Readonly<Record<FactionId, Readonly<ShotLook>>> = {
  flame: { size: 0.34, spin: 5, trail: 0.42, width: 0.95, linger: 0.25, puffs: 11 },
  stone: { size: 0.46, spin: 2.6, trail: 0.5, width: 0.8, linger: 0.3, puffs: 6 },
  gale: { size: 1, spin: 0, trail: 0.1, width: 0.24, linger: 0.24, puffs: 0 },
  tide: { size: 0.36, spin: 1.2, trail: 0.45, width: 0.6, linger: 0.35, puffs: 8 },
}

/** Pull on a lobbed shot, as in the turret simulation; bolts have none. */
export const LOB_PULL = 20
export const pullOn = (kind: FactionId): number => (kind === 'gale' ? 0 : LOB_PULL)

// ---- impacts ----

export interface ImpactLook {
  /** The mark's radius for a hit with no blast radius, and as a share of one that has it. */
  mark: number
  markK: number
  /** How long the mark stays (s), its fading included. */
  stays: number
  rocks: number
  ice: number
  /** How fast the pieces fly (m/s). */
  fling: number
}

export const IMPACTS: Readonly<Record<FactionId, Readonly<ImpactLook>>> = {
  flame: { mark: 1.2, markK: 0.72, stays: 11, rocks: 4, ice: 0, fling: 6 },
  stone: { mark: 1.4, markK: 1.15, stays: 13, rocks: 15, ice: 0, fling: 6.5 },
  gale: { mark: 0.7, markK: 1, stays: 5, rocks: 2, ice: 0, fling: 4.5 },
  tide: { mark: 1.3, markK: 0.95, stays: 9, rocks: 0, ice: 16, fling: 6 },
}

export function markRadius(kind: FactionId, blast: number): number {
  const l = IMPACTS[kind]
  return blast > 0 ? Math.max(l.mark * 0.6, blast * l.markK) : l.mark
}

/** How crowded the last moments were: each impact adds one, and it drains away. Late ones in a crowd are drawn smaller. */
export const crowding = (now: number, dt: number): number => now * Math.exp(-dt * 5)
export const impactShare = (crowd: number): number => (crowd < 4 ? 1 : Math.max(0.3, 4 / crowd))
