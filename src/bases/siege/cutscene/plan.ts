// The walk up to an enemy gate, as plain numbers: when each shot runs, where the camera is in it, how the hero and the
// ranks behind come to a halt. Pure (three.js is used for its curves only).
//
//   march -> banners -> walls -> stance -> behind      6-10 s in all; the last frame is the game's own camera
//
// Shots are written in the frame of the march: `along` toward the gate, `side` to the right of it, `up` over the ground.
import { CatmullRomCurve3, Vector3 } from 'three'
import { STANCE } from '../../../character/stances/machine.ts'
import { flyoverShare } from '../../../game/assault-calls.ts'
import { clamp } from '../../core/index.ts'

export const WALK_UP = {
  /** seconds in all: the usual, and the limits */
  time: 8, least: 6, most: 10,
  /** the Skip button comes after this long (s) */
  skipAfter: 1,
  /** marching pace (m/s: the crowd's walk keeps its feet on the ground up to here) and the time to halt from it (s) */
  pace: 1.6, halt: 0.7,
  /** the last shot: down behind the hero (s) */
  behind: 0.7,
  /** how the time before the stance is shared between the first three shots */
  share: [0.43, 0.27, 0.3],
  /** the title card: it comes this long before the shot of the walls, and goes with it (s) */
  title: 0.6,
  /** ranks: a free lane in the middle (half, m), room for each soldier (m), files a side, how far behind the hero */
  ranks: { lane: 1.5, across: 1.6, deep: 1.9, files: 3, back: 2.6 },
  /** the hero's camera when the game does not give its own (m) */
  camera: { back: 6.7, up: 2.7, look: 1.5 },
  fov: 50,
} as const

export type ShotId = 'march' | 'banners' | 'walls' | 'stance' | 'behind'

export interface Ground {
  x: number
  z: number
}

export interface SiegeStage {
  /** where the hero stands when the player takes over */
  hero: Ground
  /** the middle of the enemy gate */
  gate: Ground
  /** height of the enemy wall (m) */
  wallHeight: number
  /** enemy turrets (`y`: height over the ground): the two nearest the gate are shown */
  turrets?: readonly { x: number; y: number; z: number }[]
}

export interface Times {
  /** when each shot begins (s) */
  at: Record<ShotId, number>
  total: number
  /** the hero and the army stand still from here on */
  halt: number
}

export function walkUpTimes(seconds: number = WALK_UP.time): Times {
  const total = clamp(Number.isFinite(seconds) ? seconds : WALK_UP.time, WALK_UP.least, WALK_UP.most)
  const behind = total - WALK_UP.behind
  const stance = behind - STANCE.intro
  const banners = stance * WALK_UP.share[0]
  const walls = banners + stance * WALK_UP.share[1]
  // (they halt while the camera is at the walls, and are at rest when it comes back)
  return { at: { march: 0, banners, walls, stance, behind }, total, halt: walls + (stance - walls) * 0.5 }
}

export function shotAt(t: number, times: Times): ShotId {
  const { at } = times
  return t < at.banners ? 'march' : t < at.walls ? 'banners' : t < at.stance ? 'walls' : t < at.behind ? 'stance' : 'behind'
}

/** Metres still to walk at `t`. */
export function marchLeft(t: number, times: Times): number {
  const { pace, halt } = WALK_UP
  const left = times.halt - t
  if (left <= 0) return 0
  return left < halt ? (pace * left * left) / (2 * halt) : pace * (left - halt / 2)
}

export function marchSpeed(t: number, times: Times): number {
  return WALK_UP.pace * clamp((times.halt - t) / WALK_UP.halt, 0, 1)
}

/** The way to the gate from where the hero stands (unit), how far it is, and the yaw of a body facing it. */
export function wayTo(stage: SiegeStage): { x: number; z: number; far: number; yaw: number } {
  const dx = stage.gate.x - stage.hero.x
  const dz = stage.gate.z - stage.hero.z
  const far = Math.hypot(dx, dz)
  if (!(far > 0.01)) return { x: 0, z: 1, far: 0, yaw: 0 }
  return { x: dx / far, z: dz / far, far, yaw: Math.atan2(dx, dz) }
}

/** Where `count` soldiers stand at the end: ranks behind the hero, with a lane down the middle. */
export function armySpots(stage: SiegeStage, count: number): Ground[] {
  const way = wayTo(stage)
  const { lane, across, deep, files, back } = WALK_UP.ranks
  return Array.from({ length: Math.max(0, Math.floor(count)) }, (_, i) => {
    const file = Math.floor((i % (files * 2)) / 2)
    const side = (i % 2 ? -1 : 1) * (lane + file * across)
    const along = -back - Math.floor(i / (files * 2)) * deep - file * 0.35
    return { x: stage.hero.x + way.x * along - way.z * side, z: stage.hero.z + way.z * along + way.x * side }
  })
}

/** Who carries a banner: the outer and the middle files by turns, never beside the lane the camera comes down. */
export function hasBanner(i: number): boolean {
  const abreast = WALK_UP.ranks.files * 2
  return Math.floor((i % abreast) / 2) === (Math.floor(i / abreast) % 2 ? 1 : 2)
}

export interface Shot {
  /** what the numbers are measured from: the walking hero, or the gate */
  from: 'hero' | 'gate'
  eye: CatmullRomCurve3
  look: CatmullRomCurve3
}

type Key = readonly [along: number, side: number, up: number]
const curve = (keys: readonly Key[]): CatmullRomCurve3 => new CatmullRomCurve3(keys.map(([a, s, u]) => new Vector3(a, u, s)))
const shot = (from: Shot['from'], eye: readonly Key[], look: readonly Key[]): Shot => ({ from, eye: curve(eye), look: curve(look) })

/** The four filmed shots (curve points: x along, y up, z side). The fifth glides to the game's own camera. */
export function walkUpShots(stage: SiegeStage): Record<Exclude<ShotId, 'behind'>, Shot> {
  const way = wayTo(stage)
  const h = stage.wallHeight
  // never further out than the army itself, never inside the gate
  const out = clamp(way.far * 0.6, 12, 40)
  const near = [...(stage.turrets ?? [])]
    .map((t): Key => {
      const x = t.x - stage.gate.x
      const z = t.z - stage.gate.z
      return [x * way.x + z * way.z, z * way.x - x * way.z, t.y]
    })
    .sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]))
    .slice(0, 2)
    .sort((a, b) => b[1] - a[1])
  const first: Key = near[0] ?? [0, 14, h]
  const last: Key = near.length > 1 ? near[1] : [0, -6, h * 0.9]
  return {
    march: shot('hero', [[4.6, -1.9, 0.75], [5, -0.4, 1.05], [5.6, 1.5, 1.6]], [[-1, 0, 1.5], [-1.5, 0, 1.55], [-2.5, 0, 1.6]]),
    banners: shot('hero', [[-9.5, 8.2, 1.5], [-6, 7.8, 2.4], [-1.5, 7.2, 3.1]], [[-6.5, 0, 2.1], [-4.5, 0, 2.2], [-2, 0, 1.9]]),
    walls: shot('gate', [[-out, 9, 3], [-out * 0.9, 3, 6.5], [-out * 0.78, -4, 9.5]], [first, [0, (first[1] + last[1]) / 2, h * 0.95], [0, last[1] * 0.35, h * 0.8]]),
    stance: shot('hero', [[3.9, 2.3, 0.6], [3.7, 1.2, 0.9], [3.5, -0.3, 1.2]], [[0, 0, 1.15], [0, 0, 1.15], [0, 0, 1.2]]),
  }
}

/** How far along its curve a shot's camera is (`still`: Reduce motion keeps it in the middle). */
export function shotShare(t: number, from: number, to: number, still = false): number {
  return still ? 0.5 : flyoverShare(t - from, to - from)
}
