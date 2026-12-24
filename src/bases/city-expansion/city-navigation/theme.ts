// How each faction makes its maps and its signposts. Colours are 0xrrggbb.
import type { FactionId } from '../../core/index.ts'

export interface NavTheme {
  /** The map: ground outside the walls and in, streets, buildings, the marked ones, walls, water, ink. */
  field: number
  ground: number
  court: number
  road: number
  block: number
  keyBlock: number
  wall: number
  water: number
  ink: number
  /** The dial's metal, dark to bright, and what the way and the waypoint are drawn in. */
  metal: readonly [number, number, number]
  accent: number
  /** The signpost. */
  post: 'pillar' | 'column' | 'mast' | 'pile'
  topper: 'lantern' | 'brazier' | 'vane-lamp' | 'shell-lamp'
  stone: readonly [number, number]
  wood: readonly [number, number]
  iron: number
  letters: number
  glow: number
}

export const NAV_THEMES: Readonly<Record<FactionId, Readonly<NavTheme>>> = {
  stone: {
    field: 0x2b2e24, ground: 0x6b6650, court: 0x8a8266, road: 0xa89e80, block: 0x4a4a3b, keyBlock: 0x2f3a2c, wall: 0x23261f,
    water: 0x3f6a60, ink: 0x15170f, metal: [0x3a2f1a, 0x8a713f, 0xe6cf92], accent: 0x9be36a,
    post: 'pillar', topper: 'lantern', stone: [0x86826f, 0x4f5242], wood: [0x8a6b45, 0x46321f], iron: 0x575852, letters: 0xf0e6c4, glow: 0xffc979,
  },
  flame: {
    field: 0x1c1514, ground: 0x4d3d37, court: 0x6b544a, road: 0x8a7164, block: 0x2f2423, keyBlock: 0x6e2a22, wall: 0x120d0d,
    water: 0xc4511c, ink: 0x0c0707, metal: [0x2a1512, 0x8a4a2c, 0xf0b07a], accent: 0xff9348,
    post: 'column', topper: 'brazier', stone: [0x5b504c, 0x2c2726], wood: [0x6a4738, 0x2c1d18], iron: 0x4e4744, letters: 0xffc48a, glow: 0xff6a22,
  },
  gale: {
    field: 0x3f4738, ground: 0x8f8c6b, court: 0xb3ab8b, road: 0xd3cab0, block: 0x6f7468, keyBlock: 0x4d6270, wall: 0x424944,
    water: 0x5b8f98, ink: 0x22271f, metal: [0x3e4348, 0x98a1a6, 0xf2f4ef], accent: 0xffd479,
    post: 'mast', topper: 'vane-lamp', stone: [0xbab29c, 0x86806f], wood: [0xc4b18d, 0x7f6f54], iron: 0x767c7e, letters: 0x1d2830, glow: 0xffdca0,
  },
  tide: {
    field: 0x14303c, ground: 0x6f8890, court: 0x93abb2, road: 0xb9cbcf, block: 0x43606c, keyBlock: 0x1d4c6e, wall: 0x122a37,
    water: 0x2b86a4, ink: 0x0b1c26, metal: [0x1b333f, 0x6f949f, 0xe4f5f8], accent: 0x7fe6ff,
    post: 'pile', topper: 'shell-lamp', stone: [0xa3b1b6, 0x66797f], wood: [0x958b7d, 0x524a42], iron: 0x586a71, letters: 0xe8f6fa, glow: 0xa8e4ff,
  },
}

export const css = (c: number, alpha = 1): string => `rgba(${(c >> 16) & 255},${(c >> 8) & 255},${c & 255},${alpha})`
