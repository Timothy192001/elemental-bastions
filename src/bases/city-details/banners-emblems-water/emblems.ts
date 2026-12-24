// The four faction emblems and the carvers' glyphs, as plain outlines (pure). Drawn for this game from simple geometry:
// Stone's Split Keystone, Flame's Forge Spark, Gale's Feather Kite, Tide's Twin Crests.
//
// One set of outlines is embroidered on cloth, cast in metal and cut into stone. Unit space: x and y in -1..1, y up.
import type { FactionId, Rng } from '../../core/index.ts'

export type Pt = readonly [number, number]

/** A piece of an emblem: its outline, and what is cut out of it. */
export interface EmblemShape {
  outline: readonly Pt[]
  holes?: readonly (readonly Pt[])[]
}

export const EMBLEM_NAMES: Readonly<Record<FactionId, string>> = {
  stone: 'Split Keystone',
  flame: 'Forge Spark',
  gale: 'Feather Kite',
  tide: 'Twin Crests',
}

const mirror = (pts: readonly Pt[]): Pt[] => pts.map(([x, y]): Pt => [-x, y]).reverse()

function ngon(n: number, r: number, turn = 0): Pt[] {
  return Array.from({ length: n }, (_, i): Pt => {
    const a = turn + (i / n) * Math.PI * 2
    return [Math.cos(a) * r, Math.sin(a) * r]
  })
}

/** A stroke along a smooth line through `points`, `half[i]` wide to either side at each. */
function sweep(points: readonly Pt[], half: readonly number[], steps = 3): Pt[] {
  const left: Pt[] = []
  const right: Pt[] = []
  const at = (i: number): Pt => points[Math.min(points.length - 1, Math.max(0, i))]
  const spline = (i: number, t: number, k: 0 | 1): number => {
    const [p, q, r, s] = [at(i - 1)[k], at(i)[k], at(i + 1)[k], at(i + 2)[k]]
    return 0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t * t + (3 * q - p - 3 * r + s) * t * t * t)
  }
  const n = (points.length - 1) * steps
  for (let j = 0; j <= n; j++) {
    const i = Math.min(points.length - 2, Math.floor(j / steps))
    const t = j / steps - i
    const x = spline(i, t, 0)
    const y = spline(i, t, 1)
    const dx = spline(i, Math.min(1, t + 0.05), 0) - spline(i, Math.max(0, t - 0.05), 0)
    const dy = spline(i, Math.min(1, t + 0.05), 1) - spline(i, Math.max(0, t - 0.05), 1)
    const l = Math.hypot(dx, dy) || 1
    const w = half[i] + (half[i + 1] - half[i]) * t
    left.push([x - (dy / l) * w, y + (dx / l) * w])
    if (w > 0.004) right.push([x + (dy / l) * w, y - (dx / l) * w])
  }
  return right.concat(left.reverse())
}

function kite(cx: number, cy: number, angle: number, near: number, far: number, half: number, belly: number): Pt[] {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const at = (along: number, across: number): Pt => [cx + c * along - s * across, cy + s * along + c * across]
  return [at(near, 0), at(near + (far - near) * belly, -half), at(far, 0), at(near + (far - near) * belly, half)]
}

function stone(): EmblemShape[] {
  // A keystone in three locked blocks, on two worn courses, inside a six-sided frame.
  return [
    { outline: ngon(6, 1, Math.PI / 6), holes: [ngon(6, 0.87, Math.PI / 6)] },
    { outline: [[-0.5, 0.52], [-0.4, 0.14], [-0.1, 0.14], [-0.02, 0.24], [0.06, 0.24], [0.06, 0.52]] },
    { outline: [[0.13, 0.52], [0.13, 0.17], [0.02, 0.17], [-0.06, 0.07], [-0.38, 0.07], [-0.3, -0.24], [0.3, -0.24], [0.5, 0.52]] },
    { outline: [[-0.56, -0.32], [-0.62, -0.46], [-0.08, -0.46], [0, -0.38], [0.08, -0.46], [0.62, -0.46], [0.56, -0.32]] },
    { outline: [[-0.36, -0.54], [-0.3, -0.64], [0.3, -0.64], [0.36, -0.54], [0.12, -0.54], [0, -0.46], [-0.12, -0.54]] },
  ]
}

function flame(): EmblemShape[] {
  // A struck spark: a cut core, long and short facets flying off it, over the lip of a crucible.
  const out: EmblemShape[] = [{ outline: ngon(4, 0.17, 0).map(([x, y]): Pt => [x, y * 1.35 + 0.16]) }]
  const rays: [number, number, number][] = [[90, 0.98, 0.115], [45, 0.62, 0.075], [135, 0.62, 0.075], [12, 0.84, 0.09], [168, 0.84, 0.09]]
  for (const [deg, far, half] of rays) {
    out.push({ outline: kite(0, 0.12, (deg * Math.PI) / 180, 0.27, far - (deg === 90 ? 0.1 : 0), half, 0.32) })
  }
  const lip: Pt[] = [[-0.92, -0.12], [-0.72, -0.16], [-0.44, -0.44], [0, -0.56], [0.44, -0.44], [0.72, -0.16], [0.92, -0.12], [0.6, -0.56], [0.2, -0.76], [0, -0.96], [-0.2, -0.76], [-0.6, -0.56]]
  out.push({ outline: lip })
  out.push({ outline: [[0, -0.12], [0.24, -0.26], [0, -0.42], [-0.24, -0.26]] })
  return out
}

function gale(): EmblemShape[] {
  // A tall kite of feather slats on a split spar, its tail a run of falling cuts.
  const out: EmblemShape[] = []
  const rows: [number, number, number][] = [[0.94, 0.42, 0.3], [0.62, 0.2, 0.52], [0.36, -0.06, 0.66], [0.1, -0.3, 0.46], [-0.14, -0.5, 0.26]]
  for (const [top, low, w] of rows) {
    const slat: Pt[] = [[0.045, top - 0.08], [0.045, low - 0.02], [w * 0.55, low + 0.1], [w, low + 0.3], [w * 0.52, low + 0.26]]
    out.push({ outline: slat }, { outline: mirror(slat) })
  }
  out.push({ outline: [[0, -0.52], [0.1, -0.64], [0, -0.76], [-0.1, -0.64]] })
  out.push({ outline: [[0, -0.8], [0.065, -0.89], [0, -0.98], [-0.065, -0.89]] })
  return out
}

function tide(): EmblemShape[] {
  // Two wave crests breaking away from each other, a drop thrown up between them, still water in cuts beneath.
  const crest = sweep([[0.07, -0.34], [0.42, -0.36], [0.78, -0.14], [0.86, 0.26], [0.6, 0.5], [0.36, 0.32], [0.46, 0.1]], [0.16, 0.17, 0.15, 0.12, 0.09, 0.06, 0.002])
  const drop: Pt[] = [[0, 0.98]]
  for (let i = 0; i <= 8; i++) {
    const a = 0.42 - (i / 8) * (Math.PI + 0.84)
    drop.push([Math.cos(a) * 0.2, 0.38 + Math.sin(a) * 0.2])
  }
  const cut = (y: number, w: number): EmblemShape => ({ outline: [[-w, y], [-w * 0.5, y - 0.07], [0, y - 0.02], [w * 0.5, y - 0.07], [w, y], [w * 0.5, y + 0.05], [0, y + 0.1], [-w * 0.5, y + 0.05]] })
  return [{ outline: crest }, { outline: mirror(crest) }, { outline: drop.reverse() }, cut(-0.7, 0.62), cut(-0.9, 0.34)]
}

const SHAPES: Readonly<Record<FactionId, readonly EmblemShape[]>> = { stone: stone(), flame: flame(), gale: gale(), tide: tide() }

export function emblemShapes(faction: FactionId): readonly EmblemShape[] {
  return SHAPES[faction]
}

/** Signed distance to a set of shapes: under 0 inside, in the shapes' own units. */
export function shapesDistance(shapes: readonly EmblemShape[], x: number, y: number): number {
  let best = Infinity
  let inside = false
  const ring = (pts: readonly Pt[]): void => {
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [ax, ay] = pts[j]
      const [bx, by] = pts[i]
      const ex = bx - ax
      const ey = by - ay
      const px = x - ax
      const py = y - ay
      const len = ex * ex + ey * ey
      const t = len > 0 ? Math.min(1, Math.max(0, (px * ex + py * ey) / len)) : 0
      const dx = px - ex * t
      const dy = py - ey * t
      const d = dx * dx + dy * dy
      if (d < best) best = d
      if (ay > y !== by > y && x < (ex * (y - ay)) / ey + ax) inside = !inside
    }
  }
  for (const s of shapes) {
    ring(s.outline)
    for (const h of s.holes ?? []) ring(h)
  }
  return inside ? -Math.sqrt(best) : Math.sqrt(best)
}

/** A square of distances over -span..span, read smoothly between its points: crisp edges at any size, for little work. */
export class DistanceField {
  private readonly data: Float32Array
  private readonly size: number
  private readonly span: number

  constructor(shapes: readonly EmblemShape[], size = 96, span = 1.15) {
    this.size = size
    this.span = span
    this.data = new Float32Array(size * size)
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        this.data[j * size + i] = shapesDistance(shapes, (i / (size - 1)) * 2 * span - span, (j / (size - 1)) * 2 * span - span)
      }
    }
  }

  at(x: number, y: number): number {
    const n = this.size - 1
    const fx = ((x + this.span) / (2 * this.span)) * n
    const fy = ((y + this.span) / (2 * this.span)) * n
    if (!(fx >= 0 && fy >= 0 && fx < n && fy < n)) return 1
    const i = Math.floor(fx)
    const j = Math.floor(fy)
    const u = fx - i
    const v = fy - j
    const k = j * this.size + i
    const d = this.data
    return (d[k] * (1 - u) + d[k + 1] * u) * (1 - v) + (d[k + this.size] * (1 - u) + d[k + this.size + 1] * u) * v
  }
}

/** One stroke of a glyph, from end to end, in a cell -0.5..0.5 wide and high. */
export type Stroke = readonly [Pt, Pt]

/**
 * An invented carvers' mark: three small signs stacked on one axis, the same on both sides, with no upright post, so it
 * is not taken for a letter of any real script. Each faction has its own middle sign. It stands for nothing.
 */
export function glyphStrokes(faction: FactionId, rng: Rng): Stroke[] {
  const out: Stroke[] = []
  const pair = (ax: number, ay: number, bx: number, by: number): void => { out.push([[ax, ay], [bx, by]], [[-ax, ay], [-bx, by]]) }
  const pick = (n: number): number => Math.floor(rng() * n)
  const top = pick(3)
  if (top === 0) pair(0.36, 0.28, 0, 0.46)
  else if (top === 1) pair(0.34, 0.46, 0.13, 0.3)
  else out.push([[-0.3, 0.4], [0.3, 0.4]])
  const w = 0.2 + pick(3) * 0.07
  if (faction === 'stone') {
    pair(w, 0.14, w, -0.14)
    out.push(pick(2) ? [[-w, 0.14], [w, 0.14]] : [[-w, -0.14], [w, -0.14]])
  } else if (faction === 'flame') {
    pair(0, 0.19, w * 0.8, 0)
    pair(w * 0.8, 0, 0, -0.19)
  } else if (faction === 'gale') {
    pair(w + 0.08, 0.13, 0.05, 0.03)
    pair(w + 0.08, -0.05, 0.05, -0.15)
  } else {
    pair(w, 0.16, w * 0.75, -0.06)
    pair(w * 0.75, -0.06, 0, -0.16)
  }
  const foot = pick(3)
  if (foot === 0) out.push([[-0.32, -0.36], [0.32, -0.36]])
  else if (foot === 1) pair(0.32, -0.28, 0, -0.45)
  else pair(0.34, -0.38, 0.13, -0.38)
  return out
}
