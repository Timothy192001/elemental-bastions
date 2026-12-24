// The city engraved on a plate: one canvas a city, drawn once, that the dial and the big map both show. North is up.
import type { Point, Polygon } from '../../layout/index.ts'
import type { CityMap, MapRoad } from './map.ts'
import { NAV_THEMES, css } from './theme.ts'

export interface CityPlate {
  canvas: HTMLCanvasElement
  /** Pixels a metre. */
  scale: number
  /** Metres from the middle to the plate's edge. */
  reach: number
}

const MARGIN = 1.1

/** East is -x, so x runs to the left. */
function trace(g: CanvasRenderingContext2D, area: readonly Point[], k: number, close = true): void {
  g.beginPath()
  area.forEach((p, i) => (i ? g.lineTo(-p.x * k, -p.z * k) : g.moveTo(-p.x * k, -p.z * k)))
  if (close) g.closePath()
}

/** Fine slanted lines, as an engraver shades. */
function hatch(size: number, color: string): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d') as CanvasRenderingContext2D
  g.strokeStyle = color
  g.lineWidth = size / 7
  g.beginPath()
  for (const o of [-size, 0, size]) {
    g.moveTo(o, size)
    g.lineTo(o + size, 0)
  }
  g.stroke()
  return c
}

export const plateReach = (map: CityMap): number => map.half * MARGIN + 3

/** `pixels`: the plate's side, at most; a small city does not need them all. */
export function drawPlate(map: CityMap, pixels: number): CityPlate {
  const reach = plateReach(map)
  const side = Math.round(Math.min(pixels, reach * 2 * 12))
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = side
  const g = canvas.getContext('2d') as CanvasRenderingContext2D
  g.translate(side / 2, side / 2)
  paintCity(g, map, side / (reach * 2))
  return { canvas, scale: side / (reach * 2), reach }
}

/** The city round the canvas's origin, `k` pixels a metre: as sharp at any size. */
export function paintCity(g: CanvasRenderingContext2D, map: CityMap, k: number): void {
  const t = NAV_THEMES[map.faction]
  const side = plateReach(map) * 2 * k
  g.save()
  g.lineJoin = 'round'
  const thin = Math.max(1, 0.22 * k)
  const fill = (area: Polygon, color: string): void => {
    trace(g, area, k)
    g.fillStyle = color
    g.fill()
  }
  const road = (r: MapRoad, color: string, grow: number): void => {
    if (r.area) {
      trace(g, r.area, k)
      g.fillStyle = color
      g.fill()
      if (grow) {
        g.lineWidth = grow * 2 * k
        g.strokeStyle = color
        g.stroke()
      }
    } else if (r.loop) {
      trace(g, r.loop, k)
      g.lineWidth = Math.max(1.2, (r.width + grow * 2) * k)
      g.strokeStyle = color
      g.stroke()
    }
  }

  g.fillStyle = css(t.field)
  g.fillRect(-side / 2, -side / 2, side, side)
  const lines = g.createPattern(hatch(7, css(t.ink, 0.16)), 'repeat')
  if (lines) {
    g.fillStyle = lines
    g.fillRect(-side / 2, -side / 2, side, side)
  }
  // The wall throws a shadow on the open land round it.
  g.save()
  g.shadowColor = css(t.ink, 0.85)
  g.shadowBlur = 5 * k
  fill(map.outline, css(t.ground))
  g.restore()
  g.save()
  trace(g, map.outline, k)
  g.clip()
  for (const c of map.courts) fill(c, css(t.court))
  for (const r of map.roads) road(r, css(t.ink, 0.4), 0.45)
  for (const r of map.roads) road(r, css(t.road), 0)
  for (const c of map.courts) {
    trace(g, c, k)
    g.strokeStyle = css(t.ink, 0.45)
    g.lineWidth = thin
    g.stroke()
  }
  for (const w of map.water) {
    road(w, css(t.ink, 0.6), 0.6)
    road(w, css(t.water), 0)
  }
  // The avenues' bridges over the water.
  if (map.water.length) for (const r of map.roads) if (r.area) road(r, css(t.road), 0)
  g.restore()

  // Buildings stand up a little: a shadow to one side, a lit edge.
  g.save()
  g.translate(0.8 * k, 0.8 * k)
  for (const b of map.blocks) fill(b.area, css(t.ink, 0.45))
  g.restore()
  for (const b of map.blocks) fill(b.area, css(b.key ? t.keyBlock : t.block))
  for (const b of map.blocks) {
    trace(g, b.area, k)
    g.strokeStyle = b.key ? css(t.metal[2], 0.85) : css(t.ink, 0.6)
    g.lineWidth = b.key ? thin * 1.6 : thin
    g.stroke()
  }

  const walls = (color: string, grow: number): void => {
    g.strokeStyle = color
    g.lineCap = 'square'
    for (const w of map.walls) {
      trace(g, [w.from, w.to], k, false)
      g.lineWidth = Math.max(2, (w.thickness + grow) * k)
      g.stroke()
    }
  }
  walls(css(t.wall), 1)
  walls(css(t.metal[1]), -0.6)
  walls(css(t.wall), -1.5)
  g.restore()
}
