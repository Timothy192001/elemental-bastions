// Look plan Phase F: per-map look values as data from the start (Step 83 moves these tables into `map-defs.ts`).
// Pure: no three.js, no DOM.
import type { ElementId } from './elements.ts'

export type Rgb = [number, number, number]

export interface GroundLook {
  /** the land's main colour and its second colour (sRGB bytes), cross-faded by large noise in `world.ts` */
  ground: Rgb
  groundAlt: Rgb
}

export interface MapLook {
  /** Step 65.3: each city's land */
  land: Record<ElementId, GroundLook>
  /** Step 65.1: tile break-up on Medium / High (0 off .. 1) and the triplanar rock on steep ground */
  bomb: number
  triplanar: boolean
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
}

/** The look of a map by id. */
export function lookFor(mapId: string): MapLook {
  return mapId === 'bastions' ? LOOK_BASTIONS : LOOK_KEEP
}

/** sRGB luminance of a colour (0..255). */
export function lum(c: Rgb): number {
  return c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114
}
