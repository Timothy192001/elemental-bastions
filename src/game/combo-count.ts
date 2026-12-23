/** The combo counter (pure): the player's hits in a row, with a short time to go on. combo-hud.ts shows it. */
import { COMBO_TUNING } from './combo.ts'

export const COUNT = {
  /** seconds a count waits for the next hit; longer than the longest way from one blow of a chain to the next */
  window: 1.5,
  /** nothing is shown before this many */
  show: 2,
  /** seconds the last count stays once it is over (`hold` of it clear, then fading): long enough to read what it did */
  fade: 0.9,
  hold: 0.45,
  /** from this many the harm of the whole row is said at its end */
  tell: 3,
  /** seconds the number jumps for at a hit */
  pop: 0.18,
  /** how it reads as it grows */
  ranks: [[2, ''], [5, 'Good'], [10, 'Great'], [20, 'Fierce'], [40, 'Unstoppable']] as readonly (readonly [number, string])[],
} as const
if (COUNT.window < COMBO_TUNING.finisherRecover) throw new Error('the counter must outlast the rest after a finisher')

export interface ComboCount {
  hits: number
  damage: number
  /** seconds since the last hit, and since it ended (-1: it goes on) */
  since: number
  over: number
  best: number
  /** the last hit was a finisher */
  finisher: boolean
}

export const newCount = (): ComboCount => ({ hits: 0, damage: 0, since: 99, over: 99, best: 0, finisher: false })

/** The player's blow landed (on a crowd: on all of them at once, `n`). */
export function countHit(c: ComboCount, damage: number, finisher = false, n = 1): void {
  if (n <= 0) return
  if (c.over >= 0) {
    c.hits = 0
    c.damage = 0
  }
  c.hits += n
  c.damage += Math.max(0, damage)
  c.since = 0
  c.over = -1
  c.finisher = finisher
  c.best = Math.max(c.best, c.hits)
}

/** The player was staggered, floored or fell: the count is over. */
export function dropCount(c: ComboCount): void {
  if (c.over < 0) c.over = 0
}

export function stepCount(c: ComboCount, dt: number): void {
  c.since += dt
  if (c.over >= 0) c.over += dt
  else if (c.since > COUNT.window) c.over = 0
}

/** How the counter stands on screen: 0 = not at all. */
export function countAlpha(c: ComboCount): number {
  if (c.hits < COUNT.show) return 0
  if (c.over < 0) return 1
  const u = c.over / COUNT.fade
  return u <= COUNT.hold ? 1 : Math.max(0, 1 - (u - COUNT.hold) / (1 - COUNT.hold))
}

/** The time left to go on (0..1). */
export const countLeft = (c: ComboCount): number => (c.over >= 0 ? 0 : Math.max(0, 1 - c.since / COUNT.window))

/** The word under the number: the finisher as it lands, how it grows, and at the end what the row did. */
export function countWord(c: ComboCount): string {
  if (c.over >= 0 && c.hits >= COUNT.tell && c.damage >= 1) return `${Math.round(c.damage)} damage`
  return c.finisher && c.since < 0.7 ? 'Finisher!' : countRank(c.hits)
}

export function countRank(hits: number): string {
  let word = ''
  for (const [n, w] of COUNT.ranks) if (hits >= n) word = w
  return word
}
