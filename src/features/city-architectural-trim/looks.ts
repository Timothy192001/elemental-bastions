// Every number of the trim: which pieces a faction has, where they go, what they are made of. Pure.
import type { FactionId } from '../../bases/core/index.ts'
import type { Survey } from './survey.ts'
import type { SurfaceKind } from './surfaces.ts'

export type Place = keyof Survey

export interface PieceLook {
  /** what is drawn (shapes.ts) */
  shape: 'iron-eave' | 'iron-cresting' | 'iron-horn' | 'scorched-lintel' | 'icicles' | 'frost-crest' | 'ice-timber' | 'stepped-cornice'
    | 'relief-lintel' | 'relief-panel' | 'cedar-eave' | 'limestone-finial' | 'limestone-ridge' | 'limestone-lintel'
  place: Place
  surface: SurfaceKind
  /** Metres one piece covers as drawn; a run or a row is filled with whole pieces, each stretched a little. */
  long: number
  /** Metres left free at each end of a run, or (below 0) by which it goes on past its ends. */
  inset?: number
  /** Metres an opening's piece stands out past it on each side. */
  wider?: number
  /** How much taller or shorter than drawn: from, to. */
  tall?: readonly [number, number]
}

export interface SurfaceLook {
  /** the light and the dark of it */
  tones: readonly [number, number]
  /** what gathers in its hollows */
  hollow: number
  rough: number
  metal: number
  /** how deep its relief reads */
  relief: number
}

export const PIECES: Readonly<Record<FactionId, readonly PieceLook[]>> = {
  flame: [
    { shape: 'iron-eave', place: 'eaves', surface: 'iron', long: 0.92 },
    { shape: 'iron-cresting', place: 'ridges', surface: 'iron', long: 0.56, inset: 0.6 },
    { shape: 'iron-horn', place: 'corners', surface: 'iron', long: 0.24 },
    { shape: 'scorched-lintel', place: 'openings', surface: 'scorched', long: 1.5, wider: 0.2 },
  ],
  tide: [
    { shape: 'icicles', place: 'eaves', surface: 'ice', long: 0.8, tall: [0.55, 1.25] },
    { shape: 'frost-crest', place: 'ridges', surface: 'ice', long: 0.72, inset: 0.5, tall: [0.7, 1.15] },
    { shape: 'ice-timber', place: 'barges', surface: 'frosted-timber', long: 0.84, inset: 0.05 },
  ],
  stone: [
    { shape: 'stepped-cornice', place: 'heads', surface: 'sandstone', long: 1.2, inset: -0.24 },
    { shape: 'relief-lintel', place: 'openings', surface: 'sandstone', long: 1.5, wider: 0.2 },
    { shape: 'relief-panel', place: 'aprons', surface: 'sandstone', long: 0.96 },
  ],
  gale: [
    { shape: 'cedar-eave', place: 'eaves', surface: 'cedar', long: 0.8 },
    { shape: 'limestone-finial', place: 'corners', surface: 'limestone', long: 0.24 },
    { shape: 'limestone-ridge', place: 'ridges', surface: 'limestone', long: 1.7, inset: 0.8 },
    { shape: 'limestone-lintel', place: 'openings', surface: 'limestone', long: 1.5, wider: 0.18 },
  ],
}

export const SURFACES: Readonly<Record<SurfaceKind, SurfaceLook>> = {
  iron: { tones: [0x6a6561, 0x3a3533], hollow: 0x5a3322, rough: 0.5, metal: 0.62, relief: 1 },
  scorched: { tones: [0xa8988c, 0x6e605a], hollow: 0x2c2422, rough: 0.9, metal: 0, relief: 1 },
  ice: { tones: [0xe9f7ff, 0xa9d3ea], hollow: 0x7fb4d6, rough: 0.2, metal: 0, relief: 0.8 },
  'frosted-timber': { tones: [0x9cb4c2, 0x5f7887], hollow: 0xdcecf3, rough: 0.72, metal: 0, relief: 1 },
  sandstone: { tones: [0xd3ad80, 0xab7c55], hollow: 0x7d5338, rough: 0.9, metal: 0, relief: 1 },
  cedar: { tones: [0xb77a4c, 0x84502f], hollow: 0x4a2b19, rough: 0.7, metal: 0, relief: 1 },
  limestone: { tones: [0xf0e8d6, 0xcfc3ab], hollow: 0xa09680, rough: 0.82, metal: 0, relief: 0.9 },
}

/** By the city's quality: metres from the eye to a building's middle within which it is dressed (it lets go `back`
 *  metres later), the most copies of one piece, and pixels a side of a surface. */
export const BUDGET = {
  back: 3,
  low: { range: 15, most: 260, pixels: 128 },
  medium: { range: 27, most: 420, pixels: 256 },
  high: { range: 36, most: 640, pixels: 256 },
} as const
