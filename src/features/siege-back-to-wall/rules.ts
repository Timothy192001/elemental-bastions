// Where the camera may stand when the hero has a wall at their back in a base siege. Pure: no Three.js, no page.
//
// The game's own camera stops at the wall's face. With a wall right behind the hero that is over their head, looking down at
// the paving. Here it may step on, into the wall's own thickness, where nobody and nothing else can be; `cut.ts` leaves out
// what is drawn there.
import { LAYOUT } from '../../bases/layout/index.ts'
import type { Circle } from '../../game/sim.ts'
import { REACH, feelWalls, wallReach } from '../../game/camera.ts'

export const BACK = {
  /** the eye keeps this far (m) from the wall's other side */
  shell: 0.3,
  /** the wall is left out from this far (m) before its face: what hangs on it goes too (a torch, a banner) */
  proud: 0.35,
  /** a torch stands out further than that */
  torch: 1.3,
  /** and is all gone once the eye is this deep in it (m) */
  fade: 0.06,
  /** the game's own camera has room enough from `room` m on; under `tight` m this has all the say */
  room: 3.1,
  tight: 2.2,
  /** rubble lies in and about a breach: the eye keeps out of the wall within `breach` m of one, and has all its way from `clear` on */
  breach: 1.5,
  clear: 4,
  /** how fast the eye comes nearer again (share of the gap a second) */
  in: 7,
  /** how much of the usual step to the side is left */
  side: 0.7,
  /** the eye's height over the feet, and the least it may be (as in the game: desiredCamera) */
  up: 1.45,
  least: 0.85,
  /** where it looks: past the hero, over their feet */
  ahead: 0.8,
  aim: 1.25,
  /** a hero this high over the ground is on the wall, in the air or on a stair: not for us */
  high: 2.6,
  /** how the view may be tipped (rad), as in the game */
  tipLeast: 0.22,
  tipMost: 1.05,
  tip: 0.4,
} as const

/** The faces of the base's wall: the yard's side and the field's. The wings carry the front on past the corners. */
const { halfWidth: W, halfDepth: D, wallThickness: T, gateHalf } = LAYOUT
const EDGE = 60

/** The two square towers behind the gate, as `layout.ts` has them, turned into the world. */
const TOWER = { in: 6, out: 9, back: -38.5, front: -34.5 }

/**
 * The round towers in the front wall (the turrets' and the corners'; every siege field has them in the same places). They
 * stand out of the wall by a pace or two, and the hero could walk into them and be gone from the picture: `drums()` stops them.
 */
export const DRUM = { x: [9, 24, 48], z: 41, r: 3.1, solid: 2.9, corner: { x: 38.5, z: 41.5 }, /** past the wall's face, cut and all */ out: 2.4 } as const

export function drums(out: Circle[]): void {
  for (const x of DRUM.x) out.push({ x, z: -DRUM.z, r: DRUM.solid }, { x: -x, z: -DRUM.z, r: DRUM.solid })
}

/** Is this one of the circles the wall (or a gate tower, or the winch between them) is made of? */
export function soft(c: Circle, winch: Circle | null): boolean {
  const x = Math.abs(c.x)
  const z = Math.abs(c.z)
  if (z > D && z < D + T && x < (c.z < 0 ? EDGE : W + T)) return true
  if (x > W && x < W + T && z < D + T) return true
  if (x > TOWER.in && x < TOWER.out && c.z > TOWER.back && c.z < TOWER.front) return true
  return !!winch && Math.abs(c.x - winch.x) < 0.01 && Math.abs(c.z - winch.z) < 0.01
}

/** The way along (ux, uz) from (x, z) until `room` m before the far side of a gate tower that is on it; Infinity: none is. */
function tower(x: number, z: number, ux: number, uz: number): number {
  let out = Infinity
  for (let s = -1; s <= 1; s += 2) {
    const x0 = s < 0 ? -TOWER.out : TOWER.in
    const x1 = s < 0 ? -TOWER.in : TOWER.out
    let near = 0
    let far = Infinity
    if (Math.abs(ux) > 1e-6) {
      const a = (x0 - x) / ux
      const b = (x1 - x) / ux
      near = Math.max(near, Math.min(a, b))
      far = Math.min(far, Math.max(a, b))
    } else if (x < x0 || x > x1) continue
    if (Math.abs(uz) > 1e-6) {
      const a = (TOWER.back - z) / uz
      const b = (TOWER.front - z) / uz
      near = Math.max(near, Math.min(a, b))
      far = Math.min(far, Math.max(a, b))
    } else if (z < TOWER.back || z > TOWER.front) continue
    if (far > near && far > 0) out = Math.min(out, far - BACK.shell)
  }
  return out
}

/** How far from (x, z) along (ux, uz) it is to `shell` m before the wall's other side. */
export function depth(x: number, z: number, ux: number, uz: number): number {
  const least = T - BACK.shell
  let far = tower(x, z, ux, uz)
  if (z < -D - T) {
    // on the field: the base is behind them
    if (uz > 1e-6) far = Math.min(far, (-D - T + least - z) / uz)
    return Math.max(0, far)
  }
  if (Math.abs(z) > D || Math.abs(x) > W) return 0
  if (ux > 1e-6) far = Math.min(far, (W + least - x) / ux)
  else if (ux < -1e-6) far = Math.min(far, (-W - least - x) / ux)
  if (uz > 1e-6) far = Math.min(far, (D + least - z) / uz)
  else if (uz < -1e-6) far = Math.min(far, (-D - least - z) / uz)
  return Math.max(0, far)
}

/** Where the wall has come down (`BreachOpening.area`). */
export interface Gap { minX: number; maxX: number; minZ: number; maxZ: number }

/** How freely the eye may stand in the wall at (x, z): 0 at a breach, 1 well away from any. */
export function whole(x: number, z: number, gaps: readonly { area: Gap }[]): number {
  let near = Infinity
  for (let i = 0; i < gaps.length; i++) {
    const { area } = gaps[i]
    const dx = Math.max(area.minX - x, x - area.maxX, 0)
    const dz = Math.max(area.minZ - z, z - area.maxZ, 0)
    near = Math.min(near, dx * dx + dz * dz)
  }
  const u = Math.max(0, Math.min(1, (Math.sqrt(near) - BACK.breach) / (BACK.clear - BACK.breach)))
  return u * u * (3 - 2 * u)
}

/** Where the eye should be: m from the hero, and how much of a say we have in it (0: the game's own camera has the room). */
export interface Step { dist: number; own: number }

/** (x, z): the hero; (cx, cz): where the eye would like to be with nothing in the way; `has`: how far off the game has it.
 *  `hard`: what is solid to it still. */
export function step(x: number, z: number, cx: number, cz: number, has: number, all: readonly Circle[], hard: readonly Circle[], gaps: readonly { area: Gap }[], out: Step): void {
  const dx = cx - x
  const dz = cz - z
  const full = Math.sqrt(dx * dx + dz * dz)
  const game = Math.min(has, feelWalls(x, z, cx, cz, all))
  out.dist = game
  out.own = 0
  if (full < 1e-3 || game >= BACK.room) return
  const free = Math.min(wallReach(x, z, cx, cz, hard), depth(x, z, dx / full, dz / full), full)
  if (free <= game) return
  const u = Math.min(1, (BACK.room - game) / (BACK.room - BACK.tight))
  out.own = u * u * (3 - 2 * u) * whole(x + (dx / full) * free, z + (dz / full) * free, gaps)
  out.dist = game + (free - game) * out.own
}

/** What is left out of the picture: everything past `at` on this side of an axis (`side` 1 or -1; `share` 0 = nothing). */
export interface Cut { side: number; at: number; share: number }

const share = (deep: number): number => {
  const u = Math.max(0, Math.min(1, deep / BACK.fade))
  return u * u * (3 - 2 * u)
}

/** The wall the eye is in, for a hero at (x, z): `cx` and `cz` are the two axes. */
export function cuts(x: number, z: number, ex: number, ez: number, cx: Cut, cz: Cut): void {
  cx.share = cz.share = 0
  if (z < -D - T) {
    cz.side = 1
    cz.at = -D - T - BACK.proud
    cz.share = share(ez + D + T)
    return
  }
  if (Math.abs(z) > D || Math.abs(x) > W) return
  cx.side = ex < 0 ? -1 : 1
  cx.at = W - BACK.proud
  cx.share = share(Math.abs(ex) - W)
  cz.side = ez < 0 ? -1 : 1
  cz.at = D - BACK.proud
  cz.share = share(Math.abs(ez) - D)
}

/** How high the eye stands over the feet, `dist` m back with the view tipped by `tip` (as the game has it). */
export function height(dist: number, tip: number): number {
  return Math.max(BACK.least, BACK.up + Math.tan(tip) * dist + Math.max(0, REACH.riseFrom - dist) * REACH.rise)
}

/** The tip of a view whose eye stands `up` m over the feet and `dist` m back with nothing in its way. */
export function tipOf(up: number, dist: number): number {
  return Math.max(BACK.tipLeast, Math.min(BACK.tipMost, Math.atan2(up - BACK.up, dist)))
}

/** (for the tests) */
export const RING = { W, D, T, gateHalf, TOWER } as const
