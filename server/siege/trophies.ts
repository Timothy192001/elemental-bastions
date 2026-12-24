// Online sieges: who may meet whom, and what a siege is worth. Pure.

export const BAND = {
  /** trophies apart at first, how much wider every `every` seconds, and never more than this */
  start: 100,
  step: 100,
  every: 5,
  most: 800,
} as const

/** How far apart (trophies) a rival may be for somebody who has waited this long (s). */
export function bandAfter(waited: number): number {
  return Math.min(BAND.most, BAND.start + Math.floor(Math.max(0, waited) / BAND.every + 1e-9) * BAND.step)
}

export const TROPHIES = {
  /** what a win over an equal is worth; more against a stronger rival, less against a weaker one */
  even: 30,
  /** so many trophies apart change it by one */
  per: 20,
  least: 10,
  most: 50,
} as const

/** What the winner gets and the loser gives up. The loser never goes below zero; the winner gets the full amount anyway. */
export function trophyChange(winner: number, loser: number): { win: number; lose: number } {
  const win = Math.min(TROPHIES.most, Math.max(TROPHIES.least, TROPHIES.even + Math.round((loser - winner) / TROPHIES.per)))
  return { win, lose: Math.min(win, Math.max(0, loser)) }
}
