// The Citadel of a besieged base: where it stands, how each faction builds it, and what its banners do. Pure: world metres,
// the War Gate at -z (`stage3/ground.ts`); the keep's own frame has its front at +z and the ground at y = 0.
import type { FactionId } from '../../bases/core/index.ts'
import type { RoofKind } from '../../bases/city-details/modular-buildings/roofs.ts'

export interface Tier { w: number; d: number; h: number; wall: 'plaster' | 'boards' | 'open' }
export interface Style {
  /** The storeys on the stone base, from below. Each has a roof of its own round its foot. */
  tiers: readonly Tier[]
  roof: RoofKind
  /** The four turrets on the corners of the base: under pointed roofs, or open behind battlements. */
  turrets: 'roofed' | 'open'
  /** A gable to the front in the middle of the first roof, this wide (m); 0 for none. */
  gable: number
}

export const KEEP = {
  /** The middle of the base's solid keep (`layout.ts`, turned half round), and its half sizes on the ground. */
  x: 0, z: 33, halfX: 6, halfZ: 5,
  /** The stone base: how high, how far its walls lean in, how deep it goes into a ground that rolls. */
  base: { h: 9, lean: 0.85, sunk: 0.9 },
  /** A mast behind the roofs carries the standard, high enough to be seen over the wall from the roads: its top (y), and where it stands (z). */
  mast: { top: 31, z: -1.1 },
  /** The siege stops a hero with two great rounds that leave the keep's corners open: one more in each closes them. */
  corner: 1.3,
  /** Nothing stands out further than this to either side, high up: homes may stand there (m). */
  reach: 7.2,
  /** The base's core hangs here (its y over the ground, its z before the keep's middle, its half sizes), on a stone of its own whose
   *  foot is at `rest`: both are the siege's (`siege-world.ts`). What is built round it stays clear of it by `clear`. */
  core: { y: 5.6, z: 5.8, high: 1.56, wide: 0.93, rest: 4.02, clear: 0.25 },
  /** Metres from the eye at which it is drawn plainer, and as a mere shape, by quality. */
  ranges: { low: [0, 40], medium: [26, 72], high: [40, 110] } as Readonly<Record<'low' | 'medium' | 'high', readonly [number, number]>>,
  /** A nearer model is let go again only this much further off (m). */
  back: 3,
  /** The windows are lit a little even by day: it can be made out from the far end of the roads. */
  lit: 0.3,
} as const

export const STYLES: Readonly<Record<FactionId, Style>> = {
  // broad and heavy: two deep storeys under a long roof, battlements on every corner
  stone: { tiers: [{ w: 7.4, d: 6, h: 3.5, wall: 'plaster' }, { w: 5.9, d: 4.5, h: 3, wall: 'plaster' }], roof: 'hall', turrets: 'open', gable: 2.6 },
  // tall steps like a wave that rises, to a point
  tide: { tiers: [{ w: 7.2, d: 6, h: 3.4, wall: 'plaster' }, { w: 5.6, d: 4.6, h: 2.7, wall: 'plaster' }, { w: 4, d: 3.3, h: 2.4, wall: 'plaster' }], roof: 'spire', turrets: 'roofed', gable: 0 },
  // dark boards under steep gables
  flame: { tiers: [{ w: 7.4, d: 6, h: 3.4, wall: 'boards' }, { w: 5.7, d: 4.4, h: 2.7, wall: 'plaster' }, { w: 4.1, d: 2.9, h: 2.1, wall: 'boards' }], roof: 'hall', turrets: 'roofed', gable: 3.2 },
  // slender, and the wind goes through its top
  gale: { tiers: [{ w: 6.8, d: 5.8, h: 3.3, wall: 'plaster' }, { w: 5.1, d: 4.2, h: 3, wall: 'plaster' }, { w: 3.5, d: 2.9, h: 2.6, wall: 'open' }], roof: 'spire', turrets: 'roofed', gable: 0 },
}

/** The great banners beside the gate, and what becomes of them as the Citadel is taken. */
export const COLOURS = {
  x: 4.2, y: 7.7, w: 1.5, h: 4.3,
  /** The standard on the mast is the same cloth, this much larger. */
  standard: 1.7,
  /** Rolled up to this share they are out of the way, and gone. */
  rolled: 0.06,
  /** How quickly the cloth follows (shares a second), and how long the winner's takes to come down (s). */
  pace: 0.8, unroll: 1.3,
} as const

export interface Hoist { own: number; foe: number }

/** One step of the banners: the defender's roll up as the place is taken (`progress` 0-1, back down when it is won back), and once it
 *  has `fallen` the attacker's unroll in their place. Changes `h`, leaves nothing behind. */
export function hoist(h: Hoist, progress: number, fallen: boolean, dt: number): void {
  const want = fallen ? 0 : 1 - progress * 0.8
  const step = COLOURS.pace * dt * (fallen ? 3 : 1)
  h.own = h.own > want ? Math.max(want, h.own - step) : Math.min(want, h.own + step)
  if (!fallen) h.foe = 0
  else if (h.own <= COLOURS.rolled) h.foe = Math.min(1, h.foe + dt / COLOURS.unroll)
}

/** Which model at `d` metres when `now` is drawn: 0 every stone, 1 plainer, 2 a mere shape. */
export function modelAt(d: number, now: number, ranges: readonly [number, number]): number {
  const at = (i: 0 | 1): boolean => d > ranges[i] - (now > i ? KEEP.back : 0)
  return at(1) ? 2 : at(0) ? 1 : 0
}

/** The solid rounds in the keep's four corners, in the world. */
export function cornerCircles(): { x: number; z: number; r: number }[] {
  const r = KEEP.corner
  return [-1, 1].flatMap((a) => [-1, 1].map((b) => ({ x: KEEP.x + a * (KEEP.halfX - r), z: KEEP.z + b * (KEEP.halfZ - r), r })))
}
