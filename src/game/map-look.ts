// Look plan Phase F: per-map look values as data from the start (Step 83 moves these tables into `map-defs.ts`).
// Pure: no three.js, no DOM.
import type { ElementId } from './elements.ts'
import type { TimeOfDay } from './sky.ts'
import type { GradeOverride } from './grade.ts'
import { BASTIONS, KEEP_LOOK, MAP_DEFS } from './map-defs.ts'

export type Rgb = [number, number, number]

export interface GroundLook {
  /** the land's main colour and its second colour (sRGB bytes), cross-faded by large noise in `world.ts` */
  ground: Rgb
  groundAlt: Rgb
}

/** Step 66: what a colour field grows. Grass kinds tint the blade cards; flower kinds use the flower half of the
 *  grass texture (green stems, heads in the field's colour). */
export type FieldKind = 'gold' | 'green' | 'silver' | 'white' | 'red'

export const FIELD_COLORS: Record<FieldKind, number> = {
  gold: 0xc9a24e,
  green: 0x6f8a3a,
  silver: 0x9aab88,
  white: 0xf2eee2,
  red: 0xc0392b,
}

export function isFlower(k: FieldKind): boolean {
  return k === 'white' || k === 'red'
}

/** A land's colour fields and the share of the land each covers (shares add up to 1). */
export type Fields = readonly { kind: FieldKind; share: number }[]

export interface MapLook {
  /** Step 65.3: each city's land */
  land: Record<ElementId, GroundLook>
  /** Step 65.1: tile break-up on Medium / High (0 off .. 1) and the triplanar rock on steep ground */
  bomb: number
  triplanar: boolean
  /** Step 66.2: colour fields per city's land, and how big a field is (m across, roughly) */
  fields: Record<ElementId, Fields>
  fieldSize: number
  /** Step 83: the old drifts of green and gold grass and the old ground colours (maps without their own look yet):
   *  no flower fields, no reeds, no shrine cedar */
  oldMeadow?: boolean
  /** Step 83: a map that always plays at this time of day (overrides the setting on this map) */
  time?: TimeOfDay
  /** Step 83: colour grade numbers that replace the time of day's (`grade.ts` `gradeFor`) */
  grade?: GradeOverride
  /** Step 83: the map's landmarks, by name (what a player steers by; checked by `mapProblem`) */
  landmarks?: string[]
  /** Step 88: where the shrine cedar stands on this map and how big (1 = the Four Bastions' cedar), if not there */
  shrineTree?: { x: number; z: number; scale: number }
  /** Step 94: multiplies the time of day's distance fog (near and far) on this map (a wide crater sees further) */
  fogScale?: number
}

/** The Four Bastions' look (Step 83: the data lives on the map, `map-defs.ts` `BASTIONS.look`). */
export const LOOK_BASTIONS: MapLook = BASTIONS.look as MapLook

/** The old look the other maps keep (`map-defs.ts` `KEEP_LOOK`, flagged `oldMeadow`). */
export const LOOK_KEEP: MapLook = KEEP_LOOK

/** The look of a map by id. */
export function lookFor(mapId: string): MapLook {
  return MAP_DEFS.find((m) => m.id === mapId)?.look ?? LOOK_KEEP
}

/** sRGB luminance of a colour (0..255). */
export function lum(c: Rgb): number {
  return c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114
}

/** The field at a point from a smooth noise value `n` (0..1, roughly even): fields take bands of `n` in order of
 *  their shares, so edges are sharp lines along the noise's contours (big painted areas, not speckle). */
export function fieldAt(fields: Fields, n: number): FieldKind {
  let acc = 0
  const u = Math.max(0, Math.min(0.9999, n))
  for (const f of fields) {
    acc += f.share
    if (u < acc) return f.kind
  }
  return fields[fields.length - 1].kind
}

/** Step 70: stone lanterns along the roads. */
export const WAYSIDE = {
  /** one every `every` m along a road, `side` m off its middle, alternating sides */
  every: 40,
  side: 4.2,
  /** none closer than this to another (where roads meet) */
  gap: 12,
}

export interface Seg { x1: number; z1: number; x2: number; z2: number }

/** Where the lanterns stand along `segs`: every `WAYSIDE.every` m, alternating sides, facing the road; `skip(x, z)`
 *  leaves a spot out (inside a city, in water, on a hazard). */
export function waySpots(segs: readonly Seg[], skip: (x: number, z: number) => boolean): { x: number; z: number; yaw: number }[] {
  const out: { x: number; z: number; yaw: number }[] = []
  for (const s of segs) {
    const dx = s.x2 - s.x1
    const dz = s.z2 - s.z1
    const len = Math.hypot(dx, dz)
    if (len < 1) continue
    const ux = dx / len
    const uz = dz / len
    let side = 1
    for (let d = WAYSIDE.every / 2; d < len; d += WAYSIDE.every) {
      // the left of the road is (-uz, ux)
      const x = s.x1 + ux * d - uz * WAYSIDE.side * side
      const z = s.z1 + uz * d + ux * WAYSIDE.side * side
      side = -side
      if (skip(x, z)) continue
      // not on another road (where two roads meet or cross)
      if (segs.some((o) => segDistance(x, z, o) < WAYSIDE.side - 0.5)) continue
      if (out.some((p) => Math.hypot(p.x - x, p.z - z) < WAYSIDE.gap)) continue
      // facing the road
      out.push({ x, z, yaw: Math.atan2(-(x - (s.x1 + ux * d)), -(z - (s.z1 + uz * d))) })
    }
  }
  return out
}

function segDistance(x: number, z: number, s: Seg): number {
  const dx = s.x2 - s.x1
  const dz = s.z2 - s.z1
  const l2 = dx * dx + dz * dz || 1
  const t = Math.max(0, Math.min(1, ((x - s.x1) * dx + (z - s.z1) * dz) / l2))
  return Math.hypot(x - (s.x1 + dx * t), z - (s.z1 + dz * t))
}
