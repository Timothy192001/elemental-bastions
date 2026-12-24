// What the progress bar says, as plain text. Pure; the page part is progress-hud.ts. Tests in progress-hud.test.ts.
import type { Resources } from '../../core/index.ts'

export interface ProgressHudState extends Resources {
  shards: number
  trophies: number
  /** The league those trophies stand in. `id` picks the badge's colour; one it does not know gets a plain badge. */
  league: { id: string; name: string }
  heroLevel: number
  /** Skill Points not spent yet. */
  skillPoints: number
  /** Soldiers ready to fight, and the most the army holds. */
  army: { ready: number; capacity: number }
}

export type ProgressItem = 'gold' | 'essence' | 'shards' | 'league' | 'hero' | 'army'

/** The cells from left to right. */
export const PROGRESS_ITEMS: readonly ProgressItem[] = ['gold', 'essence', 'shards', 'league', 'hero', 'army']

export interface ProgressCell {
  value: string
  /** Under the value where there is room, and on a phone. */
  label: string
  short: string
  /** The whole cell in words, with the exact numbers, for screen readers. */
  spoken: string
}

export const LEAGUE_COLORS: Readonly<Record<string, string>> = {
  bronze: '#d08a55',
  silver: '#c3ccd4',
  gold: '#f2c14e',
  platinum: '#7fd6c2',
  diamond: '#7cc4ff',
  master: '#c79bff',
  grandmaster: '#ff7d6b',
}
export const PLAIN_LEAGUE_COLOR = '#d3c7ac'

export function leagueColor(id: string): string {
  return Object.hasOwn(LEAGUE_COLORS, id) ? LEAGUE_COLORS[id] : PLAIN_LEAGUE_COLOR
}

const UNITS = [
  [1e12, 'T'],
  [1e9, 'B'],
  [1e6, 'M'],
  [1e3, 'K'],
] as const

/** A whole number of 0 or more; anything else counts as 0. */
export function whole(n: number): number {
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0
}

/** 9,999 in full, then 12.3K, 123K, 4.5M. Rounded down, so it never shows more than there is. */
export function shortNumber(n: number): string {
  const v = whole(n)
  if (v < 10_000) return exactNumber(v)
  const [size, unit] = UNITS.find(([s]) => v >= s) ?? UNITS[UNITS.length - 1]
  if (v >= size * 1000) return '999T+'
  const tenths = Math.floor(v / (size / 10))
  return `${tenths >= 1000 || tenths % 10 === 0 ? Math.floor(tenths / 10) : (tenths / 10).toFixed(1)}${unit}`
}

export function exactNumber(n: number): string {
  return whole(n).toLocaleString('en-US')
}

/** The badge beside the hero's level; empty with nothing to spend. */
export function pointsBadge(points: number): string {
  const n = whole(points)
  return n === 0 ? '' : n > 99 ? '99+' : `+${n}`
}

export function progressCells(s: Readonly<ProgressHudState>): Record<ProgressItem, ProgressCell> {
  const amount = (n: number, label: string, short: string): ProgressCell => ({
    value: shortNumber(n),
    label,
    short,
    spoken: `${label}: ${exactNumber(n)}`,
  })
  const level = Math.max(1, whole(s.heroLevel))
  const points = whole(s.skillPoints)
  const toSpend = points === 0 ? '' : `, ${exactNumber(points)} Skill Point${points === 1 ? '' : 's'} to spend`
  return {
    gold: amount(s.gold, 'Base Gold', 'Gold'),
    essence: amount(s.essence, 'Elemental Essence', 'Essence'),
    shards: amount(s.shards, 'Cosmetic Shards', 'Shards'),
    league: {
      value: shortNumber(s.trophies),
      label: s.league.name,
      short: s.league.name,
      spoken: `Trophies: ${exactNumber(s.trophies)}, ${s.league.name}`,
    },
    hero: { value: `Lv ${level}`, label: 'Hero Level', short: 'Hero', spoken: `Hero Level ${level}${toSpend}` },
    army: {
      value: `${shortNumber(s.army.ready)}/${shortNumber(s.army.capacity)}`,
      label: 'Ready Army',
      short: 'Army',
      spoken: `Ready Army: ${exactNumber(s.army.ready)} of ${exactNumber(s.army.capacity)} soldiers`,
    },
  }
}
