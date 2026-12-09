// Pure team colours (MASTER_PLAN 5.5): the elements' own colours, or a colour-blind-safe set (Okabe & Ito)
// for the HUD chips, the radar and the Conquest posts. The world itself (armour, banners at the bases) keeps
// the element colours; the HUD marks are what you read in a hurry.
import { ELEMENTS, type ElementId } from './elements.ts'

export type TeamColors = 'element' | 'safe'
export const TEAM_COLOR_ORDER: readonly TeamColors[] = ['element', 'safe']

/** Okabe-Ito: vermillion, blue, yellow, reddish purple. They stay apart for red-green colour blindness. */
export const SAFE: Record<ElementId, number> = { fire: 0xd55e00, water: 0x0072b2, earth: 0xf0e442, air: 0xcc79a7 }

/** A bastion's HUD colour: its bright accent, or the safe colour. */
export function teamHex(id: ElementId, mode: TeamColors): number {
  return mode === 'safe' ? SAFE[id] : ELEMENTS[id].accent
}

/** The swatch colour (darker, as on the armour), or the safe colour. */
export function swatchHex(id: ElementId, mode: TeamColors): number {
  return mode === 'safe' ? SAFE[id] : ELEMENTS[id].armor
}

export function normalizeTeamColors(v: unknown): TeamColors {
  return v === 'safe' ? 'safe' : 'element'
}

// --- checks: how a colour looks with red-green colour blindness (Machado 2009, full strength) ---

const toLin = (c: number) => {
  const v = c / 255
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}

const DEUTAN = [
  [0.367322, 0.860646, -0.227968],
  [0.280085, 0.672501, 0.047413],
  [-0.01182, 0.04294, 0.968881],
]
const PROTAN = [
  [0.152286, 1.052583, -0.204868],
  [0.114503, 0.786281, 0.099216],
  [-0.003882, -0.048116, 1.051998],
]

/** Linear RGB of `hex` as seen with deuteranopia / protanopia ('none' = normal vision). */
export function seen(hex: number, vision: 'none' | 'deutan' | 'protan'): [number, number, number] {
  const rgb = [toLin((hex >> 16) & 255), toLin((hex >> 8) & 255), toLin(hex & 255)]
  if (vision === 'none') return rgb as [number, number, number]
  const m = vision === 'deutan' ? DEUTAN : PROTAN
  return m.map((row) => Math.max(0, Math.min(1, row[0] * rgb[0] + row[1] * rgb[1] + row[2] * rgb[2]))) as [number, number, number]
}

/** How far apart two colours look (perceptual-ish: on cube roots of linear RGB). */
export function apart(a: number, b: number, vision: 'none' | 'deutan' | 'protan'): number {
  const x = seen(a, vision).map(Math.cbrt)
  const y = seen(b, vision).map(Math.cbrt)
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2])
}
