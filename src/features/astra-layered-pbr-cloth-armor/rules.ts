// Pure: which outfit material gets which layer, and every number the layers use. No three.js, no page.

export type Layer = 'cloth' | 'leather' | 'armour' | 'metal'
export const LAYERS: readonly Layer[] = ['cloth', 'leather', 'armour', 'metal']

/** Skin, eyes, hair and the far crowd's one merged material keep what they have. */
const SKIP = /skin|eye|hair|beard|brow|lash|lid|crowd|teeth|mouth|glow|fx/

/**
 * The layer for a material by its name, as character-forge's fighters (coat, under, wrap, leather, guard, armour,
 * metal, trim), the character designer's gear (gear_cloth, gear_plate, gear_metal, gear_forge_*) and the older
 * samurai (`*_lacquer`) name them. null: left alone.
 */
export function layerOf(name: string): Layer | null {
  const n = name.toLowerCase()
  if (!n || SKIP.test(n)) return null
  if (/leather|strap|belt|boot|glove/.test(n)) return 'leather'
  if (/^(guard|armou?r)|gear_plate|lacquer|plate|cuirass|tasset|pauldron/.test(n)) return 'armour'
  if (/^(trim|metal|gold|buckle|rivet)|gear_metal|_gold$|iron|steel|brass/.test(n)) return 'metal'
  if (/^(coat|under|wrap|hood|robe|tunic|sash|cloak|cape|scarf|band)|cloth|fabric|silk|cotton/.test(n)) return 'cloth'
  return null
}

export interface LayerLook {
  /** how many times the detail tile repeats in a metre */
  repeat: number
  /** the tile's full height in metres (yarn, pebble, groove) */
  depth: number
  /** worn band at the edges, mm (its jagged line moves from 0.45x to 1.55x of it) */
  wear: number
  /** stitch row: distance from the edge, mm; 0 = none */
  stitchAt: number
  /** a stitch and its gap, mm */
  stitchPitch: number
  /** dust towards the ground, 0..1 at the feet */
  dust: number
}

/**
 * Real sizes, a little coarse so they read on screen: a 2 mm yarn (16 a tile), 2 mm pebbles (22 a tile), a 9 cm patch
 * of worked steel; the macro noise (tone, grime, chips, dust) repeats every 42 cm.
 */
export const LOOK: Readonly<Record<Layer, LayerLook>> = {
  cloth: { repeat: 1 / 0.032, depth: 0.00045, wear: 3.5, stitchAt: 6, stitchPitch: 4.2, dust: 0.36 },
  leather: { repeat: 1 / 0.044, depth: 0.00035, wear: 2.6, stitchAt: 3.6, stitchPitch: 3.4, dust: 0.26 },
  armour: { repeat: 1 / 0.09, depth: 0.00022, wear: 6.5, stitchAt: 0, stitchPitch: 1, dust: 0.18 },
  metal: { repeat: 1 / 0.065, depth: 0.00016, wear: 3.2, stitchAt: 0, stitchPitch: 1, dust: 0.1 },
}

export const MACRO_REPEAT = 1 / 0.42

/** waxed linen thread on leather (linear) */
export const THREAD = [0.47, 0.39, 0.27] as const
/** bare steel where lacquer and paint have worn through (linear albedo for metalness 1) */
export const STEEL = [0.56, 0.57, 0.58] as const

export type Quality = 'auto' | 'low' | 'medium' | 'high'

/**
 * How much of the layer runs: 0 none (Low: nothing is patched, and anything patched before does nothing), 1 one
 * projection a pixel (Medium, and Auto on a phone), 2 three blended projections (High, Auto on a computer).
 */
export function levelFor(quality: Quality, touch: boolean): 0 | 1 | 2 {
  if (quality === 'low') return 0
  if (quality === 'medium') return 1
  if (quality === 'high') return 2
  return touch ? 1 : 2
}

/** Pixels a side of the detail tiles: 256 on a phone or at Medium, 512 otherwise. Decided once at start-up. */
export const tileSizeFor = (quality: Quality, touch: boolean): number => (touch || quality === 'medium' || quality === 'low' ? 256 : 512)
