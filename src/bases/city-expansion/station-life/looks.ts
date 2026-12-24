// What each faction's townspeople and stations are coloured like (0xrrggbb; pure).
import type { FactionId } from '../../core/index.ts'
import { BASE_THEMES } from '../../layout/index.ts'

export interface TownLook {
  /** Coats, robes and shirts of the townspeople, one after another. */
  cloths: readonly number[]
  under: number
  trim: number
  leather: number
  /** The soldiers' training clothes and their belts. */
  gi: number
  belt: number
  stone: number
  wood: number
  iron: number
  /** The awnings' two stripes. */
  awning: readonly [number, number]
  lantern: number
}

export const LOOKS: Readonly<Record<FactionId, TownLook>> = {
  stone: {
    belt: 0x3f6b3a, cloths: [0x5b7044, 0x8a6a42, 0x6d6656, 0x3f5a48, 0xa38a58], under: 0x453c30, trim: 0xc9b27a, leather: 0x4d3620,
    gi: 0xb9ad92, stone: BASE_THEMES.stone.palette.wall, wood: 0x7b5a38, iron: 0x43474a, awning: [0x4f7a3c, 0xd9cda6], lantern: 0xffc46a,
  },
  tide: {
    belt: 0x2a628a, cloths: [0x3f78a4, 0x8fb0bf, 0x2f5674, 0x5e8f96, 0xc3d2d6], under: 0x2b3c4c, trim: 0xe4eef0, leather: 0x51443a,
    gi: 0xc9d6dc, stone: 0xb9ccd4, wood: 0x746153, iron: 0x515d66, awning: [0x2b73a8, 0xe6f0f2], lantern: 0xa8e6ff,
  },
  flame: {
    belt: 0x9e2c24, cloths: [0x94302a, 0x5a4844, 0xa8622e, 0x6b2622, 0x837060], under: 0x2d2523, trim: 0xe0a24c, leather: 0x3a271c,
    gi: 0xa8998a, stone: 0x5a5350, wood: 0x5e4230, iron: 0x3b3838, awning: [0xa8261f, 0xe0bd86], lantern: 0xff9a45,
  },
  gale: {
    belt: 0x7f95a5, cloths: [0xc9a85e, 0x8c9fac, 0xb8bfae, 0x6d8294, 0xd0c6ae], under: 0x59636c, trim: 0xf2ead2, leather: 0x6d563c,
    gi: 0xdad8cc, stone: BASE_THEMES.gale.palette.wall, wood: 0x9b7d55, iron: 0x59626a, awning: [0x8fa6b6, 0xf3efe2], lantern: 0xffe0a0,
  },
}

export const SKINS = [0xc98f68, 0x8a5a3c, 0xe0ad86, 0x6b432c, 0xb57b52] as const
export const HAIRS = [0x1c1512, 0x3a2416, 0x5a4a40, 0x120f10, 0x8b8078] as const
