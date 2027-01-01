// Paints a banner's pictures as plain bytes (pure: no canvas, so it runs in tests and workers too).
import { makeRng } from '../../core/index.ts'
import { CLOTHS, hemAt, isFlag, type ClothId } from './cloths.ts'
import { DYES, type CrestDesign } from './crestGenerator.ts'
import { CHARGES, SYMBOLS, moved, ngon, stroke, type Pt } from './symbols.ts'

export interface BannerPicture {
  readonly width: number
  readonly height: number
  /** RGBA, sRGB, first row at the top; see-through past the cut. */
  readonly color: Uint8ClampedArray<ArrayBuffer>
  /** How far the needlework stands up, 0..1. */
  readonly relief: Float32Array
}

type Rings = readonly (readonly Pt[])[]

const SUB = 4

/** Lays a shape (outline and holes, in pixels) into `mask`, with smooth edges. Shapes in one mask join. */
export function fillShape(mask: Float32Array, w: number, h: number, rings: Rings): void {
  let low = Infinity
  let high = -Infinity
  for (const r of rings) for (const [, y] of r) { low = Math.min(low, y); high = Math.max(high, y) }
  const row = new Float32Array(w)
  const cuts: number[] = []
  for (let y = Math.max(0, Math.floor(low)); y < Math.min(h, Math.ceil(high)); y++) {
    row.fill(0)
    for (let k = 0; k < SUB; k++) {
      const at = y + (k + 0.5) / SUB
      cuts.length = 0
      for (const r of rings) {
        for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
          const [ax, ay] = r[j]
          const [bx, by] = r[i]
          if (ay > at !== by > at) cuts.push(ax + ((bx - ax) * (at - ay)) / (by - ay))
        }
      }
      cuts.sort((a, b) => a - b)
      for (let i = 0; i + 1 < cuts.length; i += 2) {
        const from = Math.max(0, cuts[i])
        const to = Math.min(w, cuts[i + 1])
        for (let x = Math.floor(from); x < to; x++) row[x] += (Math.min(to, x + 1) - Math.max(from, x)) / SUB
      }
    }
    for (let x = 0; x < w; x++) if (row[x] > mask[y * w + x]) mask[y * w + x] = Math.min(1, row[x])
  }
}

/** The second colour's shapes on a cloth `W` by `H` metres, y down from the top; `cx`, `cy` the crest's middle. */
function patternShapes(d: CrestDesign, W: number, H: number, cx: number, cy: number): Rings[] {
  const box = (x0: number, y0: number, x1: number, y1: number): Rings => [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]]
  const out: Rings[] = []
  switch (d.pattern) {
    case 'plain': break
    case 'pale': out.push(box(W * 0.3, 0, W * 0.7, H)); break
    case 'halves': out.push(box(W / 2, 0, W, H)); break
    case 'bands': for (let y = 0.35; y < H; y += 0.7) out.push(box(0, y, W, y + 0.35)); break
    case 'chevrons':
      for (let y = -W * 0.4; y < H; y += 0.8) out.push([[[0, y], [W / 2, y + W * 0.4], [W, y], [W, y + 0.36], [W / 2, y + W * 0.4 + 0.36], [0, y + 0.36]]])
      break
    case 'bend':
      for (let y = -W; y < H; y += 1.5) out.push([[[0, y], [W, y + W], [W, y + W + 0.62], [0, y + 0.62]]])
      break
    case 'rays': {
      const far = W + H
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2 + 0.11
        const b = a + Math.PI / 14
        out.push([[[cx, cy], [cx + Math.cos(a) * far, cy + Math.sin(a) * far], [cx + Math.cos(b) * far, cy + Math.sin(b) * far]]])
      }
      break
    }
    case 'waves':
      for (let y = 0.45; y < H + 0.2; y += 0.72) {
        out.push([stroke((t) => [t * (W + 0.2) - 0.1, y + Math.sin(t * Math.PI * 4) * 0.13], () => 0.14, 48)])
      }
      break
    case 'courses':
      // masonry: dark joints between long blocks
      for (let k = 0, y = 0; y < H; y += 0.42, k++) {
        out.push(box(0, y, W, y + 0.05))
        for (let x = k % 2 ? 0.4 : 0; x < W; x += 0.8) out.push(box(x, y, x + 0.05, y + 0.42))
      }
      break
  }
  return out
}

interface CrestShapes { panel: Rings[]; line: Rings[]; charge: Rings[]; accent: Rings[]; strewn: Rings[] }

/** Everything the crest is made of, in metres on the cloth, y down. */
function crestShapes(d: CrestDesign, cloth: ClothId, W: number, H: number, cx: number, cy: number): CrestShapes {
  const { crest: R, tail } = CLOTHS[cloth]
  const out: CrestShapes = { panel: [], line: [], charge: [], accent: [], strewn: [] }
  const put = (rings: Rings, x: number, y: number, scale: number, turn = 0): Rings => rings.map((r) => moved(r, 0, 0, scale, turn).map(([a, b]): Pt => [x + a, y - b]))
  const small = CHARGES[d.charge]
  const sign: Rings = [small.outline, ...('holes' in small ? small.holes : [])]

  // what the panel leaves for the symbol
  const room = { none: 1, ring: 0.8, disc: 0.8, hexagon: 0.8, lozenge: 0.68 }[d.panel]
  const edge: ((r: number) => Pt[]) | null = {
    none: null,
    ring: (r: number) => ngon(48, r),
    disc: (r: number) => ngon(48, r),
    hexagon: (r: number) => ngon(6, r, Math.PI / 6),
    lozenge: (r: number) => ngon(4, r),
  }[d.panel]
  const reach = R * (d.panel === 'lozenge' ? 1.16 : 1.06)
  if (edge) {
    if (d.panel !== 'ring') out.panel.push(put([edge(reach)], cx, cy, 1))
    out.line.push(put([edge(reach), edge(reach - R * 0.09)], cx, cy, 1))
  }

  const r = R * room
  let size = r
  let y = cy
  if (d.arrangement === 'crowned') {
    size = r * 0.8
    y = cy + r * 0.2
    for (const [i, a] of [-0.52, 0, 0.52].entries()) out.accent.push(put(sign, cx + Math.sin(a) * r * 0.92, cy + r * 0.12 - Math.cos(a) * r * 0.92, r * (i === 1 ? 0.15 : 0.12)))
  } else if (d.arrangement === 'flanked') {
    size = r * 0.74
    for (const s of [-1, 1]) out.accent.push(put(sign, cx + s * r * 0.86, cy, r * 0.14))
  } else if (d.arrangement === 'ringed') {
    size = r * 0.64
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2
      out.accent.push(put(sign, cx + Math.sin(a) * r * 0.86, cy - Math.cos(a) * r * 0.86, r * 0.1, -a))
    }
  } else if (d.arrangement === 'strewn') {
    for (let k = 0, sy = 0.34; sy < H - 0.2; sy += 0.4, k++) {
      for (let sx = k % 2 ? 0.52 : 0.28; sx < W - 0.2; sx += 0.48) if (Math.hypot(sx - cx, sy - cy) > reach + 0.16) out.strewn.push(put(sign, sx, sy, 0.085))
    }
  }
  for (const p of SYMBOLS[d.symbol].pieces) out[p.tone].push(put([p.outline, ...(p.holes ?? [])], cx, y, size))
  if (d.arrangement !== 'strewn') for (let i = 0; i < tail; i++) out.accent.push(put(sign, cx, cy + reach + 0.55 + i * 0.72, 0.19 - i * 0.025))
  return out
}

/** Smooth noise, `cell` pixels from one hill to the next. */
function mottle(w: number, h: number, cell: number, seed: number): (x: number, y: number) => number {
  const nx = Math.ceil(w / cell) + 2
  const rng = makeRng(seed)
  const grid = Float32Array.from({ length: nx * (Math.ceil(h / cell) + 2) }, () => rng())
  return (x, y) => {
    const i = Math.floor(x / cell)
    const j = Math.floor(y / cell)
    const u = x / cell - i
    const v = y / cell - j
    const at = j * nx + i
    return (grid[at] * (1 - u) + grid[at + 1] * u) * (1 - v) + (grid[at + nx] * (1 - u) + grid[at + nx + 1] * u) * v
  }
}

/** Paints one cloth of a design at `perMetre` pixels to the metre. The same design always gives the same bytes. */
export function paintBanner(d: CrestDesign, cloth: ClothId, perMetre = 96): BannerPicture {
  const { width: W, height: H, crestY } = CLOTHS[cloth]
  const flag = isFlag(cloth)
  const w = Math.max(8, Math.round(W * perMetre))
  const h = Math.max(8, Math.round(H * perMetre))
  // nearer the pole, where a flag flaps least
  const cx = flag ? W * 0.42 : W / 2
  const crest = crestShapes(d, cloth, W, H, cx, crestY)
  const mask = (shapes: readonly Rings[]): Float32Array | null => {
    if (!shapes.length) return null
    const m = new Float32Array(w * h)
    for (const s of shapes) fillShape(m, w, h, s.map((r) => r.map(([x, y]): Pt => [(x / W) * w, (y / H) * h])))
    return m
  }
  const hexOf = (n: number): [number, number, number] => [(DYES[n].hex >> 16) & 255, (DYES[n].hex >> 8) & 255, DYES[n].hex & 255]
  const c = d.colors
  const layers = ([
    [mask(patternShapes(d, W, H, cx, crestY)), hexOf(c.second), 0],
    [mask(crest.strewn), hexOf(c.accent), 0.5],
    [mask(crest.panel), hexOf(c.second), 0.3],
    [mask(crest.line), hexOf(c.trim), 0.7],
    [mask(crest.charge), hexOf(c.charge), 1],
    [mask(crest.accent), hexOf(c.accent), 1],
  ] as const).filter((l) => l[0] !== null) as [Float32Array, [number, number, number], number][]
  const field = hexOf(c.field)
  const trim = hexOf(c.trim)
  const patchy = mottle(w, h, perMetre * 0.45, 63)
  const thread = mottle(w, h, Math.max(1.5, perMetre * 0.03), 64)

  const color = new Uint8ClampedArray(w * h * 4)
  const relief = new Float32Array(w * h)
  const px = 1 / perMetre
  const far = flag ? W : H
  const across = flag ? H : W
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      const mx = ((x + 0.5) / w) * W
      const my = ((y + 0.5) / h) * H
      let [r, g, b] = field
      let up = 0
      for (const [m, to, lift] of layers) {
        const k = m[i]
        if (k <= 0) continue
        r += (to[0] - r) * k
        g += (to[1] - g) * k
        b += (to[2] - b) * k
        up += (lift - up) * k
      }
      // how far in from the nearest edge, the cut one measured square to its slope
      const s = flag ? my / H : mx / W
      const e = 0.004
      const slope = ((hemAt(d.cut, cloth, Math.min(1, s + e)) - hemAt(d.cut, cloth, Math.max(0, s - e))) * far) / (2 * e * across)
      const end = (hemAt(d.cut, cloth, s) * far - (flag ? mx : my)) / Math.sqrt(1 + slope * slope)
      const edge = Math.min(end, flag ? my : mx, flag ? H - my : W - mx, flag ? Infinity : my)
      const bandOf = (from: number, to: number): number => Math.min(1, Math.max(0, (edge - from) / px + 0.5)) * Math.min(1, Math.max(0, (to - edge) / px + 0.5))
      let k = 0
      if (d.border === 'band') k = bandOf(-1, 0.12)
      else if (d.border === 'double') k = Math.max(bandOf(-1, 0.05), bandOf(0.1, 0.15))
      else if (d.border === 'stitched') k = bandOf(0.07, 0.115) * (Math.sin(((flag ? mx + my : my + mx) / 0.16) * Math.PI * 2) > -0.2 ? 1 : 0)
      if (k > 0) {
        r += (trim[0] - r) * k
        g += (trim[1] - g) * k
        b += (trim[2] - b) * k
        up += (0.55 - up) * k
      }
      // old dye, thread, the turned hem, and a flag's canvas along its pole
      let shade = 0.9 + 0.13 * patchy(x, y) + 0.09 * (thread(x, y) - 0.5)
      if (edge < 0.03) shade *= 0.84
      if (flag && mx < 0.09) shade *= 0.72
      color[i * 4] = r * shade
      color[i * 4 + 1] = g * shade
      color[i * 4 + 2] = b * shade
      color[i * 4 + 3] = 255 * Math.min(1, Math.max(0, end / px + 0.5))
      relief[i] = up * (0.86 + 0.28 * (thread(x, y) - 0.5))
    }
  }
  return { width: w, height: h, color, relief }
}
