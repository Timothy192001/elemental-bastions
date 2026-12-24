// When which caravan comes (pure), and how it travels. Everything follows from the clock: two devices with the same
// faction and seed see the same wagons roll in at the same moment, and a page opened in the middle shows them there.
import { FACTION_IDS, makeRng, type FactionId } from '../../core/index.ts'
import { HOUSES } from './goods.ts'
import { hashOf } from './prices.ts'

export const SCHEDULE = {
  /** From one arrival to the next, and from arrival to setting off again (minutes). */
  every: 14,
  stay: 10,
  /** The oxen's walk (m/s) and how they get going and pull up (m/s2). */
  walk: 1.15,
  pull: 0.45,
} as const

export type CaravanPhase = 'away' | 'arriving' | 'trading' | 'leaving'

export interface Visit {
  readonly number: number
  readonly visitor: FactionId
  readonly house: string
  /** The visit's own dice: load, cloth, people. */
  readonly seed: number
  /** ms: at the road's end, standing, setting off, out of sight. */
  readonly arrives: number
  readonly parks: number
  readonly leaves: number
  readonly gone: number
}

export interface CaravanMoment {
  readonly phase: CaravanPhase
  /** The visit under way; while away, the next one. */
  readonly visit: Visit
  /** Seconds since the phase began, and until it ends. */
  readonly since: number
  readonly left: number
}

/** Seconds for `length` metres from a stand to a stand. */
export function tripTime(length: number): number {
  const { walk: v, pull: a } = SCHEDULE
  return length < (v * v) / a ? 2 * Math.sqrt(length / a) : length / v + v / a
}

/** How far along, and how fast, `t` seconds into it. */
export function tripAt(length: number, t: number): { at: number; speed: number } {
  const { walk, pull: a } = SCHEDULE
  const all = tripTime(length)
  const v = Math.min(walk, (a * all) / 2)
  const ramp = v / a
  if (t <= 0) return { at: 0, speed: 0 }
  if (t >= all) return { at: length, speed: 0 }
  if (t < ramp) return { at: (a * t * t) / 2, speed: a * t }
  if (t > all - ramp) return { at: length - (a * (all - t) ** 2) / 2, speed: a * (all - t) }
  return { at: (a * ramp * ramp) / 2 + v * (t - ramp), speed: v }
}

/** Four visits bring all four factions, in an order of their own; never the same twice running. */
function visitorOf(key: number, n: number): FactionId {
  const block = Math.floor(n / 4)
  const order = (b: number): FactionId[] => {
    const rng = makeRng(hashOf('visitors', key, b))
    const list = [...FACTION_IDS]
    for (let i = 3; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      ;[list[i], list[j]] = [list[j], list[i]]
    }
    return list
  }
  const now = order(block)
  // (the swap never touches a block's last, so the block before needs no second look)
  if (now[0] === order(block - 1)[3]) [now[0], now[1]] = [now[1], now[0]]
  return now[n - block * 4]
}

/** `trip`: seconds the way in and the way out take. */
export function caravanAt(faction: FactionId, seed: number, now: number, trip: { readonly in: number; readonly out: number }): CaravanMoment {
  const key = hashOf('caravans', faction, seed >>> 0)
  const every = SCHEDULE.every * 60_000
  const offset = key % every
  const t = Number.isFinite(now) ? Math.max(every, now) : every
  const visitNo = (n: number): Visit => {
    const visitor = visitorOf(key, n)
    const own = hashOf('visit', key, n)
    const arrives = n * every + offset
    const leaves = arrives + SCHEDULE.stay * 60_000
    return { number: n, visitor, house: HOUSES[visitor][own % HOUSES[visitor].length], seed: own, arrives, parks: arrives + trip.in * 1000, leaves, gone: leaves + trip.out * 1000 }
  }
  const v = visitNo(Math.floor((t - offset) / every))
  const moment = (phase: CaravanPhase, visit: Visit, from: number, to: number): CaravanMoment => ({ phase, visit, since: (t - from) / 1000, left: (to - t) / 1000 })
  if (t < v.parks) return moment('arriving', v, v.arrives, v.parks)
  if (t < v.leaves) return moment('trading', v, v.parks, v.leaves)
  if (t < v.gone) return moment('leaving', v, v.leaves, v.gone)
  const next = visitNo(v.number + 1)
  return moment('away', next, v.gone, next.arrives)
}
