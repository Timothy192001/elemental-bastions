// The four fighting styles by the names this folder uses. Everything here is original to Elemental Bastions.
import type { ElementId } from '../game/elements.ts'

export type StyleId = 'flame' | 'tide' | 'stone' | 'gale'
export const STYLES: readonly StyleId[] = ['flame', 'tide', 'stone', 'gale']
export const STYLE_NAME: Record<StyleId, string> = { flame: 'Flame', tide: 'Tide', stone: 'Stone', gale: 'Gale' }

const OF: Record<ElementId, StyleId> = { fire: 'flame', water: 'tide', earth: 'stone', air: 'gale' }
export const styleOf = (el: ElementId): StyleId => OF[el]
