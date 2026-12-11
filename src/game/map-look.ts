// Look plan Phase F: per-map look values as data from the start (Step 83 moves these tables into `map-defs.ts`).
// Pure: no three.js, no DOM.
import type { ElementId } from './elements.ts'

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
}

/** The Four Bastions. Fire: red-brown and ash grey; Earth: rich brown and moss; Air: pale stone and short
 *  silver-green grass; Water: dark loam, wet (the lagoon keeps its own colours). */
export const LOOK_BASTIONS: MapLook = {
  land: {
    earth: { ground: [80, 100, 50], groundAlt: [108, 84, 54] },
    fire: { ground: [112, 62, 42], groundAlt: [88, 82, 78] },
    air: { ground: [146, 160, 134], groundAlt: [178, 174, 160] },
    water: { ground: [60, 70, 46], groundAlt: [44, 46, 38] },
  },
  bomb: 1,
  triplanar: true,
  fields: {
    earth: [{ kind: 'green', share: 0.5 }, { kind: 'gold', share: 0.3 }, { kind: 'white', share: 0.2 }],
    fire: [{ kind: 'gold', share: 0.6 }, { kind: 'red', share: 0.25 }, { kind: 'green', share: 0.15 }],
    air: [{ kind: 'silver', share: 0.6 }, { kind: 'white', share: 0.25 }, { kind: 'gold', share: 0.15 }],
    water: [{ kind: 'green', share: 0.6 }, { kind: 'gold', share: 0.15 }, { kind: 'white', share: 0.15 }, { kind: 'red', share: 0.1 }],
  },
  fieldSize: 46,
}

/** The other maps keep the colours they had (Steps 79-81 give them their own looks). */
export const LOOK_KEEP: MapLook = {
  land: {
    earth: { ground: [92, 112, 58], groundAlt: [124, 108, 74] },
    fire: { ground: [96, 48, 34], groundAlt: [52, 30, 26] },
    air: { ground: [178, 188, 186], groundAlt: [148, 158, 166] },
    water: { ground: [38, 108, 132], groundAlt: [22, 72, 104] },
  },
  bomb: 1,
  triplanar: true,
  // the old meadows: green to gold drifts only
  fields: {
    earth: [{ kind: 'green', share: 0.5 }, { kind: 'gold', share: 0.5 }],
    fire: [{ kind: 'green', share: 0.5 }, { kind: 'gold', share: 0.5 }],
    air: [{ kind: 'green', share: 0.5 }, { kind: 'gold', share: 0.5 }],
    water: [{ kind: 'green', share: 0.5 }, { kind: 'gold', share: 0.5 }],
  },
  fieldSize: 46,
}

/** The look of a map by id. */
export function lookFor(mapId: string): MapLook {
  return mapId === 'bastions' ? LOOK_BASTIONS : LOOK_KEEP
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
