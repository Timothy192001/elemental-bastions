// What each faction's wall is built of. Pure numbers: colours are sRGB, lengths are metres.
import type { FactionId } from '../../bases/core/index.ts'

export interface WallLook {
  /** Most blocks lie between these two; one in a few is `odd`. */
  stone: readonly [number, number]
  odd: number
  mortar: number
  /** Edges where the skin of the stone has worn off. */
  worn: number
  /** Courses in one tile (`TILE` m), and how much their heights differ (0..1). */
  courses: number
  uneven: number
  /** Blocks in a course, fewest and most. */
  blocks: readonly [number, number]
  /** Half the width of a joint, and how ragged its edges are. */
  joint: number
  ragged: number
  /** Beds in the stone (they lie level) and the small holes in it, 0..1. */
  beds: number
  pits: number
  rough: number
  /** Share of the joints that still glow (red channel of the surface map). */
  heat: number
  /** Weather, laid over by height: what climbs from the foot, what runs down, what lies on ledges; [colour, how much]. */
  foot: readonly [number, number]
  streak: readonly [number, number]
  ledge: readonly [number, number]
}

/** One repeat of the picture. The walls' own courses come round every 4 m too, so towers close without a seam. */
export const TILE = 4

export const WALL_LOOKS: Readonly<Record<FactionId, WallLook>> = {
  // pale ice blocks, sawn clean, the joints packed with darker frozen slush
  tide: {
    stone: [0x8fb2c2, 0xb9d3dd], odd: 0x7ba6ba, mortar: 0x47697b, worn: 0xdceef4,
    courses: 8, uneven: 0.16, blocks: [4, 6], joint: 0.014, ragged: 0.45, beds: 0.15, pits: 0.1, rough: 0.5, heat: 0,
    foot: [0x2f5866, 0.7], streak: [0xe6f4f9, 0.6], ledge: [0xe4f1f6, 0.7],
  },
  // earthy field stone in wide lime mortar
  stone: {
    stone: [0x75604a, 0x9c8463], odd: 0x7a5d45, mortar: 0xb9a888, worn: 0xb59c78,
    courses: 9, uneven: 0.42, blocks: [4, 8], joint: 0.02, ragged: 1, beds: 0.2, pits: 0.3, rough: 0.9, heat: 0,
    foot: [0x474a2b, 0.7], streak: [0x33291f, 0.65], ledge: [0x5d5f36, 0.5],
  },
  // big dark basalt, thin ash joints, a few still hot
  flame: {
    stone: [0x20242c, 0x343a45], odd: 0x2c2b31, mortar: 0x565355, worn: 0x565c68,
    courses: 7, uneven: 0.3, blocks: [3, 6], joint: 0.012, ragged: 0.7, beds: 0.05, pits: 0.6, rough: 0.72, heat: 0.12,
    foot: [0x4c4848, 0.5], streak: [0x0d0e12, 0.7], ledge: [0x6d6561, 0.45],
  },
  // pale limestone ashlar, level beds, grey rain marks
  gale: {
    stone: [0xc9c0ab, 0xe3dccb], odd: 0xb9ad93, mortar: 0x988d78, worn: 0xf1ecdf,
    courses: 10, uneven: 0.2, blocks: [4, 7], joint: 0.012, ragged: 0.5, beds: 0.9, pits: 0.35, rough: 0.86, heat: 0,
    foot: [0x6d6a52, 0.62], streak: [0x65635f, 0.62], ledge: [0xa3a184, 0.4],
  },
}
