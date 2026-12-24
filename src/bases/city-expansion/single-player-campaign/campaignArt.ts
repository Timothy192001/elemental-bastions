// The map's small drawings, all made for this game, in the color of what they stand on (`currentColor`, `--c`).
import type { FactionId } from '../../core/index.ts'

const svg = (box: string, inner: string, cls = ''): string => `<svg viewBox="${box}"${cls && ` class="${cls}"`} aria-hidden="true">${inner}</svg>`

export const icon = {
  star: (on: boolean): string => svg('0 0 20 20', '<path d="M10 1.8l2.5 5.3 5.8.7-4.3 4 1.2 5.7L10 14.6l-5.2 2.9L6 11.8l-4.3-4 5.8-.7z"/>', on ? 'ebsc-star on' : 'ebsc-star'),
  lock: svg('0 0 20 20', '<path d="M6 9V6.5a4 4 0 0 1 8 0V9" fill="none" stroke="currentColor" stroke-width="2"/><rect x="4" y="9" width="12" height="8.5" rx="1.6" fill="currentColor"/>', 'ebsc-lock'),
}

const door = (x: number, y: number, w: number): string => `<path d="M${x - w} ${y}v-${w * 1.6}a${w} ${w} 0 0 1 ${w * 2} 0v${w * 1.6}z" fill="#14110e" opacity=".7"/>`

export const art = {
  // a watchtower; a walled keep; a citadel with three spires
  outpost: svg('0 0 32 32', `<path d="M11 28V13H9V7h3v2h2.5V7h3v2H20V7h3v6h-2v15z" fill="currentColor"/>${door(16, 28, 2.4)}`),
  keep: svg('0 0 32 32', `<path d="M3 28V12h3v2h2v-2h3v4h2V7h2v2h2V7h2v9h2v-4h3v2h2v-2h3v16z" fill="currentColor"/>${door(16, 28, 3)}`),
  citadel: svg('0 0 32 32', `<path d="M1.5 29V15L4.5 10l3 5v2H10V11l1.5-3H13l3-7 3 7h1.500L22 11v6h2.500v-2l3-5 3 5v14z" fill="currentColor"/>${door(16, 29, 3.4)}`),
  gate: svg('0 0 32 32', `<path d="M4 28V9h3v2h3V9h3v2h6V9h3v2h3V9h3v19z" fill="currentColor"/>${door(16, 28, 4.6)}`),
} as const

const lines = (d: string): string => svg('0 0 32 24', `<path d="${d}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`)

/** What the land is like. */
export const decor: Readonly<Record<FactionId, string>> = {
  gale: lines('M2 9h17a4 4 0 1 0-4-4M5 14h21a3.5 3.5 0 1 1-3.5 3.500M2 19h11'),
  tide: lines('M2 8q4-5 8 0t8 0 8 0M6 14q4-5 8 0t8 0 8 0M2 20q4-5 8 0t8 0 8 0'),
  flame: lines('M2 22L12 8h6l12 14M13 8q3 4 5 0M15 4q-2-2 0-3'),
  stone: lines('M2 22L11 6l6 10 4-6 9 12M8.5 11l2.5 2 2-2'),
}
