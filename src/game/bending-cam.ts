// Trial 2's fighting camera (pure rules, no three.js): what makes it feel like a camera operator who knows the fight.
//   - it follows a point that trails the player on a spring: a fast dodge or a slab ride pulls the picture along
//     smoothly, never in jerks, and never leaves the player behind;
//   - a leap lifts the picture part of the way, and a foe in the air draws the aim up to them;
//   - when the two pass each other close it turns slowly instead of whipping round;
//   - a stone or ice wall between it and the player is looked over, and it is never inside one;
//   - a big blow pushes it in a hand's breadth for a moment, with the shake.
// game.ts `updateCamera` / `desiredCamera` ask it; tests in bending-cam.test.ts.

export const DUEL_CAM = {
  /** seconds the followed point needs to catch up, along the ground and up and down */
  smooth: 0.13,
  rise: 0.2,
  /** never further behind the player than this (m) */
  behind: 1.3,
  /** the camera itself on top of that (share of the gap a second): the spring already does the smoothing */
  lag: 18,
  /** share of a leap the picture goes up with, and share of the foe's height above the player the aim goes up by */
  leap: 0.62,
  foeLeap: 0.34,
  /** full turning speed from this far apart (m); right on top of each other only `near` of it */
  turnFrom: 3.4,
  near: 0.22,
  /** clear of a wall's top by this much (m), and never raised more than this for the sake of the view (m) */
  over: 0.35,
  most: 1.7,
  liftEase: 7,
  /** pushed in by a blow at full shake (m) */
  punch: 0.5,
}

/** One round post of a standing wall: where, how thick, how high its top is above sea level. */
export interface CamPost {
  x: number
  z: number
  r: number
  top: number
}

export interface DuelCam {
  on: boolean
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  /** how much it is raised to see over a wall now (m) */
  lift: number
}

export function makeDuelCam(): DuelCam {
  return { on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, lift: 0 }
}

/** A critically damped spring over `dt`: quick, never past its goal. Returns [place, speed]. */
export function spring(x: number, v: number, to: number, smooth: number, dt: number): [number, number] {
  if (dt <= 0) return [x, v]
  const w = 2 / Math.max(1e-3, smooth)
  const e = Math.exp(-w * dt)
  const gap = x - to
  const k = (v + w * gap) * dt
  return [to + (gap + k) * e, (v - w * k) * e]
}

/** The followed point goes after the player's feet at (px, pz), `py` = the ground there plus the share of a leap. */
export function stepDuelCam(c: DuelCam, px: number, py: number, pz: number, dt: number): void {
  // (a new round, or a jump across the field in one tick, is a cut, not a chase)
  if (!c.on || Math.hypot(px - c.x, pz - c.z) > 6) {
    c.on = true
    c.x = px
    c.y = py
    c.z = pz
    c.vx = c.vy = c.vz = 0
    return
  }
  ;[c.x, c.vx] = spring(c.x, c.vx, px, DUEL_CAM.smooth, dt)
  ;[c.z, c.vz] = spring(c.z, c.vz, pz, DUEL_CAM.smooth, dt)
  ;[c.y, c.vy] = spring(c.y, c.vy, py, DUEL_CAM.rise, dt)
  const d = Math.hypot(c.x - px, c.z - pz)
  if (d > DUEL_CAM.behind) {
    const k = DUEL_CAM.behind / d
    c.x = px + (c.x - px) * k
    c.z = pz + (c.z - pz) * k
  }
}

/** Share of its turning speed the camera uses when the two are `d` m apart. */
export function turnShare(d: number): number {
  const u = Math.max(0, Math.min(1, d / DUEL_CAM.turnFrom))
  return DUEL_CAM.near + (1 - DUEL_CAM.near) * u * u * (3 - 2 * u)
}

/** How far the camera at (cx, cy, cz) must go up for the line from the aim point to clear the posts (0 = clear). */
export function liftOver(ax: number, ay: number, az: number, cx: number, cy: number, cz: number, posts: readonly CamPost[]): number {
  const dx = cx - ax
  const dz = cz - az
  const dd = dx * dx + dz * dz
  if (dd < 0.01) return 0
  let up = 0
  for (const p of posts) {
    const t = ((p.x - ax) * dx + (p.z - az) * dz) / dd
    if (t < 0.12 || t > 1.15) continue
    if (Math.hypot(ax + dx * t - p.x, az + dz * t - p.z) > p.r + 0.25) continue
    const want = p.top + DUEL_CAM.over
    if (ay + (cy - ay) * t >= want) continue
    // (right behind the player the line would have to be nearly upright: it goes as high as it may)
    up = Math.max(up, ay + (want - ay) / Math.max(0.4, Math.min(1, t)) - cy)
  }
  return Math.min(DUEL_CAM.most, up)
}

/** The lowest the camera may be at (cx, cz): above any wall it would otherwise stand in (-Infinity = none there). */
export function outOfPosts(cx: number, cz: number, posts: readonly CamPost[]): number {
  let y = -Infinity
  for (const p of posts) if (Math.hypot(cx - p.x, cz - p.z) < p.r + 0.35) y = Math.max(y, p.top + DUEL_CAM.over)
  return y
}

/** How far a blow pushes the camera in (m), from the shake it left (0..1). */
export function punchIn(trauma: number, reduceMotion: boolean): number {
  return reduceMotion ? 0 : DUEL_CAM.punch * trauma * trauma
}
