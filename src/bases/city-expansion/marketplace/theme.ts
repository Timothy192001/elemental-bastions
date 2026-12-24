// How each faction builds and dresses its Marketplace (pure): colours as 0xrrggbb and the words `stalls.ts` builds from.
import type { FactionId } from '../../core/index.ts'
import type { MerchantId } from './goods.ts'

export interface MarketTheme {
  readonly wood: number
  readonly woodDark: number
  readonly stone: number
  readonly iron: number
  /** Bright fittings: bronze, brass, silver, pewter. */
  readonly bright: number
  readonly clothA: number
  readonly clothB: number
  readonly trim: number
  readonly rope: number
  readonly lamp: number
  /** Essence in glass. */
  readonly glow: number
  readonly canopy: 'gable' | 'swept' | 'shell' | 'sail'
  readonly front: 'blocks' | 'plates' | 'lapped' | 'slats'
  readonly hem: 'square' | 'point' | 'round' | 'slant'
  readonly centre: 'well' | 'brazier' | 'fountain' | 'vane'
  /** The cloth over each counter. */
  readonly runner: Readonly<Record<MerchantId, number>>
}

export const MARKET_THEMES: Readonly<Record<FactionId, MarketTheme>> = {
  stone: {
    wood: 0x86694a, woodDark: 0x5c452f, stone: 0x8b8c80, iron: 0x54524c, bright: 0xa9804a, clothA: 0x747a5c, clothB: 0xc2b697, trim: 0x474c3b, rope: 0x9c8659,
    lamp: 0xffc27a, glow: 0x4f9a3c, canopy: 'gable', front: 'blocks', hem: 'square', centre: 'well',
    runner: { quartermaster: 0x5d5236, broker: 0x4a4b46, alchemist: 0x4a5f50, weaver: 0x7a4a34, trader: 0x8a6c34 },
  },
  flame: {
    wood: 0x5a3f31, woodDark: 0x35251f, stone: 0x565050, iron: 0x3b3837, bright: 0xc08f45, clothA: 0x8f463a, clothB: 0x4a3f3d, trim: 0xa8884f, rope: 0x7d6240,
    lamp: 0xff9f4e, glow: 0xc4481a, canopy: 'swept', front: 'plates', hem: 'point', centre: 'brazier',
    runner: { quartermaster: 0x5b3524, broker: 0x2f2a2b, alchemist: 0x6b3f45, weaver: 0x8c4a1f, trader: 0x7d5a26 },
  },
  tide: {
    wood: 0xa79880, woodDark: 0x72685a, stone: 0xc2ccca, iron: 0x61706f, bright: 0xa8b8b6, clothA: 0x567d92, clothB: 0xd9dbd2, trim: 0x34505f, rope: 0xb7ab8d,
    lamp: 0xffdda6, glow: 0x2a86ab, canopy: 'shell', front: 'lapped', hem: 'round', centre: 'fountain',
    runner: { quartermaster: 0x3f5560, broker: 0x33424c, alchemist: 0x456a6e, weaver: 0x4b5d80, trader: 0x8d7a50 },
  },
  gale: {
    wood: 0xb49468, woodDark: 0x7d6448, stone: 0xbdb5a2, iron: 0x6d7174, bright: 0xb9bbb8, clothA: 0xe8e0cc, clothB: 0x89a5b4, trim: 0xc68b3c, rope: 0xc0ab80,
    lamp: 0xffe0ae, glow: 0x86a9b5, canopy: 'sail', front: 'slats', hem: 'slant', centre: 'vane',
    runner: { quartermaster: 0x7c7458, broker: 0x59666e, alchemist: 0x5b7f86, weaver: 0xb06a33, trader: 0xb09150 },
  },
}
