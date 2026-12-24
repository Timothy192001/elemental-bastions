// Which creatures live in which faction's city, how many, and how big. Pure.
import type { FactionId } from '../../core/index.ts'

export type WildlifeQuality = 'low' | 'medium' | 'high'

export type CreatureKind =
  | 'kite' // Gale: large soaring raptors
  | 'swift' // Gale: small, quick, in loose parties round the roofs
  | 'petal' // Gale: blossom on the wind
  | 'moth' // Flame: ember-moths round the lamps
  | 'ember' // Flame: sparks off those lamps
  | 'wisp' // Tide: pockets of glowing frost
  | 'fish' // Tide: canal fish
  | 'butterfly' // Stone
  | 'dove' // Stone: courtyard birds

/** Creatures per quality, for a city of the starter base's size. */
export const POPULATION: Readonly<Record<FactionId, Partial<Record<CreatureKind, Record<WildlifeQuality, number>>>>> = {
  gale: {
    kite: { low: 5, medium: 7, high: 9 },
    swift: { low: 8, medium: 12, high: 16 },
    petal: { low: 70, medium: 120, high: 180 },
  },
  flame: {
    moth: { low: 16, medium: 24, high: 34 },
    ember: { low: 30, medium: 50, high: 80 },
  },
  tide: {
    wisp: { low: 8, medium: 11, high: 15 },
    fish: { low: 6, medium: 9, high: 12 },
  },
  stone: {
    butterfly: { low: 14, medium: 20, high: 28 },
    dove: { low: 9, medium: 13, high: 18 },
  },
}

/** Body length, metres, of an average one. */
export const SIZE: Readonly<Record<'kite' | 'swift' | 'dove' | 'moth' | 'butterfly' | 'fish', number>> = {
  kite: 0.62,
  swift: 0.19,
  dove: 0.32,
  // Real ones are half this; at a walker's camera distance those would be a pixel.
  moth: 0.075,
  butterfly: 0.07,
  fish: 0.46,
}

export const KITE = { height: [17, 34], radius: [9, 20], speed: [6.5, 8.5] } as const
export const SWIFT = { height: [8, 15], speed: 12, party: 4 } as const
export const PETAL = { box: 34, top: 9, wind: 1.5, fall: 0.42 } as const
export const EMBER = { life: [2.6, 5.2], rise: 0.55 } as const
/** Gravity, how high a fish leaps, how deep it swims, and how long a splash lasts. */
export const FISH = { g: 9.8, leap: [0.5, 0.95], depth: 0.3, period: [7, 17], ring: 1.5, drops: 9 } as const
/** Doves: how near someone may come (m), how fast they fly, how far they go. */
export const DOVE = { scare: 3.4, speed: 7, away: 9, hop: 0.17 } as const
/** Water narrower than this holds no fish. */
export const MIN_WATER = 0.9
