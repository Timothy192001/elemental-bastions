// Every number of the plugin (pure). The liquids' own looks are `city-water-reflections`'s (OV-76); here is what holds
// them, what stands in each city, and what the kerbs are made of.
import type { FactionId } from '../../bases/core/index.ts'
import type { LiquidId, LiquidQuality } from '../../bases/city-expansion/city-water-reflections/index.ts'

/** With Reduce motion the liquids run at this share of their speed. */
export const CALM = 0.35

/** The stone rim round a liquid (m). `width` and `height` of the rim; the liquid and its bed under the brim; a flat slab
 *  round its foot that one can step on. */
export const KERB = { width: 0.42, height: 0.46, bevel: 0.05, level: 0.32, bed: 0.04, slab: 0.3, thick: 0.02 } as const

/** Inside of the rims (m): a trough the liquid runs along, and a round basin. */
export const TROUGH = { width: 1.5, length: 6.4 } as const
export const BASIN = { radius: 1.55, sides: 40 } as const

/** What lies in them. `sheet`: a second one over the basin's: Tide's ice floe, Gale's mist. */
export interface Fill {
  trough: LiquidId
  basin: LiquidId
  sheet?: { liquid: LiquidId; radius: number; ragged: number; rise: number }
}
export const FILLS: Readonly<Record<FactionId, Fill>> = {
  // (the ice lies clear of the water, which heaves by 4.5 cm)
  tide: { trough: 'coast', basin: 'coast', sheet: { liquid: 'ice', radius: 1.34, ragged: 0.45, rise: 0.055 } },
  flame: { trough: 'forge', basin: 'crucible' },
  stone: { trough: 'canal', basin: 'basin' },
  gale: { trough: 'spring', basin: 'spring', sheet: { liquid: 'mist', radius: 1.5, ragged: 0, rise: 0.09 } },
}

/** The match field's plain canals and gutters, and what runs in them instead. `rise`: over the old surface (m). */
export const FIELD = { canal: { liquid: 'coast', rise: 0.03 }, gutter: { liquid: 'forge', rise: 0.005 } } as const satisfies
  Record<string, { liquid: LiquidId; rise: number }>

/** What a kerb is made of: clear ice with frost on it, cracked basalt, banded rock, veined marble. */
export type AccentKind = 'ice' | 'basalt' | 'strata' | 'marble'

export interface AccentLook {
  kind: AccentKind
  /** 0xrrggbb: the ground tone, the light one, and frost / glow / moss / vein */
  colors: readonly [number, number, number]
  roughness: number
}
export const ACCENTS: Readonly<Record<FactionId, AccentLook>> = {
  tide: { kind: 'ice', colors: [0x1d6e8e, 0xa9e2f0, 0xeef8fc], roughness: 0.1 },
  flame: { kind: 'basalt', colors: [0x1b1716, 0x4a403c, 0xff5a14], roughness: 0.62 },
  stone: { kind: 'strata', colors: [0x6e6656, 0xb3a888, 0x5b7238], roughness: 0.82 },
  gale: { kind: 'marble', colors: [0xb9c4c6, 0xf1f2ec, 0x6f8d92], roughness: 0.34 },
}

/** The shorter shaders on phones and on Low. Settled when a scene is built: another one would be compiled mid-game. */
export const qualityFor = (phone: boolean, tier: string): LiquidQuality => (phone || tier === 'low' ? 'low' : tier === 'high' ? 'high' : 'medium')
