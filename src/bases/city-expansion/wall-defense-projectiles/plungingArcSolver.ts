// Plunging fire from the upper wall (pure). One parabola in closed form, `arcAt`, is what the preview draws, what the shot
// flies and what the landing is worked out from, so a shot always comes down where the reticle lay.
// Yaw is the game's: 0 looks along +z, `atan2(x, z)`; pitch is up from level.
import type { WallShotSpec } from './ammo.ts'

export interface Vec3 {
  x: number
  y: number
  z: number
}

export const PLUNGE = {
  /** Height counts for `loft` up to here (m). */
  loftMost: 12,
  /** Nothing lands nearer than this over the ground (m). */
  least: 0.8,
  /** Nothing is looked for or flown further than this (m, s). */
  most: 160,
  longest: 12,
  /** How finely a flight is followed (m), and how near its mark masonry no longer counts as in the way. */
  step: 0.12,
  graze: 0.5,
  /** A mouth that touches the side of its embrasure is let out of it within this far (m). */
  embrasure: 1.5,
  /** How far one try's angle is from the next while looking for a way over the battlements. */
  sweep: 0.05,
} as const

export interface World {
  ground(x: number, z: number): number
  /** Masonry: walls, merlons, towers. */
  solidAt?(x: number, y: number, z: number): boolean
}

/**
 * clear: it lands on what was aimed at. far / near: that is out of reach, and it lands at the nearest spot that is not.
 * blocked: masonry or a rise is in the way of every angle, and it strikes that. wide: past a cannon's swing.
 */
export type ArcState = 'clear' | 'far' | 'near' | 'wide' | 'blocked'

export interface Arc {
  from: Vec3
  v: Vec3
  gravity: number
  /** Seconds in the air. */
  time: number
  /** Where it strikes, and the way that place faces. */
  point: Vec3
  normal: Vec3
  hit: 'ground' | 'masonry' | 'none'
  yaw: number
  pitch: number
  /** How steeply it comes down: 0 skims, pi/2 is straight down. */
  dive: number
  state: ArcState
}

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v))
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

export function arcAt(a: Pick<Arc, 'from' | 'v' | 'gravity'>, t: number, out: Vec3 = { x: 0, y: 0, z: 0 }): Vec3 {
  out.x = a.from.x + a.v.x * t
  out.y = a.from.y + a.v.y * t - 0.5 * a.gravity * t * t
  out.z = a.from.z + a.v.z * t
  return out
}

/** How fast it leaves for a mark `drop` metres below. */
export const launchSpeed = (s: WallShotSpec, drop: number): number => s.speed * (1 + s.loft * clamp(drop, 0, PLUNGE.loftMost))

/** The two angles at which `speed` carries something `flat` metres out and `drop` down, or null when it cannot. */
export function anglesFor(flat: number, drop: number, speed: number, g: number): [low: number, high: number] | null {
  const s2 = speed * speed
  const d = s2 * s2 - g * (g * flat * flat - 2 * drop * s2)
  if (d < 0) return null
  const root = Math.sqrt(d)
  return [Math.atan2(s2 - root, g * flat), Math.atan2(s2 + root, g * flat)]
}

/** The speed that passes through a point `flat` out and `drop` down when let go at `pitch`. */
function speedAt(pitch: number, flat: number, drop: number, g: number): number {
  const c = Math.cos(pitch)
  return Math.sqrt((g * flat * flat) / (2 * c * c * (flat * Math.tan(pitch) + drop)))
}

/** The angles that reach a spot: a stretch of them for hands, the ends of it that a barrel can take for a cannon. */
function choices(s: WallShotSpec, flat: number, drop: number): number[] | null {
  if (flat < PLUNGE.least) return null
  const two = anglesFor(flat, drop, launchSpeed(s, drop), s.gravity)
  if (!two) return null
  const [down, up] = s.pitch
  if (s.fixedCharge) {
    const can = two.filter((p) => p >= down && p <= up)
    return can.length ? can : null
  }
  const lo = Math.max(two[0], down)
  const hi = Math.min(two[1], up)
  return lo <= hi ? [lo, hi] : null
}

/** How far it goes when its mark lies `drop` metres below. */
export function reachOf(s: WallShotSpec, drop = 0): number {
  let a = 0
  let b: number = PLUNGE.most
  // (outward from the first spot it can reach at all)
  for (let d = PLUNGE.least; d < PLUNGE.most; d += 1) {
    if (choices(s, d, drop)) a = d
    else if (a > 0) {
      b = d
      break
    }
  }
  for (let i = 0; i < 20 && a > 0; i++) {
    const m = (a + b) / 2
    if (choices(s, m, drop)) a = m
    else b = m
  }
  return a
}

/** Reach from a height against reach on the level: 1.35 is a third further. */
export const elevationBonus = (s: WallShotSpec, drop: number): number => reachOf(s, drop) / reachOf(s, 0)

function normalAt(w: World, x: number, z: number): Vec3 {
  const e = 0.4
  const dx = (w.ground(x - e, z) - w.ground(x + e, z)) / (2 * e)
  const dz = (w.ground(x, z - e) - w.ground(x, z + e)) / (2 * e)
  const l = Math.hypot(dx, 1, dz)
  return { x: dx / l, y: 1 / l, z: dz / l }
}

/** Follows a shot let go with `v` until it strikes something. */
export function traceArc(from: Vec3, v: Vec3, gravity: number, w: World): Arc {
  const flatV = Math.hypot(v.x, v.z)
  const arc: Arc = {
    from: { ...from }, v: { ...v }, gravity, time: PLUNGE.longest, point: { ...from }, normal: { x: 0, y: 1, z: 0 },
    hit: 'none', yaw: Math.atan2(v.x, v.z), pitch: Math.atan2(v.y, flatV), dive: 0, state: 'clear',
  }
  const p = arc.point
  const under = (): boolean => p.y <= w.ground(p.x, p.z)
  const solid = (): boolean => !!w.solidAt?.(p.x, p.y, p.z)
  let out = !solid()
  const inside = (): boolean => under() || (out && solid())
  let t = 0
  while (t < PLUNGE.longest) {
    const next = Math.min(PLUNGE.longest, t + PLUNGE.step / Math.max(4, Math.hypot(flatV, v.y - gravity * t)))
    arcAt(arc, next, p)
    if (!out) out = !solid() || Math.hypot(p.x - from.x, p.y - from.y, p.z - from.z) > PLUNGE.embrasure
    if (inside()) {
      let a = t
      let b = next
      for (let i = 0; i < 18; i++) {
        const m = (a + b) / 2
        arcAt(arc, m, p)
        if (inside()) b = m
        else a = m
      }
      arcAt(arc, b, p)
      arc.time = b
      arc.hit = under() ? 'ground' : 'masonry'
      break
    }
    t = next
  }
  arc.dive = Math.atan2(gravity * arc.time - v.y, flatV)
  if (arc.hit === 'ground') {
    p.y = w.ground(p.x, p.z)
    arc.normal = normalAt(w, p.x, p.z)
  } else if (arc.hit === 'masonry') {
    // (a wall's face: back the way it came, level)
    const l = flatV || 1
    arc.normal = { x: -v.x / l, y: 0, z: -v.z / l }
  }
  return arc
}

const velocity = (yaw: number, pitch: number, speed: number): Vec3 => {
  const flat = Math.cos(pitch) * speed
  return { x: Math.sin(yaw) * flat, y: Math.sin(pitch) * speed, z: Math.cos(yaw) * flat }
}

const meets = (a: Arc, x: number, y: number, z: number): boolean =>
  a.hit === 'ground' && Math.hypot(a.point.x - x, a.point.y - y, a.point.z - z) < PLUNGE.graze

/** The angles to try, the likeliest first: hands go up from the easy angle until it clears, then down from it. */
function* tries(s: WallShotSpec, can: number[]): Generator<number> {
  if (s.fixedCharge) {
    yield* can
    return
  }
  const [lo, hi] = can
  const first = clamp(s.loose, lo, hi)
  for (let p = first; p < hi; p += PLUNGE.sweep) yield p
  yield hi
  for (let p = first - PLUNGE.sweep; p > lo; p -= PLUNGE.sweep) yield p
  yield lo
}

/** The nearest spot to `to`, along the line to it, that can be reached. */
function pullIn(s: WallShotSpec, from: Vec3, to: { x: number; z: number }, w: World): { at: Vec3; can: number[]; state: 'clear' | 'far' | 'near' } | null {
  const dx = to.x - from.x
  const dz = to.z - from.z
  const want = Math.hypot(dx, dz)
  const ux = want > 1e-6 ? dx / want : 0
  const uz = want > 1e-6 ? dz / want : 1
  const at = (d: number): Vec3 => {
    const x = from.x + ux * d
    const z = from.z + uz * d
    return { x, y: w.ground(x, z), z }
  }
  const can = (d: number): number[] | null => choices(s, d, from.y - at(d).y)
  const straight = can(want)
  if (straight) return { at: { x: to.x, y: w.ground(to.x, to.z), z: to.z }, can: straight, state: 'clear' }
  // inward first (too far off), then outward (too near under the wall)
  const start = Math.min(want, PLUNGE.most)
  for (const way of [-1, 1]) {
    let bad = start
    for (let d = start + way; d > 0 && d < PLUNGE.most; d += way) {
      if (!can(d)) {
        bad = d
        continue
      }
      let good = d
      for (let i = 0; i < 16; i++) {
        const m = (good + bad) / 2
        if (can(m)) good = m
        else bad = m
      }
      return { at: at(good), can: can(good) ?? [], state: way < 0 ? 'far' : 'near' }
    }
  }
  return null
}

/**
 * The throw from `from` that lands on `to` (its height is the ground's). Out of reach, it lands at the nearest spot on the
 * way there; with masonry in the way it goes higher until it clears. `point` is always where it really comes down.
 * Null only where nothing can be reached that way at all.
 */
export function solveArc(s: WallShotSpec, from: Vec3, to: { x: number; z: number }, w: World): Arc | null {
  const goal = pullIn(s, from, to, w)
  if (!goal) return null
  const { x, y, z } = goal.at
  const flat = Math.hypot(x - from.x, z - from.z)
  const drop = from.y - y
  const yaw = Math.atan2(x - from.x, z - from.z)
  let first: Arc | null = null
  for (const pitch of tries(s, goal.can)) {
    const speed = s.fixedCharge ? launchSpeed(s, drop) : speedAt(pitch, flat, drop, s.gravity)
    const arc = traceArc(from, velocity(yaw, pitch, speed), s.gravity, w)
    if (meets(arc, x, y, z)) {
      arc.state = goal.state
      return arc
    }
    first ??= arc
  }
  if (first) first.state = 'blocked'
  return first
}

/** A cannon's hinge, the way out from the wall, how far it swings to a side and how far ahead of the hinge its mouth is. */
export interface CannonMount extends Vec3 {
  out: number
  swing: number
  barrel: number
}

export const muzzleAt = (m: CannonMount, yaw: number, pitch: number): Vec3 => {
  const d = velocity(yaw, pitch, m.barrel)
  return { x: m.x + d.x, y: m.y + d.y, z: m.z + d.z }
}

/** The shot of a barrel that points this way (yaw in the world): for a cannon swung by hand. */
export function cannonArc(s: WallShotSpec, m: CannonMount, yaw: number, pitch: number, w: World): Arc {
  return traceArc(muzzleAt(m, yaw, pitch), velocity(yaw, pitch, s.speed), s.gravity, w)
}

/** Lays a cannon on a spot. The mouth moves with the barrel, so it is settled in a few rounds. */
export function layCannon(s: WallShotSpec, m: CannonMount, to: { x: number; z: number }, w: World): Arc | null {
  const off = wrap(Math.atan2(to.x - m.x, to.z - m.z) - m.out)
  const yaw = m.out + clamp(off, -m.swing, m.swing)
  const d = Math.hypot(to.x - m.x, to.z - m.z)
  const at = { x: m.x + Math.sin(yaw) * d, z: m.z + Math.cos(yaw) * d }
  let pitch = 0
  let arc: Arc | null = null
  for (let i = 0; i < 8; i++) {
    const next = solveArc(s, muzzleAt(m, yaw, pitch), at, w)
    if (!next) return arc
    arc = next
    const moved = Math.abs(next.pitch - pitch)
    pitch = next.pitch
    if (moved < 1e-5) break
  }
  if (!arc) return null
  // (what the barrel now really does)
  const state = arc.state
  arc = cannonArc(s, m, yaw, pitch, w)
  arc.state = Math.abs(off) > m.swing ? 'wide' : state
  return arc
}

/** Where a look from `eye` along `dir` meets the ground; null when it goes over the horizon. */
export function lookToGround(eye: Vec3, dir: Vec3, ground: World['ground'], most: number = PLUNGE.most): Vec3 | null {
  const l = Math.hypot(dir.x, dir.y, dir.z) || 1
  const p = { x: 0, y: 0, z: 0 }
  const above = (t: number): boolean => {
    p.x = eye.x + (dir.x / l) * t
    p.y = eye.y + (dir.y / l) * t
    p.z = eye.z + (dir.z / l) * t
    return p.y > ground(p.x, p.z)
  }
  for (let t = 0.5; t <= most; t += 0.5) {
    if (above(t)) continue
    let a = t - 0.5
    let b = t
    for (let i = 0; i < 16; i++) {
      const m = (a + b) / 2
      if (above(m)) a = m
      else b = m
    }
    above(b)
    return { x: p.x, y: ground(p.x, p.z), z: p.z }
  }
  return null
}

export interface Mover {
  x: number
  z: number
  vx?: number
  vz?: number
}

/**
 * Draws an aim onto the enemy nearest to it within `pull` metres, and ahead of one who walks, by the time the shot takes.
 * Null when there is nobody.
 */
export function snapAim<T extends Mover>(
  solve: (to: { x: number; z: number }) => Arc | null, to: { x: number; z: number }, foes: Iterable<T>, pull = 1.8,
): { foe: T; arc: Arc } | null {
  let foe: T | null = null
  let best = pull
  for (const f of foes) {
    const d = Math.hypot(f.x - to.x, f.z - to.z)
    if (d <= best) {
      best = d
      foe = f
    }
  }
  if (!foe) return null
  let arc = solve(foe)
  for (let i = 0; i < 5 && arc && (foe.vx || foe.vz); i++)
    arc = solve({ x: foe.x + (foe.vx ?? 0) * arc.time, z: foe.z + (foe.vz ?? 0) * arc.time })
  return arc && arc.state === 'clear' ? { foe, arc } : null
}
