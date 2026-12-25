// Every number of the small things on the ground, per faction (pure).
import type { FactionId } from '../../bases/core/index.ts'
import type { CityQuality } from '../../bases/integration/city-details/plan.ts'

/** One sort of small thing. All of a faction's sorts share one model (shapes.ts), in this order. */
export interface Sort {
  id: string
  /** how often it is picked, against the others */
  share: number
  /** metres from its middle to its rim at size 1 */
  reach: number
  /** set for what lies lengthwise against a wall: half its length (m) at size 1 */
  along?: number
  /** metres from the wall's foot to its middle: from, to */
  out: readonly [number, number]
  size: readonly [number, number]
}

export const LOOKS: Readonly<Record<FactionId, readonly Sort[]>> = {
  flame: [
    { id: 'basalt-pebbles', share: 0.5, reach: 0.24, out: [0.08, 0.4], size: [0.6, 1.25] },
    { id: 'ash-tuft', share: 0.32, reach: 0.17, out: [0.06, 0.24], size: [0.7, 1.3] },
    { id: 'ash-heap', share: 0.18, reach: 0.2, along: 0.42, out: [0, 0.02], size: [0.7, 1.4] },
  ],
  tide: [
    { id: 'frost-crystals', share: 0.3, reach: 0.17, out: [0.08, 0.26], size: [0.55, 1.2] },
    { id: 'snowdrift', share: 0.42, reach: 0.34, along: 0.75, out: [0, 0.02], size: [0.7, 1.4] },
    { id: 'ice-grit', share: 0.28, reach: 0.24, out: [0.1, 0.42], size: [0.6, 1.2] },
  ],
  stone: [
    { id: 'desert-grass', share: 0.42, reach: 0.19, out: [0.06, 0.26], size: [0.7, 1.35] },
    { id: 'moss-crack', share: 0.32, reach: 0.34, out: [0.1, 0.34], size: [0.7, 1.3] },
    { id: 'chipped-flagstone', share: 0.26, reach: 0.27, out: [0.14, 0.42], size: [0.6, 1.15] },
  ],
  gale: [
    { id: 'alpine-flowers', share: 0.4, reach: 0.18, out: [0.07, 0.28], size: [0.75, 1.3] },
    { id: 'cedar-needles', share: 0.34, reach: 0.32, out: [0.1, 0.4], size: [0.7, 1.3] },
    { id: 'lichen-patch', share: 0.26, reach: 0.24, out: [0.1, 0.3], size: [0.6, 1.35] },
  ],
}

/** How many are drawn at once (the pool), and how far from the eye at most (m). `low` is a phone's. */
export const POOL: Readonly<Record<CityQuality, { most: number; far: number }>> = {
  low: { most: 220, far: 17 },
  medium: { most: 440, far: 25 },
  high: { most: 700, far: 33 },
}

export const PLACE = {
  /** metres between two tries along a wall's foot, along a street's edge, and across the ground beside a kerb */
  foot: 0.22, street: 0.36, kerb: 0.36,
  /** share of the tries kept in a thick patch, by a wall and by a street */
  thick: 0.95, thin: 0.5,
  /** what is lower than this has no foot to gather dirt (m) */
  low: 0.3,
  /** metres kept free round whoever stands somewhere, and to each side of the townsfolk's ways */
  stand: 0.9, way: 0.45,
  /** a door's step reaches this far back from the clear ground before it (m) */
  door: 0.7,
  /** beside a street's edge, on top of a thing's own reach (m) */
  verge: 0.04,
  /** Defend: the ramparts' stairs and walk reach this far into the yard (m) */
  rampart: 7,
} as const
