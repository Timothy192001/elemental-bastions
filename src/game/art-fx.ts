// Element Art rules (MASTER_PLAN 6.5): each Art (E / right mouse) gets a short, readable wind-up with a
// warning ring on the ground (the counterplay: step out of the ring, block it, or parry it), a bigger
// effect when it lands, and a one-second camera moment the first time you use it in a match. Pure: no
// DOM, no three.js. game.ts draws it.
import type { ElementId } from './elements.ts'

export interface ArtShape {
  // seconds from the button to the hit: the wind-up others can see and answer
  windup: number
  // the area: 'ring' all round you, 'cone' in front, 'wall' a wall in front (no damage)
  area: 'ring' | 'cone' | 'wall'
  // radius (m) of the ring or the cone's reach
  reach: number
  // the cone's half-width as the lowest dot product (cos of the half angle)
  minDot: number
  // how to beat it, in plain words (help text and the hand-off notes)
  counter: string
}

export const ART_FX: Record<ElementId, ArtShape> = {
  earth: { windup: 0.25, area: 'wall', reach: 2.5, minDot: -1, counter: 'Go round it, or break it: it is a wall with health and falls after its time.' },
  fire: { windup: 0.4, area: 'ring', reach: 4.6, minDot: -1, counter: 'The ground glows in a ring for 0.4 s: step or roll out of it, or block (a block stops the burn).' },
  air: { windup: 0.3, area: 'cone', reach: 7.2, minDot: 0.3, counter: 'It only blows forward: step to the side, or block to keep your feet.' },
  water: { windup: 0.45, area: 'ring', reach: 5.6, minDot: -1, counter: 'Water gathers round them for 0.45 s: get out of the ring, or block (a block stops the slow).' },
}

// The camera moment: `time` s in all, easing out to the side view over `ease` s and back over `ease` s.
export const ART_CINE = { time: 1.0, ease: 0.25, dist: 5.2, height: 1.9, side: 1.15 }

/** The cinematic plays the first time each match, unless Reduce Motion is on. */
export function wantsCine(seen: boolean, reduceMotion: boolean): boolean {
  return !seen && !reduceMotion
}

/** How far the camera is moved to the cinematic view (0 = the normal camera, 1 = the full shot). */
export function cineBlend(t: number, c = ART_CINE): number {
  if (t <= 0 || t >= c.time) return 0
  const u = Math.min(1, t / c.ease, (c.time - t) / c.ease)
  return u * u * (3 - 2 * u)
}

/**
 * The cinematic camera spot relative to the caster facing `yaw`: in front and to the side, looking back
 * at them, drifting slowly round over the shot.
 */
export function cineSpot(yaw: number, t: number, c = ART_CINE): { dx: number; dy: number; dz: number } {
  const a = yaw + c.side + (t / c.time) * 0.35
  return { dx: Math.sin(a) * c.dist, dy: c.height, dz: Math.cos(a) * c.dist }
}

/** Whether a spot `dx, dz` from the caster facing (fx, fz) is inside the Art's area (the target's radius `r`). */
export function inArt(shape: ArtShape, dx: number, dz: number, fx: number, fz: number, r = 0): boolean {
  const d = Math.hypot(dx, dz)
  if (shape.area === 'wall') return false
  if (d > shape.reach + r) return false
  if (shape.area === 'cone') return d > 0.15 && (dx * fx + dz * fz) / d >= shape.minDot
  return true
}

/** The warning ring's strength over the wind-up: it brightens up to the hit. */
export function warnLevel(left: number, windup: number): number {
  if (windup <= 0 || left <= 0) return 0
  const u = 1 - Math.min(1, left / windup)
  return 0.35 + 0.65 * u
}
