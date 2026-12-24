// How each faction builds its wagons and breeds its oxen (pure): colours as 0xrrggbb.
import type { FactionId } from '../../core/index.ts'

export interface CaravanTheme {
  readonly wood: number
  readonly woodDark: number
  readonly metal: number
  readonly bright: number
  readonly clothA: number
  readonly clothB: number
  readonly trim: number
  readonly lamp: number
  /** Essence in glass, and the light of a good bargain. */
  readonly glow: number
  readonly sides: 'planks' | 'plates' | 'lapped' | 'slats'
  readonly cover: {
    /** 1: a round barrel; more: a pointed ridge; less: a flat top. */
    readonly peak: number
    readonly height: number
    /** How much the ends rise over the middle. */
    readonly ends: number
    /** Between two hoops the cloth hangs in (-) or is blown out (+). */
    readonly belly: number
    /** How far up the cloth is rolled at the sides, 0-1. */
    readonly open: number
    /** Every nth width of cloth is of the second colour. */
    readonly stripe: number
  }
  readonly ox: { readonly coat: number; readonly back: number; readonly points: number; readonly muzzle: number; readonly horn: 'up' | 'wide' | 'down' | 'tall'; readonly shag: number }
}

export const CARAVAN_THEMES: Readonly<Record<FactionId, CaravanTheme>> = {
  stone: {
    wood: 0x8a6c4b, woodDark: 0x5a432e, metal: 0x5a5852, bright: 0xa9804a, clothA: 0xb9ad8b, clothB: 0x747a5c, trim: 0x474c3b, lamp: 0xffc27a, glow: 0x5fae48,
    sides: 'planks', cover: { peak: 0.92, height: 1, ends: 0.04, belly: -0.03, open: 0.1, stripe: 3 },
    ox: { coat: 0x8b7a66, back: 0x6b5c4c, points: 0x3b322b, muzzle: 0x8d7f6f, horn: 'up', shag: 0.35 },
  },
  flame: {
    wood: 0x5e4232, woodDark: 0x35251f, metal: 0x5b5552, bright: 0xc08f45, clothA: 0x74382e, clothB: 0x3d3433, trim: 0x957640, lamp: 0xff9f4e, glow: 0xd8561f,
    sides: 'plates', cover: { peak: 1.55, height: 1.12, ends: 0.2, belly: -0.02, open: 0.16, stripe: 2 },
    ox: { coat: 0x3a2a24, back: 0x55382a, points: 0x1c1614, muzzle: 0x6b5a50, horn: 'wide', shag: 0.2 },
  },
  tide: {
    wood: 0xa79880, woodDark: 0x72685a, metal: 0x64716f, bright: 0xa8b8b6, clothA: 0xc4c6bd, clothB: 0x47697c, trim: 0x34505f, lamp: 0xffdda6, glow: 0x2f93ba,
    sides: 'lapped', cover: { peak: 0.72, height: 0.94, ends: 0.02, belly: 0.05, open: 0.12, stripe: 2 },
    ox: { coat: 0xa89f8e, back: 0x958a78, points: 0x8b8274, muzzle: 0x5d534c, horn: 'down', shag: 1 },
  },
  gale: {
    wood: 0xb49468, woodDark: 0x7d6448, metal: 0x70757a, bright: 0xb9bbb8, clothA: 0xcfc6b0, clothB: 0x71909f, trim: 0x9a7038, lamp: 0xffe0ae, glow: 0x8fb7c4,
    sides: 'slats', cover: { peak: 1.15, height: 1.16, ends: 0.12, belly: 0.03, open: 0.34, stripe: 4 },
    ox: { coat: 0x86603f, back: 0x6d4a2e, points: 0x452f20, muzzle: 0xa58f78, horn: 'tall', shag: 0.5 },
  },
}
