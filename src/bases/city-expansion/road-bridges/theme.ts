// What each faction's roads, channels and bridges are made of. Data only.
import type { FactionId } from '../../core/index.ts'

export type ArchShape = 'round' | 'pointed' | 'low' | 'open'

export interface GapTheme {
  name: string
  half: number
  /** How far down the banks go, and where water, magma or mist lies. */
  depth: number
  level: number
  /** Cut stone, or rock left as it was found. */
  walls: 'cut' | 'rock'
  /** How far rock juts out and back. */
  rough: number
}

export interface BridgeTheme {
  arch: ArchShape
  /** The crown of a road bridge above the road; a stepped footbridge climbs half as high again. */
  rise: number
  /** Where the arch springs, and how thick the bridge is over its middle. */
  spring: number
  crown: number
}

export interface RoadPalette {
  cobble: number
  joint: number
  slab: number
  kerb: number
  wall: number
  trim: number
  rock: number
  metal: number
  timber: number
  /** Inlay lines in the plazas' medallion. */
  inlay: number
  /** Moss, ash, lichen or frost. */
  settle: number
  fluidDeep: number
  fluidLight: number
  glow: number
}

export interface RoadTheme {
  gap: Readonly<GapTheme>
  bridge: Readonly<BridgeTheme>
  /** Stones across one tile of cobbles, how irregular, how polished. */
  cut: Readonly<{ across: number; jitter: number; joint: number; gloss: number; uneven: number }>
  palette: Readonly<RoadPalette>
  settleShare: number
}

export const ROAD_THEMES: Readonly<Record<FactionId, Readonly<RoadTheme>>> = {
  stone: {
    gap: { name: 'ravine', half: 6, depth: 6.2, level: -5.2, walls: 'rock', rough: 0.75 },
    bridge: { arch: 'round', rise: 1.5, spring: -3.3, crown: 0.95 },
    cut: { across: 7, jitter: 0.72, joint: 0.075, gloss: 0, uneven: 0.36 },
    palette: {
      cobble: 0x8d8675, joint: 0x47452f, slab: 0x9b9583, kerb: 0xa8a18e, wall: 0x8b8676, trim: 0xaaa390, rock: 0x6f6654, metal: 0x4d4b46,
      timber: 0x6e5337, inlay: 0x4e6b45, settle: 0x5b6c32, fluidDeep: 0x2c3a2c, fluidLight: 0x7f9478, glow: 0xffd48a,
    },
    settleShare: 0.75,
  },
  flame: {
    gap: { name: 'lava trench', half: 3.8, depth: 3.4, level: -2.3, walls: 'rock', rough: 0.45 },
    bridge: { arch: 'pointed', rise: 1.3, spring: -1.9, crown: 0.8 },
    cut: { across: 6, jitter: 0.3, joint: 0.06, gloss: 0.16, uneven: 0.3 },
    palette: {
      cobble: 0x544d4b, joint: 0x1c1615, slab: 0x635b58, kerb: 0x6f6560, wall: 0x514846, trim: 0x796c66, rock: 0x3a3230, metal: 0x453d39,
      timber: 0x3d2a20, inlay: 0x93402a, settle: 0x2c2726, fluidDeep: 0x1d1210, fluidLight: 0x4b2a20, glow: 0xff6a1e,
    },
    settleShare: 0.5,
  },
  gale: {
    gap: { name: 'sky gap', half: 7, depth: 15, level: -13, walls: 'rock', rough: 1.1 },
    bridge: { arch: 'open', rise: 1.6, spring: -5.6, crown: 0.62 },
    cut: { across: 9, jitter: 0.2, joint: 0.07, gloss: 0.05, uneven: 0.22 },
    palette: {
      cobble: 0xbab09a, joint: 0x7d745f, slab: 0xcdc4b0, kerb: 0xd6cebc, wall: 0xc4bba7, trim: 0xe0d9c9, rock: 0x9b8f7b, metal: 0x8a6a45,
      timber: 0x86694a, inlay: 0x5d7f96, settle: 0x8d9164, fluidDeep: 0xaebdca, fluidLight: 0xf2f5f7, glow: 0xffe3a6,
    },
    settleShare: 0.4,
  },
  tide: {
    gap: { name: 'canal', half: 4.2, depth: 2.4, level: -0.95, walls: 'cut', rough: 0 },
    bridge: { arch: 'low', rise: 1.25, spring: -0.75, crown: 0.62 },
    cut: { across: 8, jitter: 0.5, joint: 0.06, gloss: 0.24, uneven: 0.2 },
    palette: {
      cobble: 0x8496a0, joint: 0x45565f, slab: 0xa5b5bc, kerb: 0xb4c2c8, wall: 0x9cacb4, trim: 0xc6d2d6, rock: 0x71828a, metal: 0x47555e,
      timber: 0x75695c, inlay: 0x2b6c98, settle: 0xe1ebee, fluidDeep: 0x0f4358, fluidLight: 0x4fa3b8, glow: 0x7fd4ff,
    },
    settleShare: 0.55,
  },
}
