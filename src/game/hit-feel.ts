// How hard a blow is felt (pure: no DOM, no three.js). One table for every mode: how long the world holds as it lands,
// how far the picture is knocked and which way, how far it pushes in, and how the body leaves the ground.
//   - a blow has a tier (light, medium, heavy, finisher), from its weight (hurt.ts `hitWeight`) and what kind it is;
//   - the hold is deepest at the moment of contact and lets go softly (`stopSpeed`), so it bites without reading as lag;
//   - the picture is knocked the way the blow goes and springs back (`impulse` / `settle`), never past `KICK.cap`, and
//     shake and kick together never past `KICK.reach`, which is less than the camera's own clearance from walls and
//     ground: a shaken camera cannot be shaken into one.
// feel.ts plays it on the camera, hit-confirm.ts on the page, game.ts says when. Tests in hit-feel.test.ts.
import { HIT_PAUSE } from './assist.ts'
import { spring } from './bending-cam.ts'

export type HitTier = 'light' | 'medium' | 'heavy' | 'finisher'

export interface TierFeel {
  /** seconds the world holds (how still it stands: `holdFor`) */
  stop: number
  /** how far the picture is knocked along the blow (m), and pushed in on it (m, degrees narrower) */
  kick: number
  push: number
  fov: number
  /** noise shake on top (trauma; under camera.ts `shakeMin` = none) */
  trauma: number
  /** vibration (ms on, off, on ...) */
  buzz: number | number[]
}

export const HIT_FEEL: Record<HitTier, TierFeel> = {
  // (light stays as Tim tuned it on 12 Dec: a chain of jabs must not read as lag)
  light: { stop: 0.025, kick: 0.018, push: 0.03, fov: 0, trauma: 0, buzz: 12 },
  medium: { stop: 0.045, kick: 0.035, push: 0.1, fov: 0.4, trauma: 0, buzz: 18 },
  heavy: { stop: 0.07, kick: 0.06, push: 0.24, fov: 1.2, trauma: 0.32, buzz: [18, 12, 26] },
  finisher: { stop: 0.11, kick: 0.085, push: 0.42, fov: 2.2, trauma: 0.4, buzz: [22, 12, 36] },
}

export const TIER_AT = { medium: 0.35, heavy: 1 } as const

/** The tier of a blow that landed clean: `weight` from hurt.ts, `finisher` = the last of a chain, `hard` = a charged
 *  or big move's, `kick` = a foot (it bites deeper than a fist), `fell` = it felled them, `crowd` = a common soldier: a jab takes a good part of one's health and they
 *  go down several a second, so theirs is a medium blow at most. */
export function hitTier(weight: number, o: { finisher?: boolean; hard?: boolean; fell?: boolean; crowd?: boolean; kick?: boolean } = {}): HitTier {
  if (o.finisher) return 'finisher'
  if (o.hard || (!o.crowd && (o.fell || weight >= TIER_AT.heavy))) return 'heavy'
  return o.fell || o.kick || weight >= TIER_AT.medium ? 'medium' : 'light'
}

/** How fast the world still moves at the moment of contact: a short hold only slows it, a long one all but stops it. */
export function holdFor(seconds: number): number {
  const u = Math.max(0, Math.min(1, (seconds - HIT_FEEL.light.stop) / (HIT_FEEL.heavy.stop - HIT_FEEL.light.stop)))
  return HIT_PAUSE.scale + (0.06 - HIT_PAUSE.scale) * u
}

/** share of a hold spent at its deepest, before it eases back to full speed */
export const STOP_DEEP = 0.55

/** The world's speed with `left` of a hold of `total` seconds still to go, which starts at `hold`. */
export function stopSpeed(left: number, total: number, hold: number): number {
  if (left <= 0 || total <= 0) return 1
  const u = Math.max(0, Math.min(1, 1 - left / total))
  if (u <= STOP_DEEP) return hold
  const k = (u - STOP_DEEP) / (1 - STOP_DEEP)
  return hold + (1 - hold) * k * k
}

export const KICK = {
  /** seconds a knock needs to spring back, and the push in (slower: it is seen as a move, not a jolt) */
  smooth: 0.11,
  pushSmooth: 0.17,
  /** never knocked further than this (m), nor pushed in further (m, degrees), however many blows land at once */
  cap: 0.1,
  /** (many small ones on top of each other: the place itself, not only the speed, stays inside this) */
  most: 0.12,
  pushCap: 0.5,
  fovCap: 2.6,
  /** shake and kick together never move the camera further than this (m) */
  reach: 0.24,
  /** on a phone (a small picture close to the eyes), and with Reduce Motion, this much of it */
  phone: 0.65,
  calm: 0.3,
  /** share of a blow toward or away from the camera that shows as a dip or lift */
  dip: 0.6,
} as const

/** The speed that makes a spring at rest (bending-cam.ts `spring`, `smooth`) swing out by `peak` before it returns. */
export const impulse = (peak: number, smooth: number): number => (peak * Math.E * 2) / smooth

/** One spring back to rest over `dt`: [place, speed]. */
export const settle = (x: number, v: number, smooth: number, dt: number): [number, number] => spring(x, v, 0, smooth, dt)

/** Adds a knock to one that is still running without the swing ever passing `cap`: [speed x, speed y]. */
export function addKick(vx: number, vy: number, ax: number, ay: number, cap: number, smooth: number): [number, number] {
  const x = vx + ax
  const y = vy + ay
  const m = Math.hypot(x, y)
  const most = impulse(cap, smooth)
  return m > most ? [(x / m) * most, (y / m) * most] : [x, y]
}

/** A blow along (dirX, dirZ) in the world, as the picture's own right / up (length at most 1). The camera looks along
 *  (sin yaw, cos yaw); a blow away from it dips the picture, one toward it lifts it. */
export function kickOnScreen(camYaw: number, dirX: number, dirZ: number): [number, number] {
  const d = Math.hypot(dirX, dirZ)
  if (d < 1e-6) return [0, -KICK.dip]
  const right = (-Math.cos(camYaw) * dirX + Math.sin(camYaw) * dirZ) / d
  const ahead = (Math.sin(camYaw) * dirX + Math.cos(camYaw) * dirZ) / d
  return [right, -ahead * KICK.dip]
}

/** Both landed on each other within `window` s: a clash. At most one every `rest` s. */
export const CLASH = { window: 0.12, rest: 1 } as const

/** Seconds since you struck them, since they struck you, and since the last clash. */
export const isClash = (sinceMine: number, sinceTheirs: number, sinceLast: number): boolean =>
  Math.max(sinceMine, sinceTheirs) <= CLASH.window && sinceLast >= CLASH.rest

/** The low arc a hard blow throws a body in (m/s up): under the 0.3 m that would count as launched (juggle.ts). */
export const HOP = { stagger: 2.1, floored: 3, rise: 26 } as const

/** How fast a blow lifts who it lands on (0 = not at all). `heavyBody`: a brute or a warlord keeps its feet. */
export function hopFor(floored: boolean, staggered: boolean, heavyBody: boolean): number {
  if (heavyBody) return 0
  return floored ? HOP.floored : staggered ? HOP.stagger : 0
}
