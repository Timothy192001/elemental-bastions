// The three cloths a city flies, and how their free ends are cut (pure).
import type { CutId } from './crestGenerator.ts'

/** 'drape' hangs on walls and bastions, 'long' on watchtowers and the gatehouse, 'flag' flies from a pole. */
export type ClothId = 'drape' | 'long' | 'flag'
export const CLOTH_IDS: readonly ClothId[] = ['drape', 'long', 'flag']

export interface ClothSize {
  /** Metres. A flag's width is its fly, out from the pole. */
  readonly width: number
  readonly height: number
  /** The middle of the crest from the top, and its radius (m). */
  readonly crestY: number
  readonly crest: number
  /** Small charges in a column under the crest. */
  readonly tail: number
}

export const CLOTHS: Readonly<Record<ClothId, ClothSize>> = {
  drape: { width: 2, height: 4.7, crestY: 1.62, crest: 0.76, tail: 1 },
  long: { width: 2.2, height: 6.2, crestY: 1.72, crest: 0.84, tail: 3 },
  flag: { width: 2.5, height: 1.6, crestY: 0.8, crest: 0.58, tail: 0 },
}

/** Which way a cloth's free end lies: down, or out along the fly. */
export const isFlag = (id: ClothId): boolean => id === 'flag'

/** How much of its length a cut may take away. */
export const CUT_DEPTH: Readonly<Record<ClothId, number>> = { drape: 0.1, long: 0.12, flag: 0.26 }

/** Where the free end is, 1 being the full length, at `s` (0..1) along that edge. */
export function hemAt(cut: CutId, cloth: ClothId, s: number): number {
  const c = Math.abs(s - 0.5) * 2
  const deep = CUT_DEPTH[cloth]
  switch (cut) {
    case 'straight': return 1
    case 'swallowtail': return 1 - deep * (1 - c)
    case 'point': return 1 - deep * c
    case 'scallop': return 1 - deep * 0.55 * (1 - Math.abs(Math.sin(s * Math.PI * 3)))
    case 'slant': return 1 - deep * (1 - s)
  }
}
