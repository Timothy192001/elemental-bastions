// Our own marks for the places, 24 x 24, filled. The same shapes go on the canvas and on the page's buttons.
import type { PlaceKind } from './map.ts'

export type IconId = PlaceKind | 'pin' | 'close' | 'walk' | 'travel' | 'focus' | 'all'

export const ICONS: Readonly<Record<IconId, string>> = {
  // A stall's awning over its counter.
  marketplace: 'M4 4h16l1.6 5.4a2.4 2.4 0 0 1-4.7.4 2.45 2.45 0 0 1-4.9 0 2.45 2.45 0 0 1-4.9 0 2.4 2.4 0 0 1-4.7-.4ZM4.5 13.4h15V20h-3v-3.4h-9V20h-3Z',
  // A practice post with its arms out and a shield on it.
  training: 'M10.6 2h2.8v3.2H20v2.7h-6.6V9c2 .5 3 1.4 3 2.4 0 3-1.3 5-3 6V22h-2.8v-4.6c-1.7-1-3-3-3-6 0-1 1-1.9 3-2.4V7.9H4V5.2h6.6Z',
  // An anvil.
  blacksmith: 'M2 6.5h5V5h15v3.5c-3.3.2-5.5 1.5-6.2 4h1.7v2.3h-1.3l1.8 3.2V20H7.5v-2l1.8-3.2H8v-2.3h1.2C8.4 10.3 5.2 9.8 2 6.5Z',
  // A standard over a table of maps.
  'war-room': 'M5 2h2.2v1.3l8.8 1.4-3 3 3 3-8.8 1.3v2h14.3v2.7h-2.3V22h-2.6v-5.3H7.4V22H4.8v-5.3H2.5V14H5Z',
  // Two crossed blades in a ring's gap.
  arena: 'M3 3l4.2.8 4.8 5.4 4.8-5.4L21 3l-.8 4.2-5.4 4.7 3.6 3.2 1.3-1.2 1.4 1.4-2.2 2.2 2.3 2.5-1.9 1.9-2.5-2.3-2.2 2.2-1.4-1.4 1.2-1.3L12 15.4l-2.4 2.7 1.2 1.3-1.4 1.4-2.2-2.2-2.5 2.3-1.9-1.9 2.3-2.5-2.2-2.2 1.4-1.4 1.3 1.2 3.6-3.2L3.8 7.2Z',
  // A gatehouse with its arch open.
  'war-gate': 'M2 3h3v2.3h2V3h3v2.3h4V3h3v2.3h2V3h3v18h-6.3v-5.5a3.7 3.7 0 0 0-7.4 0V21H2Z',
  // An obelisk on its steps.
  landmark: 'M12 1.5l2.6 3.3L15.8 16H8.2L9.4 4.8ZM6 17.3h12v2H6ZM3.5 20.3h17V22.5h-17Z',
  building: 'M12 3l10 8h-3v10h-5v-6h-4v6H5V11H2Z',
  pin: 'M12 1.5a7.3 7.3 0 0 1 7.3 7.3c0 5-7.3 13.7-7.3 13.7S4.7 13.8 4.7 8.8A7.3 7.3 0 0 1 12 1.5Zm0 4.3a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  close: 'M5.3 3.5L12 10.2l6.7-6.7 1.8 1.8L13.8 12l6.7 6.7-1.8 1.8L12 13.8l-6.7 6.7-1.8-1.8L10.2 12 3.5 5.3Z',
  // Two footprints.
  walk: 'M8 2c2.2 0 3.4 2 3.3 4.6-.1 2-.8 3.3-1 5L5.7 11C5.3 9.3 4.5 8 4.6 6 4.7 3.6 6 2 8 2ZM5.9 12.7l4.4.7c0 1.9-.8 3-2.3 2.9-1.6-.1-2.5-1.5-2.1-3.6ZM16.3 7.5c2 .2 3.2 1.9 3.1 4.3-.1 2-1 3.2-1.5 4.9l-4.5.4c-.1-1.7-.8-3-.8-5 0-2.7 1.5-4.8 3.7-4.6ZM13.7 18.7l4.4-.5c.3 2-.6 3.4-2.2 3.5-1.5.1-2.3-1.1-2.2-3Z',
  // A post with two boards.
  travel: 'M10.7 1.5h2.6V4H19l3 2.6-3 2.6h-5.7v1.6H5L2 13.4 5 16h5.7v6.5h2.6V16H14v-2.6H8.8V4H5v5.2h5.7Z',
  focus: 'M10.8 1.5h2.4v3a7.6 7.6 0 0 1 6.3 6.3h3v2.4h-3a7.6 7.6 0 0 1-6.3 6.3v3h-2.4v-3a7.6 7.6 0 0 1-6.3-6.3h-3v-2.4h3a7.6 7.6 0 0 1 6.3-6.3ZM12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0 3a2 2 0 1 1 0 4 2 2 0 0 1 0-4Z',
  all: 'M3 3h7v2.6H5.6V10H3Zm11 0h7v7h-2.6V5.6H14ZM3 14h2.6v4.4H10V21H3Zm15.4 0H21v7h-7v-2.6h4.4Z',
}

export function iconSvg(id: IconId): string {
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${ICONS[id]}"/></svg>`
}

const paths = new Map<IconId, Path2D>()

/** Draws a mark with its middle at x, y. */
export function drawIcon(g: CanvasRenderingContext2D, id: IconId, x: number, y: number, size: number, color: string): void {
  let p = paths.get(id)
  if (!p) paths.set(id, (p = new Path2D(ICONS[id])))
  g.save()
  g.translate(x - size / 2, y - size / 2)
  g.scale(size / 24, size / 24)
  g.fillStyle = color
  g.fill(p, 'evenodd')
  g.restore()
}
