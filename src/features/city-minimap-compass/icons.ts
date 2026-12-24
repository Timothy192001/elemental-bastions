// The five signs, as strokes on a 24 x 24 field: the same on the strip and on the map.
import type { MarkId } from './rules.ts'

export const SIGNS: Readonly<Record<MarkId, string>> = {
  'war-gate': 'M5 20V11a7 7 0 0 1 14 0v9M12 4v16M5 13h14',
  blacksmith: 'M4 7h16v3c-4 0-6 1-6 4l2 4H8l2-4c0-2-5-2-6-7z',
  marketplace: 'M4 11l2-6h12l2 6zM6.5 11v8h11v-8',
  training: 'M5 4l12 12M19 4L7 16M14 19l6-6M10 19l-6-6',
  wardrobe: 'M9 4l-6 4 2.500 4L7 11v9h10v-9l1.500 1L21 8l-6-4c-1 2.500-5 2.500-6 0z',
}

export const svg = (path: string): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`

export const FOLDED = 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14'
