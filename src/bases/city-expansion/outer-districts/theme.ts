// What makes the same stamp a Stone, Flame, Gale or Tide one: colours, roofs, how walls are put together.
import type { FactionId } from '../../core/index.ts'

export interface DistrictTheme {
  masonry: number
  joint: number
  roof: number
  timber: number
  trim: number
  metal: number
  leaf: number
  leafEdge: number
  lawn: number
  soil: number
  paving: number
  cobble: number
  rock: number
  polish: number
  glow: number
  fluid: number
  /** Render colours a house may wear, and the cloth of its awnings and banners. */
  render: readonly number[]
  cloth: readonly number[]
  roofTile: 'slate' | 'pan' | 'shingle'
  /** From the eaves (0, 0) to the ridge (1, 1): how the roof's slope bends. */
  roofLine: readonly (readonly [number, number])[]
  /** Its height against half the house's depth, and how far its corners turn up, metres. */
  pitch: number
  lift: number
  gable: boolean
  /** What the ground floor and the corners are made of. */
  base: 'masonry' | 'render'
  corner: 'timber' | 'quoin' | 'pilaster'
  arched: boolean
  /** The terrace behind the canal. */
  terrace: number
  terraceWall: 'masonry' | 'rock'
}

export const DISTRICT_THEMES: Readonly<Record<FactionId, Readonly<DistrictTheme>>> = {
  stone: {
    masonry: 0x8d8876, joint: 0x57523f, roof: 0x4d564f, timber: 0x6b4a2c, trim: 0xa99f86, metal: 0x8a6a3c,
    leaf: 0x54742f, leafEdge: 0x9a9440, lawn: 0x59693a, soil: 0x4b3a28, paving: 0x8f8874, cobble: 0x7b7565, rock: 0x7f7665,
    polish: 0x9c9682, glow: 0xffc46a, fluid: 0x1c3d35,
    render: [0xcdb991, 0xbfa57a, 0xd6c8a6, 0xb79a72], cloth: [0x3f7a35, 0x8c6a26, 0x5d7f3c],
    roofTile: 'slate', roofLine: [[0, 0], [0.5, 0.42], [1, 1]], pitch: 0.72, lift: 0, gable: true,
    base: 'masonry', corner: 'timber', arched: false, terrace: 2.7, terraceWall: 'rock',
  },
  flame: {
    masonry: 0x665d5b, joint: 0x2c2625, roof: 0x54434a, timber: 0x68422f, trim: 0x857a76, metal: 0x7a6a58,
    leaf: 0x7e2a1c, leafEdge: 0xc2602a, lawn: 0x4a4434, soil: 0x2e2522, paving: 0x776d69, cobble: 0x665c59, rock: 0x5e5450,
    polish: 0x5a5254, glow: 0xff7a34, fluid: 0xff6a1c,
    render: [0x8f3a2c, 0xa5503a, 0x7a3029, 0x9a6a54], cloth: [0xb3261f, 0xd1842c, 0x7c1a1c],
    roofTile: 'pan', roofLine: [[0, 0], [0.22, 0.1], [0.55, 0.42], [1, 1]], pitch: 0.95, lift: 0.5, gable: false,
    base: 'masonry', corner: 'timber', arched: false, terrace: 2.2, terraceWall: 'rock',
  },
  gale: {
    masonry: 0xcfcabb, joint: 0x97917f, roof: 0x5f7486, timber: 0xa08a6a, trim: 0xe2ddcf, metal: 0xa8a28e,
    leaf: 0x7d9a62, leafEdge: 0xe6d3da, lawn: 0x7c8f52, soil: 0x5d4b36, paving: 0xb9b3a2, cobble: 0xa59f8f, rock: 0xa39b8a,
    polish: 0xe4e1d8, glow: 0xffe0a0, fluid: 0x1f5560,
    render: [0xeae5d8, 0xdfe4e4, 0xe9d9bd, 0xd5dde0], cloth: [0xd98f3a, 0x6f9db8, 0xf0e6cf],
    roofTile: 'shingle', roofLine: [[0, 0], [0.16, 0.08], [0.6, 0.52], [1, 1]], pitch: 1.12, lift: 0, gable: false,
    base: 'render', corner: 'pilaster', arched: true, terrace: 3.6, terraceWall: 'rock',
  },
  tide: {
    masonry: 0xb9c6cb, joint: 0x76878f, roof: 0x2c5f86, timber: 0x6f6152, trim: 0xdfe8ea, metal: 0x7d8d92,
    leaf: 0x4f7f72, leafEdge: 0xa9c9bf, lawn: 0x66805f, soil: 0x4a4239, paving: 0xa9b5b8, cobble: 0x8f9da2, rock: 0x8b999e,
    polish: 0xd3e2e8, glow: 0xffd9a0, fluid: 0x0d3f58,
    render: [0xe3e9e8, 0xc9dbe2, 0xb4cdd8, 0xe8e2d2], cloth: [0x1f6fae, 0x3f9fb8, 0xe5edf0],
    roofTile: 'pan', roofLine: [[0, 0], [0.25, 0.15], [0.6, 0.48], [1, 1]], pitch: 0.82, lift: 0.28, gable: false,
    base: 'masonry', corner: 'quoin', arched: true, terrace: 1.8, terraceWall: 'masonry',
  },
}
