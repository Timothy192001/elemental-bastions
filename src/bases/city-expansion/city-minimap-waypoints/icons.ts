// The stations' signs, as strokes on a 24 x 24 field: the same on the map, the compass and the markers in the city.
import type { StationKind } from './cityPlan.ts'

const PATHS: Readonly<Record<StationKind | 'breach', string>> = {
  'war-gate': 'M5 20V11a7 7 0 0 1 14 0v9M12 4v16M5 13h14',
  blacksmith: 'M4 7h16v3c-4 0-6 1-6 4l2 4H8l2-4c0-2-5-2-6-7z',
  marketplace: 'M4 11l2-6h12l2 6zM6.5 11v8h11v-8',
  training: 'M5 4l12 12M19 4L7 16M14 19l6-6M10 19l-6-6',
  'war-room': 'M7 3v18M7 4h12l-4 4.500 4 4.500H7',
  arena: 'M3 12a9 7 0 0 0 18 0 9 7 0 0 0-18 0M8 12a4 3 0 0 0 8 0 4 3 0 0 0-8 0',
  ramparts: 'M3 20h5v-5h4.500v-5H17V5h4',
  breach: 'M12 3l10 17H2zM12 9.500v5M12 17.200v.300',
}
export type IconId = keyof typeof PATHS

const made = new Map<IconId, Path2D>()

/** Draws a sign with its middle at `x, y`, `size` across. */
export function drawIcon(g: CanvasRenderingContext2D, id: IconId, x: number, y: number, size: number, color: string, weight = 2.6): void {
  let p = made.get(id)
  if (!p) made.set(id, (p = new Path2D(PATHS[id])))
  const k = size / 24
  g.save()
  g.translate(x - size / 2, y - size / 2)
  g.scale(k, k)
  g.lineWidth = weight
  g.lineCap = g.lineJoin = 'round'
  g.strokeStyle = color
  g.stroke(p)
  g.restore()
}

export const cssColor = (hex: number, alpha = 1): string => `rgba(${hex >> 16}, ${(hex >> 8) & 255}, ${hex & 255}, ${alpha})`
export const RED = '#ff5a48'
export const INK = 'rgba(10, 12, 18, 0.92)'
