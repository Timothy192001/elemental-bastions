// How a wall part under siege looks, as numbers: how far its cracks run, how far fire or frost has crept over it, how
// hard the wind turns on it, and which element's way it falls. Pure: no Three, no DOM.
//
// What goes in is what the siege walls (EB 3.6) already keep and send: live parts and their events. They are described
// here by shape only, so this folder builds without that one.
import type { FactionId } from '../../core/index.ts'

export type BreachTier = 'low' | 'medium' | 'high'

/** A stretch of wall or the gate; the walls' own live object, read every frame. */
export interface BreachPart {
  readonly id: string
  readonly kind: 'wall' | 'gate'
  readonly box: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number }
  /** Which way is out of the base. */
  readonly outX: number
  readonly outZ: number
  readonly maxHp: number
  readonly hp: number
  readonly state: string
}

export interface BreachOpeningLike {
  readonly id: string
  readonly width: number
}

export type BreachEvent =
  | { readonly type: 'state'; readonly id: string; readonly from: string; readonly to: string }
  | { readonly type: 'breach'; readonly id: string; readonly opening: BreachOpeningLike }
  | { readonly type: 'stage2'; readonly id: string }

/** The four ways a part comes down: cracked apart, burnt through, frozen and shattered, or torn out by the wind. */
export type BreachStyle = FactionId

export const LOOK = {
  /** Seconds for the cracks to catch up with a blow. */
  crackEase: 0.18,
  /** How far the cracks have run at the first scratch, and when a part counts as cracked. */
  crackFrom: 0.12,
  crackMarked: 0.55,
  /** Seconds for fire to creep over a whole part, and for its flames to die. */
  spread: 3.2,
  fireOut: 1.6,
  freeze: 1.1,
  thaw: 1.8,
  /** What one Gale blow adds to the whirl, and the seconds a full whirl takes to die. */
  windPerHit: 0.4,
  windDie: 3.5,
  /** The whirl that tears a part out: up, held, gone (s). */
  tear: { rise: 0.25, hold: 1.7, gone: 3 },
  /** Fire goes on in the rubble of a burnt part this long. */
  embers: 7,
} as const

/** What each quality level may spend. */
export const BREACH_TIERS = {
  /** pieces that fly when a part falls, and that heap up on each side of the gap for good */
  loose: { low: 12, medium: 22, high: 34 },
  heap: { low: 2, medium: 4, high: 5 },
  /** ice standing out of a frozen part */
  crystals: { low: 6, medium: 10, high: 14 },
  /** flames, smoke and dust let go a second, over all parts together */
  cards: { low: 45, medium: 110, high: 190 },
  /** whirls drawn at once */
  whirls: { low: 1, medium: 2, high: 3 },
} as const

export interface PartLook {
  readonly part: BreachPart
  readonly index: number
  /** Middle, half length along the wall, thickness, and where on it the damage began (m along, m up). */
  readonly x: number
  readonly z: number
  readonly half: number
  readonly thick: number
  readonly seatU: number
  readonly seed: number
  /** All 0-1. `char` never heals; `heat` is how strongly it burns now. */
  crack: number
  char: number
  heat: number
  frost: number
  wind: number
  /** What last struck it. */
  element: FactionId | null
  style: BreachStyle | null
  /** Seconds since it fell (-1 while it stands), and half the gap it left. */
  fell: number
  gapHalf: number
}

export function makeLook(part: BreachPart, index: number): PartLook {
  const { minX, maxX, minZ, maxZ } = part.box
  const alongX = part.outZ !== 0
  const half = (alongX ? maxX - minX : maxZ - minZ) / 2
  const seed = ((index * 0.61803) % 1 + 1) % 1
  return {
    part, index, half, seed,
    x: (minX + maxX) / 2,
    z: (minZ + maxZ) / 2,
    thick: alongX ? maxZ - minZ : maxX - minX,
    seatU: (seed - 0.5) * half * 0.5,
    crack: 0, char: 0, heat: 0, frost: 0, wind: 0,
    element: null, style: null, fell: -1, gapHalf: 0,
  }
}

/** How far the cracks run when this share of the part's health is gone: something from the first blow, plain once the
 *  walls call it cracked (40% gone), all the way as it falls. */
export function crackFor(lost: number): number {
  if (!(lost > 0)) return 0
  const l = Math.min(1, lost)
  return l < 0.4
    ? LOOK.crackFrom + ((LOOK.crackMarked - LOOK.crackFrom) * l) / 0.4
    : LOOK.crackMarked + ((1 - LOOK.crackMarked) * (l - 0.4)) / 0.6
}

/** Ice shatters whatever strikes it; otherwise a part falls the way of the last blow, and a fire left alone burns through. */
export function styleOf(from: string, element: FactionId | null): BreachStyle {
  if (from === 'frozen') return 'tide'
  if (element) return element
  return from === 'burning' ? 'flame' : 'stone'
}

const toward = (v: number, goal: number, step: number): number => (v < goal ? Math.min(goal, v + step) : Math.max(goal, v - step))

export function stepLook(l: PartLook, dt: number): void {
  const p = l.part
  const standing = l.fell < 0
  const goal = crackFor(1 - p.hp / p.maxHp)
  l.crack = Math.max(l.crack + (goal - l.crack) * (1 - Math.exp(-dt / LOOK.crackEase)), standing ? 0 : l.crack)
  const burning = standing && p.state === 'burning'
  l.heat = toward(l.heat, burning ? 1 : 0, dt / (burning ? 0.5 : LOOK.fireOut))
  if (burning) l.char = Math.min(1, l.char + dt / LOOK.spread)
  const frozen = standing && p.state === 'frozen'
  // (the ice left on the stubs of a shattered part stays a while)
  l.frost = toward(l.frost, frozen ? 1 : 0, dt / (frozen ? LOOK.freeze : standing ? LOOK.thaw : LOOK.thaw * 4))
  l.wind = Math.max(0, l.wind - dt / LOOK.windDie)
  if (!standing) l.fell += dt
}

/** How strongly the whirl stands on a part, 0-1. */
export function whirlOf(l: PartLook): number {
  if (l.fell < 0) return l.wind
  if (l.style !== 'gale') return 0
  const { rise, hold, gone } = LOOK.tear
  const up = Math.min(1, l.wind + l.fell / rise)
  return l.fell < hold ? up : Math.max(0, 1 - (l.fell - hold) / (gone - hold))
}
