// Which things throw a shadow by lamplight, and where it falls (pure). A lamp at height h over somebody's crate throws its
// shadow away from it, wider with distance and as long as the lamp is low; where two lamps reach the same ground each
// shadow is as dark as that lamp's share of the light there. Lamps and things stand still, so this is worked out once for
// each view of a city.
import type { Lamp } from '../../bases/city-expansion/night-lighting-plus/index.ts'
import { FIRE_LIGHT } from '../../bases/city-details/lighting-atmosphere/fires.ts'
import type { BaseCollider } from '../../bases/walker/index.ts'

type Corners = readonly (readonly [number, number])[]

export const CAST = {
  /** a lamp throws shadows this far (m), fading from `near` */
  reach: 11, near: 5,
  /** no shadow falls farther past its thing than this */
  most: 3.6,
  /** what is lower lies in its own shade; what is wider is a wall or a house, which only stops the light */
  least: 0.35, widest: 1.8,
  /** darkest a shadow gets, and what is too faint to draw */
  dark: 0.9, faint: 0.08,
  /** what the moon and sky put on the ground beside the lamps, in the lamps' units */
  sky: 0.12,
  /** a step of the ground under a shadow (m) at which it is left out */
  step: 0.2,
} as const

/** Shadows a city may have at once, all in one draw call. `low` is for phones. */
export const MOST_SHADOWS = { low: 60, medium: 120, high: 200 } as const

export interface Shadow {
  /** where it begins, how high the ground is there and at its end */
  x: number; z: number; y: number; endY: number
  /** the way it falls (unit) and how far (m) */
  dx: number; dz: number; length: number
  /** half its width at both ends */
  from: number; to: number
  dark: number
  /** the lamp's place in its flicker, and whether it is an open flame */
  phase: number; flame: boolean
}

const cornersOf = (c: BaseCollider): Corners =>
  c.kind === 'poly' ? c.points : [[c.minX, c.minZ], [c.maxX, c.minZ], [c.maxX, c.maxZ], [c.minX, c.maxZ]]

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** One lamp's light on the ground at (x, z). */
export function lightAt(l: Lamp, x: number, z: number): number {
  const ax = x - l.x, az = z - l.z
  const d = Math.sqrt(ax * ax + az * az)
  if (d >= CAST.reach) return 0
  const h = l.y - l.ground
  return (FIRE_LIGHT[l.kind].intensity * (1 - smooth(CAST.near, CAST.reach, d))) / (d * d + h * h + 0.5)
}

const turn = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number): number => (bx - ax) * (cz - az) - (bz - az) * (cx - ax)

/** Whether the way from a to b crosses one of the walls. */
export function blocked(ax: number, az: number, bx: number, bz: number, walls: readonly Corners[]): boolean {
  for (const w of walls) for (let i = 0; i < w.length; i++) {
    const [px, pz] = w[i]
    const [qx, qz] = w[(i + 1) % w.length]
    if (turn(ax, az, bx, bz, px, pz) * turn(ax, az, bx, bz, qx, qz) < 0 && turn(px, pz, qx, qz, ax, az) * turn(px, pz, qx, qz, bx, bz) < 0) return true
  }
  return false
}

/** The shadow one lamp throws of one thing, with its light not weighed yet (`dark` 1); null for none. */
export function shadowOf(l: Lamp, corners: Corners, height: number, groundAt: (x: number, z: number) => number): Shadow | null {
  let cx = 0, cz = 0
  for (const [x, z] of corners) { cx += x / corners.length; cz += z / corners.length }
  const wayX = cx - l.x, wayZ = cz - l.z
  const away = Math.sqrt(wayX * wayX + wayZ * wayZ)
  if (away < 0.3 || away > CAST.reach) return null
  const dx = wayX / away, dz = wayZ / away
  // a torch on a wall lights nothing behind that wall
  if (l.kind !== 'lantern' && dx * Math.sin(l.yaw) + dz * Math.cos(l.yaw) < 0.05) return null
  let near = Infinity, far = -Infinity, left = Infinity, right = -Infinity
  for (const [x, z] of corners) {
    const along = (x - l.x) * dx + (z - l.z) * dz
    const side = (z - l.z) * dx - (x - l.x) * dz
    near = Math.min(near, along); far = Math.max(far, along)
    left = Math.min(left, side); right = Math.max(right, side)
  }
  const half = (right - left) / 2
  // (the lamp's own post, or a lamp hung on the thing)
  if (near < 0.12 || half > CAST.widest || far - near > 2 * CAST.widest) return null
  const lamp = l.y - l.ground
  const tip = height < lamp * 0.97 ? (far * lamp) / (lamp - height) : Infinity
  const end = Math.min(tip, far + CAST.most, CAST.reach * 1.25)
  // from its middle, so that no light shows at its foot
  const start = (near + far) / 2
  if (end - start < 0.15) return null
  const off = (left + right) / 2
  const x = l.x + dx * start - dz * off, z = l.z + dz * start + dx * off
  const length = end - start
  return {
    x, z, y: groundAt(x, z), endY: groundAt(x + dx * length, z + dz * length), dx, dz, length,
    from: half, to: (half * end) / start, dark: 1, phase: l.phase, flame: l.kind !== 'lantern',
  }
}

/** Every shadow worth drawing, darkest first, at most `most`. */
export function planShadows(lamps: readonly Lamp[], solids: readonly BaseCollider[], groundAt: (x: number, z: number) => number, most: number): Shadow[] {
  const things: { corners: Corners; height: number }[] = []
  const walls: Corners[] = []
  for (const s of solids) {
    const corners = cornersOf(s)
    const xs = corners.map((c) => c[0]), zs = corners.map((c) => c[1])
    const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs))
    if (size > 2 * CAST.widest) walls.push(corners)
    else if ((s.height ?? 2) >= CAST.least) things.push({ corners, height: s.height ?? 2 })
  }
  const out: Shadow[] = []
  for (const { corners, height } of things) for (const l of lamps) {
    const s = shadowOf(l, corners, height, groundAt)
    if (!s || Math.abs(s.endY - s.y) > CAST.step || blocked(l.x, l.z, s.x, s.z, walls)) continue
    // weighed a little way into it, where it is seen best
    const x = s.x + s.dx * s.length * 0.4, z = s.z + s.dz * s.length * 0.4
    const mine = lightAt(l, x, z)
    let all: number = CAST.sky
    for (const o of lamps) all += lightAt(o, x, z)
    s.dark = (CAST.dark * mine) / all
    if (s.dark >= CAST.faint) out.push(s)
  }
  return out.sort((a, b) => b.dark - a.dark).slice(0, most)
}
