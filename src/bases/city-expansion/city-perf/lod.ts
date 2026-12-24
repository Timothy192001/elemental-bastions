// Which level a thing is drawn at, and how far the distances must come in to stay inside the budget. Pure.
import { LOD_TUNING, type LodLevel } from './config.ts'

/** 0, 1, 2, or 3 for "past its last distance: not drawn". */
export type LodPick = LodLevel | 3

/** The level at `distance`; `current` keeps a thing at the edge from flickering between two. */
export function pickCityLod(distance: number, reach: readonly number[], scale: number, current: LodPick): LodPick {
  let level: LodPick = 3
  for (let l = 0; l < 3; l++) {
    if (distance < reach[l] * scale * (l < current ? LOD_TUNING.back : 1)) {
      level = l as LodLevel
      break
    }
  }
  return level
}

/** A number in [0, 1) that belongs to copy `i` of a group: the same seed always gives the same one. */
export function ownShare(seed: number, i: number): number {
  let h = Math.imul(seed ^ Math.imul(i + 1, 0x9e3779b1), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

export function hashText(text: string, seed: number): number {
  let h = (seed ^ 0x811c9dc5) >>> 0
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0
  return h
}

const STEPS = LOD_TUNING.fitSteps
const SPAN = 1 - LOD_TUNING.leastFit

/** The share of the full distances that step `i` stands for. */
export const fitShare = (i: number): number => LOD_TUNING.leastFit + (SPAN * i) / (STEPS - 1)

/**
 * Finds, in one pass over what is in view, the largest share of the LOD distances whose cost stays inside a limit.
 * Every thing adds what it costs at its far level, and what each better level adds from the share at which it gets it.
 */
export class BudgetFit {
  private readonly grows = new Float64Array(STEPS + 1)

  clear(): void {
    this.grows.fill(0)
  }

  /** `costs` for levels 0, 1, 2; `reach` at a share of 1. */
  add(distance: number, reach: readonly number[], scale: number, costs: readonly number[]): void {
    let worse = 0
    for (let l = 2; l >= 0; l--) {
      const gain = costs[l] - worse
      worse = costs[l]
      if (gain !== 0) this.grows[this.stepFor(distance / (reach[l] * scale))] += gain
    }
  }

  addFixed(cost: number): void {
    this.grows[0] += cost
  }

  /** First step at which a share above `share` is reached. */
  private stepFor(share: number): number {
    if (!(share >= LOD_TUNING.leastFit)) return 0
    const i = Math.floor(((share - LOD_TUNING.leastFit) / SPAN) * (STEPS - 1)) + 1
    return Math.min(STEPS, i)
  }

  /** The best step for `limit`. If even the least does not fit, the best one that costs no more than the least. */
  best(limit: number): number {
    let sum = this.grows[0]
    const allowed = Math.max(limit, sum)
    let best = 0
    for (let i = 1; i < STEPS; i++) {
      sum += this.grows[i]
      if (sum <= allowed) best = i
    }
    return best
  }
}

/** Comes in at once, goes out only when there is clearly room, or all the way. */
export function settleFit(current: number, best: number): number {
  if (best < current) return best
  return best >= current + LOD_TUNING.fitRoom || best === STEPS - 1 ? best : current
}
export const FULL_FIT = STEPS - 1
