// What the four centrepieces are and how much room they take, as plain numbers (pure: no DOM, no three.js).
// Metres; a centrepiece stands on y = 0 round its own middle, its front to +z. `SPECS` are the sizes at scale 1.
import { FACTION_IDS, type FactionId } from '../../core/index.ts'
import type { BaseCollider } from '../../walker/collide.ts'

/** 1 the starter base's plaza .. 5 a giant city's. */
export type CenterpieceGrade = 1 | 2 | 3 | 4 | 5
export type CenterpieceQuality = 'low' | 'medium' | 'high'

/** 1 fits the starter base (plaza 9-10.5 m), 3 the match cities (13 m); 4 and 5 want 17 and 20 m. */
export const GRADE_SCALE: Readonly<Record<CenterpieceGrade, number>> = { 1: 0.8, 2: 0.9, 3: 1, 4: 1.25, 5: 1.5 }

export interface CenterpieceSpec {
  name: string
  /** to the highest solid point */
  height: number
  /** what a walker is stopped by; between it and `apron` lies paving to walk on */
  solid: number
  apron: number
  /** corners of the solid, seen from above */
  sides: number
}

export const SPECS: Readonly<Record<FactionId, Readonly<CenterpieceSpec>>> = {
  tide: { name: 'The Hushwater', height: 9.6, solid: 5, apron: 6.6, sides: 16 },
  stone: { name: 'The Sundered Meridian', height: 12.6, solid: 4.3, apron: 6.6, sides: 8 },
  flame: { name: 'The Undying Crucible', height: 7.6, solid: 4.6, apron: 6.6, sides: 6 },
  gale: { name: 'The Turning Reed', height: 17.4, solid: 4.2, apron: 6.6, sides: 8 },
}

/** The most a centrepiece may cost, by quality (kept by the test). Shadows draw the still parts once more. */
export const BUDGET: Readonly<Record<CenterpieceQuality, { triangles: number; draws: number; particles: number }>> = {
  low: { triangles: 26000, draws: 18, particles: 110 },
  medium: { triangles: 42000, draws: 18, particles: 220 },
  high: { triangles: 60000, draws: 18, particles: 400 },
}

export interface CenterpiecePlace {
  x: number
  z: number
  /** the way its front faces (0 = +z, `atan2(x, z)`) */
  yaw: number
  scale: number
}

export function cleanGrade(v: unknown): CenterpieceGrade {
  const n = Math.round(Number(v))
  return (n >= 1 ? Math.min(5, n) : 1) as CenterpieceGrade
}

export function isFactionId(v: unknown): v is FactionId {
  return FACTION_IDS.includes(v as FactionId)
}

/** The corners of the solid, a flat side to the front. */
function corners(faction: FactionId, radius: number): [number, number][] {
  const n = SPECS[faction].sides
  const r = radius / Math.cos(Math.PI / n)
  return Array.from({ length: n }, (_, i) => {
    const a = ((i + 0.5) / n) * Math.PI * 2
    return [Math.sin(a) * r, Math.cos(a) * r]
  })
}

/** What stops a walker and the camera, where the centrepiece stands (colliders of `src/bases/walker/`). */
export function centerpieceSolids(faction: FactionId, place: Partial<CenterpiecePlace> = {}): BaseCollider[] {
  const { x = 0, z = 0, yaw = 0, scale = 1 } = place
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  const spec = SPECS[faction]
  return [{
    kind: 'poly',
    points: corners(faction, spec.solid * scale).map(([px, pz]) => [x + px * c + pz * s, z - px * s + pz * c] as const),
    height: spec.height * scale,
  }]
}

/** A free spot in front of it to put the hero down on, looking up at it. `back` is how far off its paving (m). */
export function centerpieceSpawn(faction: FactionId, place: Partial<CenterpiecePlace> = {}, back = 1.2): { x: number; z: number; yaw: number } {
  const { x = 0, z = 0, yaw = 0, scale = 1 } = place
  const d = SPECS[faction].apron * scale + back
  const facing = yaw + Math.PI
  return { x: x + Math.sin(yaw) * d, z: z + Math.cos(yaw) * d, yaw: Math.atan2(Math.sin(facing), Math.cos(facing)) }
}
