// What each faction's city has for liquids, as plain numbers: tide coast and ice, forge melt, mossy canals and basins,
// cloud-sea and springs. Pure: no Three, no DOM. A new liquid is a new entry here, no shader code.
import { FACTION_IDS, type FactionId } from '../../core/index.ts'

/** Which shader draws it. Liquids of one family share one program. */
export type LiquidFamily = 'water' | 'ice' | 'lava' | 'cloud'

export type LiquidId = 'coast' | 'ice' | 'forge' | 'crucible' | 'canal' | 'basin' | 'cloudsea' | 'mist' | 'spring'

export type LiquidQuality = 'low' | 'medium' | 'high'

/** Colours are 0xrrggbb. Every number in `knobs` is a uniform of its family (see `KNOBS`). */
export interface LiquidLook {
  id: LiquidId
  faction: FactionId
  family: LiquidFamily
  /** deep, light and third colour: moss (water), frost (ice), the hottest melt (lava), silver edge (cloud) */
  colors: readonly [number, number, number]
  /** repeats of the noise picture a metre, for its three layers */
  scale: readonly [number, number, number]
  /** metres a second each layer drifts, [across, along]; the fourth is the third layer's second copy */
  drift: readonly [Pair, Pair, Pair, Pair]
  /** metres the surface heaves up and down */
  swell: number
  knobs: Readonly<Record<string, number>>
}
type Pair = readonly [number, number]

/** The numbers each family's shader reads. Every look of a family gives all of them (tested). */
export const KNOBS: Readonly<Record<LiquidFamily, readonly string[]>> = {
  // ripple: how steep; ring: rings running out from the middle; depth: metres to the bed; caustic, moss, foam: 0..1;
  // clear: cover over the bed straight down; mirror: how much of the sky it gives back
  water: ['ripple', 'ring', 'depth', 'caustic', 'moss', 'foam', 'clear', 'mirror'],
  // frost: how much is frosted white; lead: how wide the cracks open to the sea; cover; mirror
  ice: ['frost', 'lead', 'depth', 'cover', 'mirror'],
  // melt: 0..1 how much lies open; seam: width of the glowing cracks; glow: brightness; gloss: how glassy the crust is
  lava: ['melt', 'seam', 'glow', 'gloss'],
  // cover: thickness at its densest; gap: 0..1 how much is torn open; billow: how rounded it is lit
  cloud: ['cover', 'gap', 'billow'],
}

const STILL: Pair = [0, 0]

export const LIQUIDS: Readonly<Record<LiquidId, LiquidLook>> = {
  coast: {
    id: 'coast', faction: 'tide', family: 'water',
    colors: [0x0e4a5f, 0x62b3ba, 0x3f7f72],
    scale: [0.16, 0.37, 0.3],
    drift: [[0.1, 0.34], [-0.16, 0.1], [0.05, 0.07], [-0.06, 0.04]],
    swell: 0.045,
    knobs: { ripple: 1.15, ring: 0, depth: 1.1, caustic: 0.75, moss: 0.05, foam: 1, clear: 0.5, mirror: 0.8 },
  },
  ice: {
    id: 'ice', faction: 'tide', family: 'ice',
    colors: [0x15607c, 0x9fdcea, 0xeaf6fa],
    scale: [0.085, 0.31, 0.24],
    drift: [STILL, STILL, [0.05, 0.12], STILL],
    swell: 0,
    knobs: { frost: 0.3, lead: 0.07, depth: 0.4, cover: 0.74, mirror: 0.6 },
  },
  forge: {
    id: 'forge', faction: 'flame', family: 'lava',
    colors: [0x14100f, 0xff420a, 0xffa838],
    scale: [0.24, 0.13, 0.17],
    drift: [[0, 0.085], [0.012, 0.05], [0.01, 0.12], STILL],
    swell: 0,
    knobs: { melt: 0.2, seam: 0.11, glow: 1.7, gloss: 0.7 },
  },
  crucible: {
    id: 'crucible', faction: 'flame', family: 'lava',
    colors: [0x1c0f0b, 0xff4c0c, 0xffb648],
    scale: [0.34, 0.16, 0.2],
    drift: [[0.03, 0.04], [0.02, -0.03], [-0.05, 0.05], STILL],
    swell: 0.012,
    knobs: { melt: 0.42, seam: 0.16, glow: 1.9, gloss: 0.5 },
  },
  canal: {
    id: 'canal', faction: 'stone', family: 'water',
    colors: [0x24483a, 0x8fb29a, 0x4c6a2a],
    scale: [0.3, 0.62, 0.42],
    drift: [[0.02, 0.42], [-0.05, 0.26], [0.03, 0.09], [-0.04, 0.05]],
    swell: 0,
    knobs: { ripple: 0.75, ring: 0, depth: 0.55, caustic: 0.5, moss: 0.85, foam: 0.22, clear: 0.4, mirror: 0.5 },
  },
  basin: {
    id: 'basin', faction: 'stone', family: 'water',
    colors: [0x2b5148, 0x9dbfae, 0x557233],
    scale: [0.34, 0.7, 0.5],
    drift: [[0.03, 0.04], [-0.04, 0.02], [0.04, 0.03], [-0.03, 0.05]],
    swell: 0,
    knobs: { ripple: 0.3, ring: 0.16, depth: 0.45, caustic: 0.6, moss: 0.45, foam: 0, clear: 0.34, mirror: 0.6 },
  },
  cloudsea: {
    id: 'cloudsea', faction: 'gale', family: 'cloud',
    colors: [0x6c88a2, 0xf4f7fa, 0xfff1da],
    scale: [0.021, 0.056, 0.13],
    drift: [[0.35, 0.8], [0.7, 0.45], [-0.3, 0.6], STILL],
    swell: 2.6,
    knobs: { cover: 0.97, gap: 0.34, billow: 4.5 },
  },
  mist: {
    id: 'mist', faction: 'gale', family: 'cloud',
    colors: [0xb4c4cd, 0xf6fafc, 0xffffff],
    scale: [0.16, 0.39, 0.8],
    drift: [[0.03, 0.2], [-0.05, 0.13], [0.06, 0.24], STILL],
    swell: 0.05,
    knobs: { cover: 0.6, gap: 0.52, billow: 0.8 },
  },
  spring: {
    id: 'spring', faction: 'gale', family: 'water',
    colors: [0x4d8c9c, 0xcdeef0, 0x86a058],
    scale: [0.4, 0.85, 0.55],
    drift: [[0.03, 0.3], [-0.07, 0.2], [0.05, 0.09], [-0.05, 0.06]],
    swell: 0,
    knobs: { ripple: 0.6, ring: 0, depth: 0.35, caustic: 0.8, moss: 0.12, foam: 0.12, clear: 0.24, mirror: 0.65 },
  },
}

export const LIQUID_IDS = Object.keys(LIQUIDS) as LiquidId[]

/** What a faction's city uses: in its channels, in pools and troughs, and lying open round it. */
export const FACTION_LIQUIDS: Readonly<Record<FactionId, { channel: LiquidId; pool: LiquidId; open: LiquidId }>> = {
  tide: { channel: 'coast', pool: 'ice', open: 'coast' },
  flame: { channel: 'forge', pool: 'crucible', open: 'forge' },
  stone: { channel: 'canal', pool: 'basin', open: 'canal' },
  gale: { channel: 'mist', pool: 'spring', open: 'cloudsea' },
}

export function factionLiquids(faction: FactionId): LiquidLook[] {
  if (!FACTION_IDS.includes(faction)) throw new Error(`No faction ${String(faction)}`)
  return LIQUID_IDS.map((id) => LIQUIDS[id]).filter((l) => l.faction === faction)
}

/** Seconds after which the shader's clock starts again. Every sine in it turns a whole number of hundredths of a radian
 *  a second, so nothing jumps when it does. */
export const CLOCK = Math.PI * 200

const fract = (v: number): number => v - Math.floor(v)

/** How far a layer's picture has drifted, in repeats of itself, 0..1: worked out here and not in the shader, so it stays
 *  exact on phones however long a match runs. */
export function layerShift(look: LiquidLook, layer: 0 | 1 | 2 | 3, seconds: number): [number, number] {
  const scale = look.scale[Math.min(layer, 2)]
  const [x, y] = look.drift[layer]
  return [fract(x * scale * seconds), fract(y * scale * seconds)]
}
