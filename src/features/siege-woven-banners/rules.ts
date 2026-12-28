// Where the cloth of a base siege hangs, how it wears with its wall and how it comes down (pure). Metres and seconds.
import { FACE } from '../../bases/integration/stage3/ground.ts'
import type { Hang } from '../city-banner-cloth-sway/places.ts'

export const CLOTH = {
  /** the base's own, on the front wall between its towers: off the middle, how high its bar hangs, how far off the stone */
  wall: { x: [17.4, 31], y: 6.2, back: 0.2, scale: 0.95, middles: 2 },
  /** the attackers', on the poles of their camp */
  camp: { rake: 0.12, scale: 1.25, middles: 1 },
  /** the two under the beam over the gate */
  gate: { scale: 0.56, middles: 1, back: 0.16 },
  /** a wall about to fall has this much of its banner eaten away (0-1) */
  worn: 0.8,
  /** the picture changes only when the wall has lost this much more */
  step: 0.04,
} as const

/** Facing the attackers. */
const OUT = Math.PI

/** The banner of the front wall, about its bar's middle. */
export const WALL_HANG: Hang = { id: 'wall', kind: 'tapestry', x: 0, y: 0, z: 0, yaw: OUT, scale: CLOTH.wall.scale, middles: CLOTH.wall.middles, back: CLOTH.wall.back }

/** Where the bars hang, from one end of the wall to the other. */
export const WALL_SPOTS: readonly { x: number; y: number; z: number }[] = [-CLOTH.wall.x[1], -CLOTH.wall.x[0], ...CLOTH.wall.x]
  .map((x) => ({ x, y: CLOTH.wall.y, z: FACE - CLOTH.wall.back }))

export interface Plank { minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number }

/** A camp's board becomes a pennant on a staff out of the same pole. The pole stands at the board's left edge. */
export function campHang(p: Plank, i: number): Hang {
  return { id: `camp-${i + 1}`, kind: 'pennant', x: p.minX - 0.05, y: p.maxY - 0.12, z: (p.minZ + p.maxZ) / 2, yaw: Math.PI / 2, scale: CLOTH.camp.scale, middles: CLOTH.camp.middles, rake: CLOTH.camp.rake }
}

/** And the board under the gate's beam a small banner. */
export function gateHang(p: Plank, i: number): Hang {
  return { id: `gate-${i + 1}`, kind: 'banner', x: (p.minX + p.maxX) / 2, y: p.maxY, z: (p.minZ + p.maxZ) / 2, yaw: OUT, scale: CLOTH.gate.scale, middles: CLOTH.gate.middles, back: CLOTH.gate.back }
}

/** How much of a banner is gone while its wall has `share` of its strength left. It changes in steps. */
export function wornAt(share: number): number {
  const lost = 1 - Math.min(1, Math.max(0, share))
  return (Math.floor(lost / CLOTH.step + 1e-6) * CLOTH.step) * CLOTH.worn
}

export const FALL = { gravity: 6.5, out: 1.5, rest: 0.16, lie: 9, sink: 3, deep: 0.7 } as const

export interface FallPose { drop: number; out: number; tilt: number; roll: number; turn: number; gone: boolean }

/**
 * A banner whose wall is down, `t` seconds after: its bar drops, the cloth swings out from under it and lies down before the
 * gap; after a while it goes into the ground. `height`: from the bar to the ground. Written into `p`: this runs in a frame.
 */
export function fallAt(t: number, height: number, seed: number, p: FallPose): FallPose {
  const land = Math.sqrt((2 * Math.max(0.1, height - FALL.rest)) / FALL.gravity)
  const k = Math.min(1, Math.max(0, t / land))
  const late = t - land - FALL.lie
  p.drop = Math.min(height - FALL.rest, 0.5 * FALL.gravity * t * t) + (late > 0 ? Math.min(1, late / FALL.sink) * FALL.deep : 0)
  p.out = FALL.out * k * k
  p.tilt = (Math.PI / 2) * k * k * (3 - 2 * k)
  p.roll = Math.sin(t * 5 + seed) * 0.22 * k * (1 - k) * 4 * 0.6
  p.turn = Math.sin(seed * 2.7) * 0.45 * k
  p.gone = late > FALL.sink
  return p
}
