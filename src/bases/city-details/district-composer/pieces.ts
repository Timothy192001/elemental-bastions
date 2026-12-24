// What the composer draws by itself wherever no registry offers something better: every plot, prop and street,
// shaped from the theme. Each is written in its own frame, front to +z, foot at y = 0.
import { makeRng, type Rng } from '../../core/index.ts'
import type { DensityTier, PlotKind, PropKind, ThemeConfig } from './types.ts'
import { PLOT_RULES, distanceToRoad, type PlannedPlot, type PlannedRoad } from './plan.ts'
import { circleRing, rectRing, type CityWriter, type Ring, type V3 } from './writer.ts'
import { distanceToPolygon } from '../../layout/index.ts'

interface Draw {
  w: CityWriter
  t: ThemeConfig
  /** 0, 1 or 2: how fine. */
  fine: number
  rnd: Rng
}

export const FINENESS: Readonly<Record<DensityTier, number>> = { low: 0, medium: 1, high: 2 }

/** Lighter (above 1) or darker. */
function shade(c: number, k: number): number {
  const f = (v: number): number => Math.min(255, Math.round(v * k))
  return (f((c >> 16) & 255) << 16) | (f((c >> 8) & 255) << 8) | f(c & 255)
}

const both = [-1, 1] as const

/** A hipped roof with a hollow slope, turned-up corners and a capped ridge. `w`, `d`: over the eaves. */
function roof({ w, t, fine }: Draw, width: number, depth: number, y: number, rise = 1): number {
  const span = Math.min(width, depth)
  const h = (span / 2) * t.roofPitch * rise
  const along = width >= depth
  const ridge = Math.max(0.24, Math.abs(width - depth) + span * 0.12)
  const [rw, rd] = along ? [ridge, 0.24] : [0.24, ridge]
  const lift = t.eaveLift
  const steps = fine === 0 ? [0, 0.5, 1] : [0, 0.22, 0.5, 0.78, 1]
  const slope = steps.map((s): Ring => {
    // Shallow at the eaves, steep at the ridge.
    const up = s * 0.62 + s * s * 0.38
    return rectRing(width + (rw - width) * s, depth + (rd - depth) * s, y + 0.14 + h * up, 0.14 * (1 - s) + 0.02, lift * (1 - s) ** 2 + 0.0001)
  })
  const { roof: tile, timber, trim } = t.palette
  // The eaves board under the tiles, closed below.
  w.at().loft('wood', [rectRing(width - 0.12, depth - 0.12, y, 0.14, lift + 0.0001), rectRing(width, depth, y + 0.14, 0.14, lift + 0.0001)], { color: timber, bottom: true, top: false })
  w.loft('roof', slope, { color: tile })
  const top = y + 0.14 + h
  w.at(0, top - 0.06, 0, along ? 0 : Math.PI / 2).block('trim', ridge + 0.3, 0.26, 0.34, shade(tile, 1.25), { bevel: 0.09, bottom: true })
  for (const s of both) {
    const [x, z] = along ? [s * (ridge / 2 + 0.1), 0] : [0, s * (ridge / 2 + 0.1)]
    w.at(x, top - 0.05, z).turned('trim', [[0.16, 0], [0.2, 0.18], [0.1, 0.42], [0.13, 0.52], [0, 0.78]], fine === 0 ? 5 : 8, trim)
  }
  if (fine === 2) {
    // Rafter ends along the two long eaves.
    const [len, off] = along ? [width, depth / 2 - 0.3] : [depth, width / 2 - 0.3]
    const n = Math.floor((len - 2) / 0.8)
    for (let i = 0; i <= n; i++) {
      const a = -len / 2 + 1 + ((len - 2) * i) / n
      for (const s of both) w.at(along ? a : s * off, y - 0.12, along ? s * off : a, along ? 0 : Math.PI / 2).bar('wood', 0.11, 0.14, 0.42, shade(timber, 0.85))
    }
  }
  return top
}

/** A door in a stone surround with a step and a small canopy. Stands on the wall at (x, z). */
function door({ w, t, fine }: Draw, x: number, z: number, ry: number, width: number, height: number): void {
  const p = t.palette
  const c = Math.cos(ry)
  const s = Math.sin(ry)
  const at = (lx: number, y: number, lz: number): CityWriter => w.at(x + lx * c + lz * s, y, z - lx * s + lz * c, ry)
  for (const k of both) at(k * (width / 2 + 0.14), 0, 0.1).block('trim', 0.28, height, 0.36, p.trim, { bevel: 0.04 })
  at(0, height, 0.12).block('trim', width + 0.8, 0.32, 0.44, p.trim, { bevel: 0.06, bottom: true })
  at(0, 0, 0.25).block('trim', width + 0.7, 0.14, 0.5, shade(p.trim, 0.85), { bevel: 0.05 })
  at(0, 0.14, 0.03).bar('wood', width, height - 0.14, 0.08, p.timber, false)
  if (fine > 0) {
    for (const y of [0.45, height * 0.55, height - 0.3]) at(0, y, 0.08).bar('metal', width * 0.94, 0.09, 0.05, p.metal)
    at(width * 0.3, height * 0.42, 0.1).turned('metal', [[0.05, 0], [0.09, 0.04], [0.05, 0.12]], 6, shade(p.metal, 1.4))
  }
}

/** A lit window: frame proud of the wall, sill, the pane set back, bars across it. */
function window({ w, t, fine }: Draw, x: number, y: number, z: number, ry: number, width = 0.8, height = 1): void {
  const p = t.palette
  const c = Math.cos(ry)
  const s = Math.sin(ry)
  const at = (lx: number, ly: number, lz: number): CityWriter => w.at(x + lx * c + lz * s, y + ly, z - lx * s + lz * c, ry)
  at(0, 0, 0.005).bar('glow', width, height, 0.03, p.glow, false)
  for (const k of both) at((k * width) / 2, 0, 0.06).bar('wood', 0.1, height, 0.14, p.timber, false)
  at(0, height, 0.07).block('trim', width + 0.34, 0.14, 0.22, p.trim, { bevel: 0.03, bottom: true })
  at(0, -0.12, 0.09).block('trim', width + 0.3, 0.12, 0.26, p.trim, { bevel: 0.03, bottom: true })
  if (fine > 0) {
    at(0, 0, 0.04).bar('wood', 0.05, height, 0.05, p.timber, false)
    at(0, height * 0.55, 0.04).bar('wood', width, 0.05, 0.05, p.timber, false)
  }
}

interface HouseOptions {
  floors?: number
  chimney?: boolean
  doorWidth?: number
  roofRise?: number
}

/** A building: battered plinth, quoins, string course, cornice, windows in bays, roof. Fills its footprint. */
function building(d: Draw, p: PlannedPlot, o: HouseOptions = {}): void {
  const { w, t, fine, rnd } = d
  const c = t.palette
  const inset = PLOT_RULES[p.kind].inset
  const bw = p.width - inset * 2 - 0.16
  const bd = p.depth - inset * 2 - 0.16
  const h = p.height * (0.95 + rnd() * 0.1)
  const base = 0.55
  w.at().loft('trim', [rectRing(bw + 0.16, bd + 0.16, 0, 0.1), rectRing(bw + 0.1, bd + 0.1, base - 0.08, 0.1), rectRing(bw, bd, base, 0.06)], { color: c.trim, top: false })
  w.at().loft('wall', [rectRing(bw, bd, base, 0.06), rectRing(bw, bd, h, 0.06)], { color: c.wall, top: false })
  // Quoins: long and short stones up each corner.
  const stones = fine === 0 ? 1 : Math.max(3, Math.round((h - base) / (fine === 1 ? 0.8 : 0.55)))
  const q = (h - base) / stones
  for (const sx of both) {
    for (const sz of both) {
      for (let i = 0; i < stones; i++) {
        const long = i % 2 === 0
        w.at(sx * (bw / 2 - (long ? 0.24 : 0.15) + 0.05), base + i * q, sz * (bd / 2 - (long ? 0.15 : 0.24) + 0.05))
          .block('trim', long ? 0.48 : 0.3, q - 0.03, long ? 0.3 : 0.48, shade(c.trim, 0.94 + rnd() * 0.12), { bevel: 0.03 })
      }
    }
  }
  w.at().loft('trim', [rectRing(bw + 0.02, bd + 0.02, h - 0.3, 0.06), rectRing(bw + 0.34, bd + 0.34, h - 0.08, 0.06), rectRing(bw + 0.34, bd + 0.34, h + 0.02, 0.06)], { color: c.trim, bottom: true })
  const floors = o.floors ?? 1
  for (let f = 1; f < floors; f++) {
    const y = base + ((h - base) * f) / floors - 0.1
    w.at().loft('trim', [rectRing(bw, bd, y, 0.06), rectRing(bw + 0.16, bd + 0.16, y + 0.06, 0.06), rectRing(bw + 0.16, bd + 0.16, y + 0.16, 0.06), rectRing(bw, bd, y + 0.22, 0.06)], { color: c.trim, top: false })
  }
  const dw = o.doorWidth ?? 1.1
  door(d, 0, bd / 2, 0, dw, Math.min(2.2, h * 0.68))
  // Bays of windows on every side; the front leaves room for the door.
  const wy = (h - base) / floors
  const sides: readonly (readonly [number, number, number])[] = [[0, bw, bd / 2], [Math.PI / 2, bd, bw / 2], [Math.PI, bw, bd / 2], [-Math.PI / 2, bd, bw / 2]]
  sides.forEach(([ry, len, off], side) => {
    if (fine === 0 && side === 2) return
    const bays = Math.max(1, Math.floor((len - 1.2) / 2.1))
    for (let i = 0; i < bays; i++) {
      const a = ((i + 0.5) / bays - 0.5) * (len - 1.2)
      for (let f = 0; f < floors; f++) {
        if (side === 0 && f === 0 && Math.abs(a) < dw / 2 + 0.95) continue
        const y = base + wy * f + wy * 0.28
        window(d, a * Math.cos(ry) + off * Math.sin(ry), y, -a * Math.sin(ry) + off * Math.cos(ry), ry, 0.78, Math.min(1.1, wy * 0.4))
      }
      if (t.timbered && fine > 0 && bays > 1 && i > 0) {
        const m = (i / bays - 0.5) * (len - 1.2)
        if (side === 0 && Math.abs(m) < dw / 2 + 0.4) continue
        w.at(m * Math.cos(ry) + off * Math.sin(ry), base, -m * Math.sin(ry) + off * Math.cos(ry), ry).bar('wood', 0.16, h - base - 0.3, 0.12, c.timber, false)
      }
    }
  })
  const top = roof(d, p.width, p.depth, h, o.roofRise)
  if (o.chimney) {
    const x = bw * 0.27 * (rnd() < 0.5 ? -1 : 1)
    const z = -bd * 0.16
    w.at(x, h * 0.9, z).block('wall', 0.8, top - h * 0.9 + 0.3, 0.8, shade(c.wall, 0.9))
    w.at(x, top + 0.3, z).block('trim', 1, 0.2, 1, c.trim, { bottom: true })
    for (const s of both) w.at(x + s * 0.2, top + 0.5, z).turned('trim', [[0.15, 0], [0.12, 0.34], [0.15, 0.4]], 7, shade(c.roof, 1.1))
  }
}

/** A flat paved or beaten floor in a dressed kerb. */
function floor({ w, t }: Draw, p: PlannedPlot, paved: boolean): void {
  const c = t.palette
  const h = p.height
  w.at().loft('trim', [rectRing(p.width, p.depth, 0, 0.5), rectRing(p.width, p.depth, h - 0.02, 0.5), rectRing(p.width - 0.06, p.depth - 0.06, h, 0.5), rectRing(p.width - 0.9, p.depth - 0.9, h, 0.4)], { color: c.trim, top: false })
  w.loft(paved ? 'paving' : 'road', [rectRing(p.width - 0.9, p.depth - 0.9, h, 0.4)], { color: paved ? c.paving : shade(c.road, 0.92) })
  if (!paved) return
  // A band of dressed stone inlaid round the middle.
  const r = Math.min(p.width, p.depth) * 0.34
  w.loft('trim', [circleRing(r, h + 0.004, 28), circleRing(r - 0.5, h + 0.012, 28)], { color: shade(c.trim, 0.92), top: false })
}

function monument(d: Draw, p: PlannedPlot): void {
  const { w, t, fine } = d
  const c = t.palette
  const r = Math.min(p.width, p.depth) / 2
  const sides = fine === 0 ? 10 : 16
  const steps: readonly (readonly [number, number])[] = [[1, 0], [1, 0.26], [0.97, 0.3], [0.84, 0.3], [0.84, 0.58], [0.81, 0.62]]
  if (t.signature === 'basin') {
    w.at().turned('trim', [...steps, [0.8, 0.95], [0.84, 1.05], [0.76, 1.05], [0.74, 0.8]].map(([a, b]) => [a * r, b] as const), sides, c.trim, false)
    w.at(0, 0.86).turned('glow', [[r * 0.75, 0], [r * 0.72, 0.02]], sides, shade(c.cloth, 0.75))
    const h = p.height - 1
    w.at(0, 0.6).turned('trim', [[r * 0.2, 0], [r * 0.14, 0.4], [r * 0.12, h * 0.45], [r * 0.42, h * 0.56], [r * 0.45, h * 0.62], [r * 0.38, h * 0.6], [r * 0.1, h * 0.58], [r * 0.08, h * 0.82], [r * 0.22, h * 0.9], [r * 0.24, h * 0.94], [0, h]], sides, shade(c.trim, 1.02))
    return
  }
  w.at().turned('trim', steps.map(([a, b]) => [a * r, b] as const), sides, c.trim, false)
  const h = p.height - 0.6
  if (t.signature === 'cairn') {
    // Four rough slabs leaning in on a standing stone.
    w.at(0, 0.6).block('wall', r * 0.5, h, r * 0.42, shade(c.wall, 1.1), { bevel: 0.24, taper: 0.4 })
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4
      const k = 0.5 + d.rnd() * 0.18
      w.at(Math.sin(a) * r * 0.5, 0.52, Math.cos(a) * r * 0.5, a, -0.16).block('wall', r * 0.36, h * k, r * 0.24, shade(c.wall, 0.95 + d.rnd() * 0.15), { bevel: 0.14, taper: 0.3 })
    }
    w.at(0, 0.6 + h * 0.62, r * 0.17).block('glow', r * 0.12, 0.5, 0.12, c.glow, { bottom: true })
  } else if (t.signature === 'firebowl') {
    const g = h - 1.3
    w.at(0, 0.6).turned('wall', [[r * 0.36, 0], [r * 0.3, 0.3], [r * 0.2, g * 0.5], [r * 0.24, g * 0.9], [r * 0.34, g]], 6, c.wall, false)
    w.at(0, 0.6 + g - 0.1).turned('metal', [[r * 0.22, 0], [r * 0.52, 0.42], [r * 0.6, 0.72], [r * 0.56, 0.74], [r * 0.46, 0.55]], sides, c.metal)
    flame(d, 0, g + 1.05, 0, r * 0.44, 1.1)
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3
      w.at(Math.sin(a) * r * 0.66, 0.55, Math.cos(a) * r * 0.66, a).block('wall', 0.44, 1.1 + (i % 2) * 0.5, 0.4, shade(c.wall, 0.9), { bevel: 0.1, taper: 0.2 })
    }
  } else {
    // A tall mast in stays, with streamers and turning rings.
    w.at(0, 0.6).turned('trim', [[r * 0.3, 0], [r * 0.24, 0.5], [r * 0.12, 0.7]], 10, c.trim)
    w.at(0, 0.6).turned('wood', [[0.2, 0], [0.16, h * 0.6], [0.07, h]], 8, c.timber)
    for (const [k, s] of [[0.52, 1.25], [0.68, 0.95], [0.83, 0.65]] as const) {
      const n = fine === 0 ? 10 : 18
      const ring = (q: number, yy: number): Ring => circleRing(q, yy, n)
      w.at(0, 0.6 + h * k, 0, 0, 0.22).loft('metal', [ring(s, 0), ring(s + 0.07, 0.08), ring(s, 0.16), ring(s - 0.07, 0.08), ring(s, 0)], { color: shade(c.metal, 1.2), top: false, smooth: true })
      for (let i = 0; i < 4; i++) w.at(0, 0.6 + h * k + 0.05, 0, (i * Math.PI) / 4).bar('metal', s * 2, 0.05, 0.05, c.metal)
    }
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4
      pennant(d, 0.1, 0.6 + h * (0.9 - i * 0.05), a, 1.9, 0.5, i % 2 ? c.cloth : shade(c.glow, 0.92))
    }
  }
}

function flame({ w, t }: Draw, x: number, y: number, z: number, r: number, h: number): void {
  const c = t.palette.glow
  w.at(x, y, z).turned('glow', [[r, 0], [r * 0.9, h * 0.12], [r * 0.5, h * 0.2]], 9, shade(c, 0.8))
  for (let i = 0; i < 5; i++) {
    const a = i * 2.4
    const k = i === 0 ? 0 : r * 0.5
    const s = (i === 0 ? 1 : 0.62) * h
    w.at(x + Math.sin(a) * k, y + 0.04, z + Math.cos(a) * k, a, -0.12).turned('glow', [[r * 0.24, 0], [r * 0.32, s * 0.25], [r * 0.16, s * 0.65], [0, s]], 6, i === 0 ? shade(c, 1.5) : c)
  }
}

/** A streamer flying from a pole. */
function pennant({ w, fine }: Draw, x: number, y: number, a: number, len: number, h: number, color: number): void {
  const n = fine === 0 ? 4 : 8
  const row = (k: number): V3[] =>
    Array.from({ length: n + 1 }, (_, i): V3 => {
      const s = i / n
      return [x + s * len, k * h * (1 - s * 0.75) - s * s * 0.3, Math.sin(s * 7) * 0.12 * s]
    })
  w.at(0, y, 0, a).sheet('cloth', [row(-0.5), row(0.5)], color)
}

function stall(d: Draw, p: PlannedPlot): void {
  const { w, t, fine, rnd } = d
  const c = t.palette
  const W = p.width - 0.7
  const D = p.depth - 0.7
  const h = p.height
  for (const x of both) {
    for (const z of both) w.at(x * (W / 2 - 0.08), 0, z * (D / 2 - 0.08)).bar('wood', 0.14, z > 0 ? h * 0.76 : h * 0.94, 0.14, c.timber, false)
  }
  // The counter: panelled front, thick top; and a shelf behind.
  w.at(0, 0, D / 2 - 0.4).block('wood', W - 0.3, 0.84, 0.5, shade(c.timber, 1.1))
  for (let i = 0; i < 3 * Math.min(1, fine); i++) w.at((i - 1) * (W / 3), 0.14, D / 2 - 0.14).block('wood', W / 3 - 0.24, 0.56, 0.05, shade(c.timber, 1.35), { bevel: 0.02 })
  w.at(0, 0.84, D / 2 - 0.38).block('wood', W - 0.1, 0.08, 0.72, shade(c.timber, 1.5), { bevel: 0.02, bottom: true })
  w.at(0, 1.15, -D / 2 + 0.2).bar('wood', W - 0.2, 0.06, 0.4, c.timber)
  // Wares: jars and boxes, never the same twice.
  const wares = fine === 0 ? 3 : 6
  for (let i = 0; i < wares; i++) {
    const x = ((i + 0.5) / wares - 0.5) * (W - 0.5)
    const s = 0.75 + rnd() * 0.5
    if (rnd() < 0.55) w.at(x, 0.92, D / 2 - 0.4).turned('trim', [[0.07 * s, 0], [0.13 * s, 0.12 * s], [0.12 * s, 0.24 * s], [0.05 * s, 0.3 * s], [0.07 * s, 0.35 * s]], 7, [c.cloth, c.roof, c.leaf][i % 3])
    else w.at(x, 0.92, D / 2 - 0.4, rnd()).block('wood', 0.3 * s, 0.18 * s, 0.24 * s, shade(c.timber, 1.7), { bevel: 0.02 })
    if (fine > 0) w.at(x, 1.21, -D / 2 + 0.2, rnd()).block(i % 2 ? 'cloth' : 'wood', 0.28, 0.16 + rnd() * 0.14, 0.26, i % 2 ? shade(c.cloth, 1.2) : c.timber, { bevel: 0.03 })
  }
  // The awning, in stripes, sagging between its poles, with a scalloped edge.
  const strips = 6
  const rows = fine === 0 ? 3 : 5
  for (let s = 0; s < strips; s++) {
    const x0 = (s / strips - 0.5) * p.width
    const x1 = ((s + 1) / strips - 0.5) * p.width
    const row = (k: number): V3[] => {
      const z = -p.depth / 2 + p.depth * k
      const y = h * (0.97 - k * 0.2) - Math.sin(k * Math.PI) * 0.12
      return [[x0, y, z], [(x0 + x1) / 2, y - 0.02, z], [x1, y, z]]
    }
    const color = s % 2 === 0 ? c.cloth : shade(c.trim, 1.1)
    // From the front back, so the sheet faces up.
    w.at().sheet('cloth', Array.from({ length: rows }, (_, i) => row(1 - i / (rows - 1))), color)
    const y = h * 0.77
    w.sheet('cloth', [[[x0, y - 0.14, p.depth / 2], [(x0 + x1) / 2, y - 0.3, p.depth / 2], [x1, y - 0.14, p.depth / 2]], [[x0, y, p.depth / 2], [(x0 + x1) / 2, y - 0.02, p.depth / 2], [x1, y, p.depth / 2]]], color)
  }
}

function furnace(d: Draw, p: PlannedPlot): void {
  const { w, t, fine } = d
  const c = t.palette
  const s = Math.min(p.width, p.depth) - 0.4
  const h = p.height
  w.at().loft('trim', [rectRing(s, s, 0, 0.4), rectRing(s, s, 0.5, 0.4), rectRing(s - 0.2, s - 0.2, 0.6, 0.36)], { color: c.trim })
  w.loft('wall', [rectRing(s - 0.24, s - 0.24, 0.6, 0.36), rectRing(s - 0.5, s - 0.5, h * 0.32, 0.4), rectRing(s * 0.5, s * 0.5, h * 0.52, 0.3), rectRing(s * 0.4, s * 0.4, h * 0.94, 0.24)], { color: c.wall, top: false })
  for (const k of [0.3, 0.52, 0.72]) {
    const a = k === 0.3 ? s - 0.4 : s * 0.53
    w.loft('metal', [rectRing(a, a, h * k, 0.36), rectRing(a + 0.1, a + 0.1, h * k + 0.05, 0.36), rectRing(a + 0.1, a + 0.1, h * k + 0.2, 0.36), rectRing(a, a, h * k + 0.25, 0.36)], { color: c.metal, top: false })
  }
  w.loft('trim', [rectRing(s * 0.42, s * 0.42, h * 0.92, 0.22), rectRing(s * 0.56, s * 0.56, h * 0.96, 0.26), rectRing(s * 0.56, s * 0.56, h, 0.26), rectRing(s * 0.36, s * 0.36, h, 0.2)], { color: c.trim, top: false })
  w.loft('glow', [rectRing(s * 0.36, s * 0.36, h - 0.1, 0.2)], { color: 0xff6a24 })
  // The mouth, arched in cut stones, with the fire behind an iron grate.
  const z = s / 2 - 0.22
  w.at(0, 0.7, z).block('glow', 1.3, 1.1, 0.1, 0xff7a30, { bevel: 0.3 })
  const n = fine === 0 ? 5 : 9
  for (let i = 0; i < n; i++) {
    const a = ((i / (n - 1)) * 2 - 1) * (Math.PI / 2)
    w.at(Math.sin(a) * 0.8, 1.05 + Math.cos(a) * 0.8, z + 0.02, 0, 0, -a).block('trim', (2.6 / n) * 0.96, 0.34, 0.42, shade(c.trim, 0.9 + (i % 2) * 0.12), { bevel: 0.03, bottom: true })
  }
  for (const k of both) w.at(k * 0.94, 0.55, z + 0.02).block('trim', 0.34, 0.55, 0.42, c.trim)
  for (let i = -2; i <= 2 && fine > 0; i++) w.at(i * 0.24, 0.7, z + 0.1).bar('metal', 0.05, 1.05, 0.05, c.metal)
}

function gateTower(d: Draw, p: PlannedPlot): void {
  const { w, t, fine } = d
  const c = t.palette
  const W = p.width - 0.6
  const D = p.depth - 0.6
  const h = p.height
  w.at().loft('trim', [rectRing(W, D, 0, 0.5), rectRing(W, D, 0.9, 0.5), rectRing(W - 0.3, D - 0.3, 1.1, 0.45)], { color: c.trim, top: false })
  w.loft('wall', [rectRing(W - 0.3, D - 0.3, 1.1, 0.45), rectRing(W - 0.9, D - 0.9, h * 0.8, 0.4)], { color: c.wall, top: false })
  // The fighting gallery, carried out on corbels.
  const g = h * 0.8
  w.loft('trim', [rectRing(W - 0.9, D - 0.9, g - 0.25, 0.4), rectRing(W - 0.1, D - 0.1, g + 0.1, 0.4), rectRing(W - 0.1, D - 0.1, g + 0.3, 0.4)], { color: c.trim })
  crenels(d, W - 0.2, D - 0.2, g + 0.3)
  const nx = fine === 0 ? 3 : 5
  for (let i = 0; i < nx; i++) {
    const a = ((i + 0.5) / nx - 0.5) * (W - 1)
    for (const s of both) w.at(a, g - 0.75, s * (D / 2 - 0.35)).block('trim', 0.3, 0.8, 0.4, shade(c.trim, 0.88), { bevel: 0.08, bottom: true })
  }
  for (const y of [h * 0.26, h * 0.53]) {
    // The wall leans in, so a window stands out where its foot meets it.
    const lean = 0.15 + 0.3 * ((y - 1.1) / (h * 0.8 - 1.1))
    for (const s of both) {
      if (s < 0 || y < h * 0.4) window(d, 0, y, s * (D / 2 - lean), s > 0 ? 0 : Math.PI, 0.46, 1.1)
      if (fine > 0) window(d, s * (W / 2 - lean), y, 0, (s * Math.PI) / 2, 0.46, 1.1)
    }
  }
  // The watch room and its roof.
  const rw = W - 2.4
  const rd = D - 2.4
  w.at(0, g + 0.3).block('wall', rw, 1.7, rd, c.wall, { bevel: 0.02 })
  for (const s of both) window(d, 0, g + 0.75, (s * rd) / 2, s > 0 ? 0 : Math.PI, 0.8, 0.8)
  roof(d, rw + 1, rd + 1, g + 2, 1.25)
  banner(d, 0, h * 0.74, D / 2 - 0.3, 1.3, h * 0.3)
}

/** Merlons with sloped caps round the top of a wall. */
function crenels({ w, t, fine }: Draw, width: number, depth: number, y: number, sides = 4): void {
  const c = t.palette
  const list: readonly (readonly [number, number, number])[] = [[0, width, depth / 2], [Math.PI, width, depth / 2], [Math.PI / 2, depth, width / 2], [-Math.PI / 2, depth, width / 2]]
  for (const [ry, len, off] of list.slice(0, sides)) {
    const n = Math.max(2, Math.round(len / (fine === 0 ? 1.9 : 1.35)))
    const at = (a: number, yy: number): CityWriter => w.at(a * Math.cos(ry) + (off - 0.18) * Math.sin(ry), yy, -a * Math.sin(ry) + (off - 0.18) * Math.cos(ry), ry)
    at(0, y).bar('wall', len, 0.45, 0.34, c.wall, false)
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n - 0.5) * len
      const m = (len / n) * 0.58
      at(a, y + 0.45).bar('wall', m, 0.6, 0.34, c.wall, false)
      at(a, y + 1.05).loft('trim', [rectRing(m + 0.1, 0.46, 0), rectRing(m + 0.1, 0.46, 0.08), rectRing(m * 0.8, 0.08, 0.26)], { color: c.trim, bottom: true })
    }
  }
}

/** A long cloth hung from a bar on a wall, with a border and folds. */
function banner({ w, t, fine }: Draw, x: number, top: number, z: number, width: number, drop: number): void {
  const c = t.palette
  w.at(x, top, z).bar('wood', width + 0.3, 0.09, 0.09, c.timber)
  const cols = fine === 0 ? 4 : 8
  const rows = fine === 0 ? 3 : 6
  const cloth = (k: number, dz: number, color: number, tail: number): void => {
    const grid = Array.from({ length: rows + 1 }, (_, j) =>
      Array.from({ length: cols + 1 }, (_, i): V3 => {
        const u = i / cols
        const v = 1 - j / rows
        const point = v === 1 ? (0.5 - Math.abs(u - 0.5)) * tail : 0
        return [(u - 0.5) * width * k, -(v * drop * k + point) - (1 - k) * drop * 0.3, dz + 0.1 + Math.sin((u - 0.5) * width * k * 8 + v) * 0.045]
      }),
    )
    w.sheet('cloth', grid, color)
  }
  cloth(1, 0, c.cloth, width * 0.4)
  cloth(0.62, 0.05, shade(c.trim, 1.05), 0)
}

function gateArch(d: Draw, p: PlannedPlot): void {
  const { w, t, fine } = d
  const c = t.palette
  const W = p.width
  const D = p.depth
  const h = p.height
  const spring = h * 0.46
  // The span: a wall over a round arch, built of the arch's own stones.
  const n = fine === 0 ? 9 : 15
  const r = W / 2 - 0.8
  const crown = h * 0.68 - spring
  for (const z of [-D / 2 + 0.6, D / 2 - 0.6]) {
    for (let i = 0; i < n; i++) {
      const a = (((i + 0.5) / n) * 2 - 1) * (Math.PI / 2)
      const x = Math.sin(a) * r
      const y = spring + Math.cos(a) * crown
      const tilt = Math.atan2(Math.sin(a) * crown, Math.cos(a) * r)
      const len = Math.hypot(Math.cos(a) * r, Math.sin(a) * crown) * (Math.PI / n) * 1.04
      w.at(x, y, z, 0, 0, -tilt).block('trim', len, i === (n - 1) / 2 ? 1 : 0.72, 1.24, shade(c.trim, 0.92 + (i % 2) * 0.12), { bevel: 0.05, bottom: true })
      // Wall from each stone up to the walkway.
      const foot = y + 0.35
      w.at(x, foot, z).bar('wall', (Math.cos(a) * r * Math.PI) / n + 0.14, h * 0.86 - foot, 0.9, c.wall, false)
    }
    for (const s of both) w.at(s * (W / 2 - 0.35), 0, z).block('trim', 0.7, spring + 0.1, 1.1, c.trim, { bevel: 0.08 })
  }
  w.at(0, h * 0.8).block('trim', W, 0.4, D, c.trim, { bevel: 0.08, bottom: true })
  crenels(d, W, D, h * 0.8 + 0.4, 2)
  // The raised portcullis shows its teeth in the arch.
  for (let i = -5; i <= 5; i++) {
    const x = i * (r / 5.6)
    const y = spring + Math.sqrt(Math.max(0, 1 - (x / r) ** 2)) * crown
    w.at(x, y - 0.75, 0).loft('metal', [rectRing(0.02, 0.02, 0), rectRing(0.13, 0.13, 0.28), rectRing(0.13, 0.13, 1.4)], { color: c.metal, top: false })
  }
  for (const s of both) banner(d, s * W * 0.27, h * 0.8, D / 2 - 0.05, 0.9, 1.5)
}

function rampart(d: Draw, p: PlannedPlot): void {
  const { w, t, fine } = d
  const c = t.palette
  const W = p.width - 0.5
  const D = p.depth - 0.5
  const h = p.height - 1.4
  w.at().loft('trim', [rectRing(W, D, 0), rectRing(W, D, 0.7), rectRing(W, D - 0.3, 0.9)], { color: c.trim, top: false })
  w.loft('wall', [rectRing(W, D - 0.3, 0.9), rectRing(W, D - 0.9, h - 0.3)], { color: c.wall, top: false })
  w.loft('trim', [rectRing(W, D - 0.9, h - 0.3), rectRing(W, D - 0.3, h - 0.05), rectRing(W, D - 0.3, h)], { color: c.trim, top: false })
  w.at(0, h - 0.02).bar('paving', W, 0.02, D - 0.3, c.paving, false)
  crenels(d, W, D - 0.3, h, 2)
  const n = Math.max(2, Math.round(W / (fine === 0 ? 9 : 5.4)))
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * W
    for (const s of both) {
      const lean = s > 0 ? 0 : Math.PI
      w.at(x, 0, s * (D / 2 - 0.36), lean).loft('trim', [rectRing(1.1, 0.7, 0, 0.08), rectRing(0.95, 0.66, h * 0.55, 0.08), rectRing(0.8, 0.2, h * 0.8, 0.04)], { color: shade(c.trim, 0.93) })
    }
    if (i % 2 === 0 && i < n - 1 && fine > 0) banner(d, x + W / n / 2, h - 0.5, D / 2 - 0.3, 1, h * 0.5)
  }
}

function arena(d: Draw, p: PlannedPlot): void {
  const { w, t, fine } = d
  const c = t.palette
  const r = Math.min(p.width, p.depth) / 2 - 0.3
  const h = p.height
  const turn = Math.PI / 8
  // `r` reaches the flat sides; the corners lie further out.
  const oct = (k: number, y: number): Ring => circleRing((r * k) / Math.cos(turn), y, 8, turn)
  w.at().loft('trim', [oct(1, 0), oct(1, 0.6), oct(0.985, 0.72)], { color: c.trim, top: false })
  w.loft('wall', [oct(0.985, 0.72), oct(0.965, h - 0.4)], { color: c.wall, top: false })
  w.loft('trim', [oct(0.965, h - 0.4), oct(1, h - 0.15), oct(1, h), oct(0.9, h)], { color: c.trim, top: false })
  // Seats stepping down to the sand.
  const tiers = fine === 0 ? 3 : 5
  const seats: Ring[] = [oct(0.9, h)]
  for (let i = 0; i < tiers; i++) {
    const k0 = 0.9 - (0.38 * i) / tiers
    const k1 = 0.9 - (0.38 * (i + 1)) / tiers
    const y = h - ((h - 0.9) * (i + 1)) / tiers
    seats.push(oct(k0 - 0.004, y), oct(k1, y))
  }
  w.loft('trim', [...seats, oct(0.515, 0.12)], { color: shade(c.trim, 0.9), top: false })
  w.loft('road', [oct(0.516, 0.12)], { color: shade(c.road, 1.15) })
  // Blind arches and piers on every side, a banner on every other.
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4
    const side = r * 2 * Math.tan(turn)
    for (const k of [-0.5, -0.17, 0.17, 0.5]) {
      const x = k * side
      const z = r * 0.985
      w.at(Math.sin(a) * z + Math.cos(a) * x, 0, Math.cos(a) * z - Math.sin(a) * x, a).block('trim', 0.5, h - 0.3, 0.42, c.trim, { bevel: 0.06 })
    }
    if (i === 0) door(d, 0, r * 0.965, 0, 1.7, 2.6)
    for (const k of fine === 0 ? [0] : [-0.335, 0, 0.335]) {
      if (i === 0 && k === 0) continue
      const z = r * 0.975
      window(d, Math.sin(a) * z + Math.cos(a) * k * side, h * 0.42, Math.cos(a) * z - Math.sin(a) * k * side, a, 0.9, h * 0.26)
    }
    const m = (r * 0.95) / Math.cos(turn)
    const b = a + turn
    w.at(Math.sin(b) * m, h, Math.cos(b) * m, b).turned('wood', [[0.09, 0], [0.05, 2.4]], 6, c.timber)
    pennantAt(d, Math.sin(b) * m, h + 2.1, Math.cos(b) * m, b)
  }
}

function pennantAt({ w, t }: Draw, x: number, y: number, z: number, a: number): void {
  w.at(x, y, z, a).sheet('cloth', [[[0, -0.3, 0], [0.5, -0.2, 0.09], [1.1, -0.06, -0.05]], [[0, 0.25, 0], [0.5, 0.16, 0.09], [1.1, -0.02, -0.05]]], t.palette.cloth)
}

function pavilion(d: Draw, p: PlannedPlot): void {
  const { w, t, fine } = d
  const c = t.palette
  const W = p.width - 0.9
  const D = p.depth - 0.9
  w.at().block('trim', W, 0.3, D, c.trim, { bevel: 0.08 })
  for (const x of both) {
    for (const z of both) {
      w.at(x * (W / 2 - 0.22), 0.3, z * (D / 2 - 0.22)).turned('trim', [[0.2, 0], [0.2, 0.16], [0.13, 0.24], [0.11, p.height - 0.65], [0.2, p.height - 0.42], [0.2, p.height - 0.3]], fine === 0 ? 7 : 10, c.trim)
    }
  }
  w.at(0, 0.3, D / 2 - 0.55).block('wood', W - 1, 0.85, 0.4, c.timber)
  w.at(0, 1.15, D / 2 - 0.55).block('trim', W - 0.8, 0.08, 0.6, c.trim, { bevel: 0.02, bottom: true })
  roof(d, p.width, p.depth, p.height, 1.15)
}

const PLOTS: Readonly<Record<PlotKind, (d: Draw, p: PlannedPlot) => void>> = {
  court: (d, p) => floor(d, p, true),
  yard: (d, p) => floor(d, p, false),
  monument,
  hall: (d, p) => building(d, p, { doorWidth: 1.9, chimney: p.district === 'forge' }),
  stall,
  furnace,
  store: (d, p) => building(d, p, { doorWidth: 1.4, roofRise: 0.8 }),
  longhouse: (d, p) => building(d, p, { doorWidth: 1.5, chimney: true }),
  house: (d, p) => building(d, p, { floors: p.height > 4 ? 2 : 1, chimney: p.seed % 3 !== 0 }),
  gateTower,
  gateArch,
  rampart,
  arena,
  pavilion,
}

/** Writes one plot where it stands. */
export function drawPlot(w: CityWriter, t: ThemeConfig, density: DensityTier, p: PlannedPlot): void {
  const rnd = makeRng(p.seed)
  w.begin(p.x, p.y, p.z, p.yaw, 0.93 + rnd() * 0.12)
  PLOTS[p.kind]({ w, t, fine: FINENESS[density], rnd }, p)
}

const PROPS: Readonly<Record<PropKind, (d: Draw) => void>> = {
  lantern: ({ w, t, fine }) => {
    const c = t.palette
    const n = fine === 0 ? 6 : 8
    w.at().turned('trim', [[0.34, 0], [0.34, 0.14], [0.22, 0.24], [0.13, 0.36], [0.11, 1], [0.15, 1.1], [0.3, 1.2], [0.3, 1.28]], n, c.trim, false)
    w.at(0, 1.28).turned('glow', [[0.17, 0], [0.17, 0.32]], 6, c.glow, false)
    for (let i = 0; i < 4; i++) w.at(Math.sin(i * (Math.PI / 2)) * 0.19, 1.28, Math.cos(i * (Math.PI / 2)) * 0.19, i * (Math.PI / 2)).bar('trim', 0.08, 0.32, 0.08, c.trim, false)
    w.at(0, 1.6).loft('trim', [circleRing(0.36, 0, 6), circleRing(0.35, 0.07, 6), circleRing(0.2, 0.2, 6), circleRing(0.07, 0.3, 6)], { color: c.trim, bottom: true })
    w.at(0, 1.88).turned('trim', [[0.05, 0], [0.08, 0.08], [0, 0.22]], 6, c.trim)
  },
  brazier: (d) => {
    const { w, t, fine } = d
    const c = t.palette
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3
      w.at(Math.sin(a) * 0.36, 0, Math.cos(a) * 0.36, a, -0.28).bar('metal', 0.07, 0.86, 0.07, c.metal, false)
    }
    w.at(0, 0.34).turned('metal', [[0.25, 0], [0.28, 0.03], [0.25, 0.06]], 9, c.metal)
    w.at(0, 0.62).turned('metal', [[0.12, 0], [0.32, 0.12], [0.42, 0.34], [0.44, 0.36], [0.38, 0.35], [0.3, 0.25]], fine === 0 ? 8 : 12, c.metal)
    flame(d, 0, 0.86, 0, 0.3, 0.5)
  },
  crate: ({ w, t, fine }) => {
    const c = shade(t.palette.timber, 1.5)
    w.at(0, 0.04).bar('wood', 0.74, 0.7, 0.74, c)
    for (const x of both) {
      for (const z of both) w.at(x * 0.36, 0, z * 0.36).block('wood', 0.12, 0.78, 0.12, shade(c, 0.75), { bevel: 0.015 })
    }
    for (const y of [0.02, 0.66]) {
      for (const s of both) {
        w.at(0, y, s * 0.385).bar('wood', 0.62, 0.11, 0.05, shade(c, 0.8))
        w.at(s * 0.385, y, 0, Math.PI / 2).bar('wood', 0.62, 0.11, 0.05, shade(c, 0.8))
      }
    }
    for (let i = 0; i < 4 * Math.min(1, fine); i++) {
      const a = i * (Math.PI / 2)
      w.at(Math.sin(a) * 0.385, 0.12, Math.cos(a) * 0.385, a).bar('wood', 0.09, 0.56, 0.04, shade(c, 0.88), false)
    }
    w.at(0, 0.76).block('wood', 0.86, 0.07, 0.86, shade(c, 0.95), { bevel: 0.02, bottom: true })
  },
  barrel: ({ w, t, fine }) => {
    const c = shade(t.palette.timber, 1.35)
    const n = fine === 0 ? 8 : 12
    w.at().turned('wood', [[0.27, 0], [0.34, 0.24], [0.36, 0.46], [0.34, 0.68], [0.27, 0.92], [0.24, 0.92], [0.24, 0.87]], n, c)
    for (const [r, y] of [[0.3, 0.1], [0.355, 0.32], [0.355, 0.56], [0.3, 0.78]] as const) {
      w.at(0, y).turned('metal', [[r, 0], [r + 0.012, 0.01], [r + 0.012, 0.06], [r, 0.07]], n, t.palette.metal)
    }
  },
  planter: ({ w, t, fine, rnd }) => {
    const c = t.palette
    w.at().loft('trim', [rectRing(0.86, 0.7, 0, 0.12), rectRing(0.86, 0.7, 0.08, 0.12), rectRing(0.76, 0.6, 0.14, 0.12), rectRing(0.88, 0.72, 0.44, 0.12), rectRing(0.98, 0.82, 0.46, 0.12), rectRing(0.98, 0.82, 0.54, 0.12), rectRing(0.8, 0.64, 0.54, 0.1), rectRing(0.8, 0.64, 0.46, 0.1)], { color: c.trim, top: false })
    w.loft('road', [rectRing(0.8, 0.64, 0.46, 0.1)], { color: 0x4a3a2a })
    // Arching blades, each a creased leaf.
    const n = fine === 0 ? 10 : 22
    for (let i = 0; i < n; i++) {
      const a = i * 2.4
      const r = 0.06 + 0.22 * Math.sqrt(i / n)
      const len = 0.75 - r * 0.7 + rnd() * 0.15
      const lean = 0.12 + r * 1.5
      const leaf = [0, 0.4, 0.75, 1].map((s): V3[] => {
        const half = 0.055 * Math.sin(Math.min(1, s + 0.25) * Math.PI * 0.8) * (s === 1 ? 0.05 : 1)
        const z = lean * s * s * len
        const y = len * s * (1 - lean * 0.35 * s)
        return [[-half, y, z], [0, y - 0.015, z + 0.012], [half, y, z]]
      })
      w.at(Math.sin(a) * r, 0.46, Math.cos(a) * r * 0.8, a).sheet('cloth', leaf, shade(c.leaf, 0.75 + rnd() * 0.55))
    }
  },
  banner: (d) => {
    const { w, t } = d
    const c = t.palette
    w.at().block('trim', 0.5, 0.26, 0.5, c.trim, { bevel: 0.07 })
    w.at(0, 0.26).turned('wood', [[0.06, 0], [0.05, 3.6]], 7, c.timber)
    w.at(0, 3.86).turned('metal', [[0.03, 0], [0.09, 0.1], [0, 0.34]], 6, shade(c.metal, 1.4))
    banner(d, 0, 3.62, 0.04, 0.8, 2.3)
  },
  bench: ({ w, t }) => {
    const c = t.palette
    for (const s of both) w.at(s * 0.55, 0).loft('trim', [rectRing(0.24, 0.46, 0, 0.04), rectRing(0.18, 0.34, 0.12, 0.04), rectRing(0.18, 0.34, 0.28, 0.04), rectRing(0.26, 0.46, 0.4, 0.04)], { color: c.trim, top: false })
    w.at(0, 0.4).block('trim', 1.6, 0.13, 0.52, shade(c.trim, 1.05), { bevel: 0.035, bottom: true })
  },
  weaponRack: ({ w, t, fine }) => {
    const c = t.palette
    for (const s of both) {
      w.at(s * 0.8, 0, 0).block('wood', 0.12, 1.4, 0.12, c.timber, { bevel: 0.02 })
      w.at(s * 0.8, 0, 0).block('wood', 0.14, 0.1, 0.62, c.timber, { bevel: 0.02 })
    }
    for (const y of [0.4, 1.12]) w.at(0, y, 0.02).bar('wood', 1.56, 0.1, 0.08, shade(c.timber, 1.2))
    for (let i = 0; i < 4; i++) {
      const x = -0.58 + i * 0.3
      w.at(x, 0.02, 0.2, 0, -0.11).turned('wood', [[0.025, 0], [0.025, 1.5]], 5, shade(c.timber, 1.6))
      w.at(x, 1.5, 0.037, 0, -0.11).loft('metal', [rectRing(0.05, 0.04, 0), rectRing(0.13, 0.03, 0.09), rectRing(0.01, 0.01, 0.38)], { color: shade(c.metal, 1.7), top: false })
    }
    // A round shield hung at the end, its boss out.
    w.at(0.56, 0.78, 0.09, 0, Math.PI / 2).turned('metal', [[0.27, 0], [0.28, 0.03], [0.24, 0.05]], fine === 0 ? 10 : 16, c.metal)
    w.at(0.56, 0.78, 0.13, 0, Math.PI / 2).turned('cloth', [[0.24, 0], [0.1, 0.045]], fine === 0 ? 10 : 16, c.cloth)
    w.at(0.56, 0.78, 0.17, 0, Math.PI / 2).turned('metal', [[0.09, 0], [0.06, 0.05], [0, 0.07]], 8, shade(c.metal, 1.5))
  },
}

/** Writes one prop at the writer's origin: the composer sets copies of it about. */
export function drawProp(w: CityWriter, t: ThemeConfig, density: DensityTier, kind: PropKind, seed: number): void {
  w.begin(0, 0, 0, 0)
  PROPS[kind]({ w, t, fine: FINENESS[density], rnd: makeRng(seed) })
}

/** Streets: a cambered surface, each a little higher than the last so crossings do not fight, between kerbs. */
export function drawRoads(w: CityWriter, t: ThemeConfig, density: DensityTier, y: number, roads: readonly PlannedRoad[], flats: readonly PlannedPlot[]): void {
  const c = t.palette
  roads.forEach((r, n) => {
    w.begin(0, 0, 0, 0)
    const h = y + 0.03 + n * 0.008
    const across = density === 'low' ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]
    w.at().sheet(
      'road',
      r.line.map((_, i) =>
        across.map((k): V3 => [r.left[i].x + (r.right[i].x - r.left[i].x) * k, h + 0.05 * (1 - (k * 2 - 1) ** 2), r.left[i].z + (r.right[i].z - r.left[i].z) * k]),
      ),
      c.road,
    )
    // Kerbs stop where another street or a paved court takes over.
    for (const side of [r.left, r.right]) {
      for (let i = 0; i + 1 < side.length; i++) {
        const a = side[i]
        const b = side[i + 1]
        const mx = (a.x + b.x) / 2
        const mz = (a.z + b.z) / 2
        if (roads.some((o) => o !== r && distanceToRoad(o, mx, mz) < 0.3)) continue
        if (flats.some((f) => distanceToPolygon(f.footprint, mx, mz) < 0.1)) continue
        const len = Math.hypot(b.x - a.x, b.z - a.z)
        w.begin(mx, y, mz, Math.atan2(b.x - a.x, b.z - a.z) - Math.PI / 2, 0.92 + ((i * 7) % 5) * 0.035)
        w.at().loft('trim', [rectRing(len - 0.03, 0.26, 0), ...(density === 'high' ? [rectRing(len - 0.03, 0.26, 0.1), rectRing(len - 0.09, 0.18, 0.13)] : [rectRing(len - 0.05, 0.2, 0.12)])], { color: c.trim })
      }
    }
  })
}
