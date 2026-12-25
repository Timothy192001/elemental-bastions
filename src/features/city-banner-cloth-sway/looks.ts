// Every size and colour of the cloth (pure). Colours are the factions' own tokens (src/art/faction-tokens.ts).
import { FACTION_TOKENS, type Hex } from '../../art/faction-tokens.ts'
import type { FactionId } from '../../bases/core/index.ts'

export type ClothQuality = 'low' | 'medium' | 'high'
export type ClothKind = 'tapestry' | 'banner' | 'pennant'

export interface ClothSize {
  /** metres across */
  width: number
  /** The picture from the bar down: a head with the emblem, a middle that repeats without a seam, and the hem. */
  head: number
  middle: number
  hem: number
}

export const SIZES: Readonly<Record<ClothKind, ClothSize>> = {
  tapestry: { width: 2.2, head: 2.2, middle: 0.5, hem: 0.75 },
  banner: { width: 1.4, head: 1.5, middle: 0.5, hem: 0.9 },
  // (its chevrons run through head, middle and hem: always one middle)
  pennant: { width: 0.75, head: 1, middle: 0.5, hem: 1 },
}
export const KINDS = Object.keys(SIZES) as ClothKind[]

/** How long a cloth is that is `scale` times its picture's size and has `middles` middles. */
export const clothLength = (kind: ClothKind, scale: number, middles: number): number => {
  const s = SIZES[kind]
  return scale * (s.head + middles * s.middle + s.hem)
}

/** The picture's side in pixels, and the metres between the rows of corners that carry the ripples. */
export const DETAIL: Readonly<Record<ClothQuality, { picture: number; row: number; column: number; round: number }>> = {
  low: { picture: 512, row: 0.36, column: 0.5, round: 5 },
  medium: { picture: 1024, row: 0.19, column: 0.24, round: 8 },
  high: { picture: 1024, row: 0.14, column: 0.18, round: 10 },
}

export interface ClothLook {
  field: Hex
  /** the emblem and the frieze */
  thread: Hex
  gold: Hex
  iron: Hex
  /** the metal of the broad braid; the narrow cord beside it is of the other */
  braid: 'gold' | 'iron'
  /** what the weather leaves on the hem */
  dust: Hex
  /** how hard the wind blows there */
  wind: number
}

const look = (f: FactionId, braid: ClothLook['braid'], wind: number): ClothLook => {
  const t = FACTION_TOKENS[f]
  return { field: t.details.banner, thread: t.hud.accent, gold: t.hud.border, iron: t.materials.metal.albedo, braid, dust: t.details.weathering, wind }
}

export const LOOKS: Readonly<Record<FactionId, ClothLook>> = {
  flame: look('flame', 'gold', 0.95),
  tide: look('tide', 'iron', 0.85),
  stone: look('stone', 'iron', 0.75),
  gale: look('gale', 'gold', 1.25),
}

/** With Reduce motion the wind goes at this share of its pace. */
export const CALM = 0.35
