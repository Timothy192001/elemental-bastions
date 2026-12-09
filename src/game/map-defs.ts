// Map data (MASTER_PLAN 8.7): everything that makes one battlefield different from another, as plain
// numbers. No code runs here and nothing is imported at run time, so elements.ts and terrain.ts can
// start from the first map without an import loop. To add a map: copy BASTIONS below, change the
// numbers, give it a new id and add it to MAP_DEFS. maps.ts (`useMap`) switches the game to it, and
// `node --experimental-strip-types tools/maps/snapshot.ts <id>` prints its fingerprint.
import type { ElementId } from './elements.ts'

export interface Ridge {
  ax: number
  az: number
  bx: number
  bz: number
  // Crest height (m) and half width at the base (m).
  height: number
  width: number
}

export interface FlatZone {
  x: number
  z: number
  r: number
}

export type HazardZone = FlatZone & { kind: 'lava' | 'ice' }

export interface MapTerrain {
  /** Rolling hills: layers of smooth noise (height in m, wavelength in m). */
  hills: { amp: number; wave: number }[]
  /** Where in the endless noise this map's hills come from (a different seed = different hills). */
  seed: { x: number; z: number }
  /** Each city sits on flat raised ground, with a ramp down to the hills. */
  plateauHeight: number
  plateauRadius: number
  plateauRamp: number
  /** Hills climb into a rim past the edge of the playable field (starts rimInset m inside it). */
  rimHeight: number
  rimInset: number
  rimWidth: number
}

export interface MapDef {
  id: string
  /** Shown in the match setup. */
  name: string
  blurb: string
  /** Half the size of the drawn ground (m); the ground is a square from -worldHalf to worldHalf. */
  worldHalf: number
  /** Fighters stay inside this half size (m). */
  fieldLimit: number
  /** Where each city's core stands. Each city faces the centre of the field. */
  bases: Record<ElementId, { x: number; z: number }>
  terrain: MapTerrain
  /** Rocky ridges in the open ground (they split the flanks; leave the march lines open). */
  ridges: Ridge[]
  /** Lava pools and ice discs, outside the city walls and off the roads. */
  hazards: HazardZone[]
  /** The shallow moat round the Water city (r = outer shore, dry = the dry city floor inside), or none. */
  lagoon: { r: number; dry: number } | null
  /** Name of the Conquest post in the centre. */
  centrePost: string
}

/** Distance from the centre to each city in the first map (it doubled in December 2026; it was 52). */
const D = 104

/** The Four Bastions: the first map, four walled cities on the corners of a hilly square. */
export const BASTIONS: MapDef = {
  id: 'bastions',
  name: 'The Four Bastions',
  blurb: 'Four walled cities on the corners of rolling hills, with a shrine at the crossroads.',
  worldHalf: 180,
  fieldLimit: 156,
  bases: {
    earth: { x: -D, z: -D },
    fire: { x: D, z: -D },
    air: { x: -D, z: D },
    water: { x: D, z: D },
  },
  terrain: {
    hills: [
      { amp: 6.5, wave: 96 },
      { amp: 1.9, wave: 34 },
      { amp: 0.4, wave: 11 },
    ],
    seed: { x: 17.3, z: -4.1 },
    plateauHeight: 2.6,
    // wide enough for the walled cities (MASTER_PLAN 8.2: wall ring 44 m)
    plateauRadius: 54,
    plateauRamp: 20,
    rimHeight: 9,
    rimInset: 6,
    rimWidth: 26,
  },
  ridges: [
    { ax: -28, az: -66, bx: -8, bz: -40, height: 6, width: 6 },
    { ax: 30, az: 62, bx: 12, bz: 38, height: 6.5, width: 6 },
    { ax: 66, az: -30, bx: 40, bz: -10, height: 5.5, width: 5.5 },
    { ax: -64, az: 26, bx: -40, bz: 8, height: 6, width: 6 },
    { ax: -120, az: 10, bx: -96, bz: -14, height: 7, width: 7 },
    { ax: 118, az: -8, bx: 96, bz: 16, height: 7, width: 7 },
  ],
  hazards: [
    { x: 132, z: -48, r: 4.5, kind: 'lava' },
    { x: 48, z: -132, r: 3.6, kind: 'lava' },
    { x: 93, z: -39, r: 3.4, kind: 'lava' },
    { x: 132, z: 48, r: 4.6, kind: 'ice' },
    { x: 48, z: 132, r: 3.8, kind: 'ice' },
    { x: 39, z: 93, r: 3.5, kind: 'ice' },
  ],
  lagoon: { r: 60, dry: 46.5 },
  centrePost: 'Crossroads Shrine',
}

/** Every map, in the order the match setup lists them. */
export const MAP_DEFS: MapDef[] = [BASTIONS]

/** A saved map id that still exists, or the first map's id. */
export function normalizeMap(id: unknown): string {
  return (MAP_DEFS.find((m) => m.id === id) ?? BASTIONS).id
}
