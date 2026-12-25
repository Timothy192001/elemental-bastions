// The numbers and the sums of "Inspect Hero" (pure: no page, no three.js): the three shots, a camera on an orbit round a
// point, how it eases from one to another, and where the button finds room.

export type ShotId = 'face' | 'hands' | 'body'

export interface Shot {
  id: ShotId
  label: string
  /** how much has to be in the picture, clear of the buttons (m) */
  tall: number
  wide: number
  /** how far off the camera would like to stand (m): far with a narrow lens, for a wide one swells a nose */
  far: number
  /** from which side: radians from the hero's front (+ = their left) and from above */
  yaw: number
  pitch: number
}

export const SHOTS: readonly Shot[] = [
  { id: 'face', label: 'Face', tall: 0.34, wide: 0.3, far: 1.5, yaw: 0.38, pitch: 0.03 },
  { id: 'hands', label: 'Hands', tall: 0.36, wide: 0.3, far: 1.35, yaw: 0.75, pitch: 0.12 },
  { id: 'body', label: 'Full Body', tall: 2.15, wide: 0.95, far: 5, yaw: 0.42, pitch: 0.07 },
]
export const shotOf = (id: ShotId): Shot => SHOTS.find((s) => s.id === id)!

export const VIEW = {
  /** radians a pixel of drag, and how far down and up it may look */
  drag: 0.0075,
  low: -0.3,
  high: 0.9,
  /** the zoom over a shot's own size: share of the picture, and a wheel's pixel */
  near: 0.55,
  wide: 2.2,
  wheel: 0.0014,
  /** how fast it settles (1/s): from shot to shot, and under a finger */
  glide: 4.2,
  hand: 16,
  /** seconds back to the game's own view */
  back: 0.7,
  /** what it keeps off a wall, the nearest it comes, how fast it goes out again (m, m, m/s) */
  pad: 0.3,
  least: 0.55,
  out: 3.5,
  /** never lower over the ground than this (m), and the widest lens (radians) */
  floor: 0.12,
  lens: 1.25,
} as const

/** Eyes over the head's joint and palm below the wrist's, metres on a body of its natural size. */
export const AIM = { face: 0.075, faceAhead: 0.05, hand: 0.07, body: 0.92 } as const

/** The studio light: an edge on what turns away from the camera, and a little light on what faces it. Two of the
 *  fighter's own uniforms (`captain.ts` RIM), so no light is added and no shader compiled. */
export const STUDIO = { color: [0.86, 0.93, 1], rim: 0.1, fill: 0.1, fillColor: [1, 0.95, 0.88], rate: 3.5 } as const

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v))
export const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))
export const smooth = (t: number): number => {
  const k = clamp(t, 0, 1)
  return k * k * (3 - 2 * k)
}

/** A camera on an orbit. `tall` and `far` are kept as logarithms: a zoom is then even all the way. */
export interface Orbit {
  /** radians, 0 = the camera stands at +Z of the point */
  yaw: number
  pitch: number
  /** height of the whole picture at the point (ln m), and the distance to it (ln m) */
  tall: number
  far: number
  x: number
  y: number
  z: number
  /** the picture's middle is this share of the page left of and above the page's */
  ox: number
  oy: number
}
const KEYS = ['yaw', 'pitch', 'tall', 'far', 'x', 'y', 'z', 'ox', 'oy'] as const
export const makeOrbit = (): Orbit => ({ yaw: 0, pitch: 0, tall: 0, far: 0, x: 0, y: 0, z: 0, ox: 0, oy: 0 })

/** What the buttons leave of the page, in shares of it. */
export interface Free {
  x: number
  y: number
  w: number
  h: number
}

/** Height of the whole picture that has all of a shot in the free part. */
export function pictureHeight(shot: Pick<Shot, 'tall' | 'wide'>, aspect: number, free: Free): number {
  return Math.max(shot.tall / Math.max(0.2, free.h), shot.wide / Math.max(0.05, aspect * free.w))
}

/** The vertical lens (radians) that shows `tall` metres from `far` metres. */
export const lensFor = (tall: number, far: number): number => Math.min(VIEW.lens, 2 * Math.atan(tall / 2 / Math.max(0.01, far)))

/** The same angle, by the shorter way round from `now`. */
export const nearestTurn = (now: number, to: number): number => now + wrap(to - now)

export interface Seen {
  x: number
  y: number
  z: number
  /** where it looks, unit */
  dx: number
  dy: number
  dz: number
  /** radians, vertical */
  lens: number
  /** the view offset, shares of the page */
  ox: number
  oy: number
}

/** The game's own camera as an orbit, its point `far` metres ahead of it. */
export function orbitOf(c: Seen, far: number, out: Orbit): Orbit {
  const d = Math.max(0.5, far)
  out.yaw = Math.atan2(-c.dx, -c.dz)
  out.pitch = Math.asin(clamp(-c.dy, -1, 1))
  out.tall = Math.log(2 * d * Math.tan(c.lens / 2))
  out.far = Math.log(d)
  out.x = c.x + c.dx * d
  out.y = c.y + c.dy * d
  out.z = c.z + c.dz * d
  out.ox = c.ox
  out.oy = c.oy
  return out
}

/** Every part of an orbit on its way to a goal, without overshoot, the same at every frame rate. */
export class Glide {
  readonly at = makeOrbit()
  private readonly v = makeOrbit()

  jump(to: Orbit): void {
    for (const k of KEYS) {
      this.at[k] = to[k]
      this.v[k] = 0
    }
  }

  /** Is it there, to the eye? */
  near(to: Orbit): boolean {
    return KEYS.every((k) => Math.abs(this.at[k] - to[k]) < 0.01)
  }

  /** `hand`: a finger is on it, turn and zoom follow closely. */
  step(to: Orbit, dt: number, hand: boolean): void {
    if (!(dt > 0)) return
    for (const k of KEYS) {
      const w = hand && (k === 'yaw' || k === 'pitch' || k === 'tall') ? VIEW.hand : VIEW.glide
      const off = this.at[k] - to[k]
      const c = this.v[k] + w * off
      const e = Math.exp(-w * dt)
      this.at[k] = to[k] + (off + c * dt) * e
      this.v[k] = (c - w * (off + c * dt)) * e
    }
  }
}

/** Between two orbits, the shorter way round. */
export function between(a: Orbit, b: Orbit, k: number, out: Orbit): Orbit {
  for (const key of KEYS) out[key] = a[key] + (key === 'yaw' ? wrap(b.yaw - a.yaw) : b[key] - a[key]) * k
  return out
}

/** The distance a wall leaves: in at once, out again gently. `room`: free metres behind the camera's line. */
export function fitRoom(now: number, want: number, room: number, dt: number): number {
  return Math.min(want, Math.max(VIEW.least, room - VIEW.pad), now + VIEW.out * Math.max(0, dt))
}

/** Where the head turns for somebody at `yaw` from the front: toward them, less than all the way, and not for a back. */
export function glance(yaw: number): number {
  const a = wrap(yaw)
  return clamp(a * 0.55, -0.45, 0.45) * (1 - smooth((Math.abs(a) - 1.3) / 0.7))
}

export interface Box {
  x: number
  y: number
  w: number
  h: number
}
export const meets = (a: Box, b: Box, gap: number): boolean =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap

/** Pixels between the button and all else. */
export const GAP = 6

/** How far above its own place (px) the button has to go to be clear of `taken`: 0 mostly, null when there is no room above
 *  `top`. It stays at `now` while that is free, so that it does not hop about. */
export function raise(home: Box, taken: readonly Box[], top: number, now: number | null): number | null {
  const hit = (up: number): Box | undefined => {
    const b = { ...home, y: home.y - up }
    return taken.find((t) => meets(b, t, GAP))
  }
  if (now !== null && home.y - now >= top && !hit(now)) return now
  let up = 0
  while (home.y - up >= top) {
    const t = hit(up)
    if (!t) return up
    // (just over what is in the way)
    up = Math.max(up + 1, home.y + home.h + GAP - t.y)
  }
  return null
}
