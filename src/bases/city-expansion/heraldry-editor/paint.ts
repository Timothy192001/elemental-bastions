// Paints a design into the three pictures a material needs (pure, no canvas, so it runs in node and in a worker too):
// colour with the cut in its alpha, a normal map (weave, raised embroidery, planks) and roughness / metalness.
// Rows go bottom to top, as a texture's v does.
import { makeRng } from '../../core/index.ts'
import { isMetal, type BorderId, type HeraldryDesign } from './heraldry.ts'
import { KIND, MOTIFS, divisionPolys, framePolys, outlineOf, type HeraldryKind, type Polys, type Pt } from './shapes.ts'

export interface HeraldryPixels {
  width: number
  height: number
  /** RGBA, sRGB. */
  color: Uint8Array<ArrayBuffer>
  /** RGBA, tangent space. */
  normal: Uint8Array<ArrayBuffer>
  /** RGBA: roughness in green, metalness in blue, as three.js reads them. */
  orm: Uint8Array<ArrayBuffer>
}

/** Width of the trim round the edge, in units. */
export const TRIM = 0.075

export function pictureSize(kind: HeraldryKind, width: number): { width: number; height: number } {
  return { width, height: Math.round((width * KIND[kind].h) / KIND[kind].w) }
}

/** Fills polygons even-odd into `out` (0..1 a pixel, edges smoothed). `sx`, `sy` are pixels a unit. */
export function fillPolys(polys: Polys, sx: number, sy: number, width: number, height: number, out: Float32Array): void {
  const SUB = 4
  const rows: number[][] = Array.from({ length: height * SUB }, () => [])
  for (const p of polys) {
    for (let i = 0; i < p.length; i++) {
      const a = p[i]
      const b = p[(i + 1) % p.length]
      let [x0, y0, x1, y1] = [a[0] * sx, a[1] * sy * SUB - 0.5, b[0] * sx, b[1] * sy * SUB - 0.5]
      if (y0 > y1) [x0, y0, x1, y1] = [x1, y1, x0, y0]
      const slope = (x1 - x0) / (y1 - y0)
      const last = Math.min(rows.length, Math.ceil(y1))
      for (let y = Math.max(0, Math.ceil(y0)); y < last; y++) rows[y].push(x0 + (y - y0) * slope)
    }
  }
  out.fill(0)
  rows.forEach((xs, r) => {
    if (xs.length < 2) return
    xs.sort((a, b) => a - b)
    const row = Math.floor(r / SUB) * width
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const from = Math.max(0, xs[i])
      const to = Math.min(width, xs[i + 1])
      if (to <= from) continue
      const first = Math.floor(from)
      const end = Math.min(width - 1, Math.floor(to))
      for (let x = first; x <= end; x++) out[row + x] += (Math.min(to, x + 1) - Math.max(from, x)) / SUB
    }
  })
  for (let i = 0; i < out.length; i++) if (out[i] > 1) out[i] = 1
}

/** For every pixel within `reach` units of the outline: how far it is from it, and how far along it (units). */
function edgeField(line: Pt[], reach: number, s: number, width: number, height: number, dist: Float32Array, along: Float32Array): number {
  dist.fill(9)
  let total = 0
  for (let i = 0; i < line.length; i++) {
    const [ax, ay] = line[i]
    const [bx, by] = line[(i + 1) % line.length]
    const len = Math.hypot(bx - ax, by - ay)
    if (len < 1e-6) continue
    const ux = (bx - ax) / len
    const uy = (by - ay) / len
    const x0 = Math.max(0, Math.floor((Math.min(ax, bx) - reach) * s))
    const x1 = Math.min(width - 1, Math.ceil((Math.max(ax, bx) + reach) * s))
    const y0 = Math.max(0, Math.floor((Math.min(ay, by) - reach) * s))
    const y1 = Math.min(height - 1, Math.ceil((Math.max(ay, by) + reach) * s))
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const px = (x + 0.5) / s - ax
        const py = (y + 0.5) / s - ay
        const t = Math.min(len, Math.max(0, px * ux + py * uy))
        const d = Math.hypot(px - t * ux, py - t * uy)
        const k = y * width + x
        if (d < dist[k]) {
          dist[k] = d
          along[k] = total + t
        }
      }
    }
    total += len
  }
  return total
}

/** Is there trim at `d` in from the edge and `s` along it (both 0..1: across the trim, through one repeat)? Below 0 is yes. */
function borderAt(id: BorderId, d: number, s: number): number {
  switch (id) {
    case 'plain': return d - 0.62
    case 'double': return Math.min(d - 0.36, Math.max(0.56 - d, d - 0.78))
    case 'rope': return d - 0.62
    case 'blocks': return Math.min(d - 0.34, Math.max(d - 0.82, Math.abs(s - 0.5) - 0.26))
    case 'teeth': return Math.min(d - 0.26, d - 0.26 - 0.7 * (1 - Math.abs(2 * s - 1) * 1.12))
    case 'wave': return d - 0.52 - 0.26 * Math.sin(s * Math.PI * 2)
  }
}
/** Length of one repeat, in units. */
const REPEAT: Readonly<Record<BorderId, number>> = { plain: 0.1, double: 0.1, rope: 0.05, blocks: 0.1, teeth: 0.1, wave: 0.12 }

const NOISE = 64
/** Smooth noise 0..1 over a grid of random numbers that repeats. */
function noiseAt(grid: Float32Array, x: number, y: number): number {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const fx = x - xi
  const fy = y - yi
  const u = fx * fx * (3 - 2 * fx)
  const v = fy * fy * (3 - 2 * fy)
  const a = (yi & 63) * NOISE
  const b = ((yi + 1) & 63) * NOISE
  const p = xi & 63
  const q = (xi + 1) & 63
  return (grid[a + p] * (1 - u) + grid[a + q] * u) * (1 - v) + (grid[b + p] * (1 - u) + grid[b + q] * u) * v
}

/** A blur of `r` pixels each way, run twice so it falls off smoothly. */
function blur(src: Float32Array, tmp: Float32Array, out: Float32Array, width: number, height: number, r: number): void {
  const n = 2 * r + 1
  const pass = (from: Float32Array, to: Float32Array, count: number, stride: number, lines: number, step: number): void => {
    for (let l = 0; l < lines; l++) {
      const o = l * step
      let sum = 0
      for (let i = -r; i <= r; i++) sum += from[o + Math.min(count - 1, Math.max(0, i)) * stride]
      for (let i = 0; i < count; i++) {
        to[o + i * stride] = sum / n
        sum += from[o + Math.min(count - 1, i + r + 1) * stride] - from[o + Math.max(0, i - r) * stride]
      }
    }
  }
  pass(src, tmp, width, 1, height, width)
  pass(tmp, out, height, width, width, 1)
  pass(out, tmp, width, 1, height, width)
  pass(tmp, out, height, width, width, 1)
}

/** Threads: a plain weave for cloth, slanted satin stitches for embroidery. Heights 0..1, 4 pixels a thread pair. */
const WEAVE = Float32Array.from({ length: 16 }, (_, i) => {
  const x = i % 4
  const y = i >> 2
  const over = ((x >> 1) + (y >> 1)) % 2 === 0
  return over ? (y % 2 ? 0.85 : 1) : x % 2 ? 0.2 : 0.35
})
const SATIN = [1, 0.8, 0.25, 0.7]

const channels = (c: number): [number, number, number] => [(c >> 16) & 255, (c >> 8) & 255, c & 255]
const WOOD = [104, 74, 47] as const
const DIRT = [74, 61, 45] as const
const step = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** The emblem over a ground colour, then the trim over both. */
const over = (ground: number, emblem: number, m: number, trim: number, t: number): number => {
  const k = ground + (emblem - ground) * m
  return k + (trim - k) * t
}

/** Paints one kind at one size, again and again into the same pictures. */
export class HeraldryPainter {
  readonly kind: HeraldryKind
  readonly pixels: HeraldryPixels
  /** Which seed the noise layers hold: edits keep the seed, so the noise is worked out once. */
  private noiseSeed = -1
  private readonly noise: Record<'broad' | 'fine' | 'extra', Float32Array>
  private readonly f: Record<'shape' | 'second' | 'main' | 'accent' | 'dist' | 'along' | 'raised' | 'soft' | 'tmp' | 'high', Float32Array>

  constructor(kind: HeraldryKind, width: number) {
    this.kind = kind
    const size = pictureSize(kind, width)
    const n = size.width * size.height
    this.pixels = { ...size, color: new Uint8Array(n * 4), normal: new Uint8Array(n * 4), orm: new Uint8Array(n * 4) }
    const layer = (): Float32Array => new Float32Array(n)
    this.noise = { broad: layer(), fine: layer(), extra: layer() }
    this.f = {
      shape: layer(), second: layer(), main: layer(), accent: layer(), dist: layer(), along: layer(), raised: layer(), soft: layer(), tmp: layer(), high: layer(),
    }
  }

  private makeNoise(seed: number, s: number): void {
    if (this.noiseSeed === seed) return
    this.noiseSeed = seed
    const { width: W, height: H } = this.pixels
    const cloth = this.kind !== 'shield'
    const rng = makeRng(seed ^ 0x5eed)
    const grid = Float32Array.from({ length: NOISE * NOISE }, rng)
    for (let y = 0, i = 0; y < H; y++) {
      const uy = y / s
      for (let x = 0; x < W; x++, i++) {
        const ux = x / s
        this.noise.broad[i] = noiseAt(grid, ux * 5, uy * 5) * 0.65 + noiseAt(grid, ux * 13 + 9, uy * 13) * 0.35
        this.noise.fine[i] = noiseAt(grid, ux * (cloth ? 46 : 9), uy * 46)
        // the grain of a shield's boards, with the scratches across them as whole numbers on top
        if (!cloth) {
          const cut = noiseAt(grid, (ux + uy * 0.6) * 60, (uy - ux * 0.6) * 5 + 17)
          this.noise.extra[i] = Math.min(0.999, noiseAt(grid, ux * 70 + 3, uy * 3.2)) + Math.floor(cut * 200)
        }
      }
    }
  }

  paint(design: HeraldryDesign): HeraldryPixels {
    const { kind, pixels, f } = this
    const { width: W, height: H, color, normal, orm } = pixels
    const box = KIND[kind]
    const s = W / box.w
    const cloth = kind !== 'shield'
    const { wear } = design

    const outline = outlineOf(kind, design.cut, design.faction)
    fillPolys([outline], s, s, W, H, f.shape)
    fillPolys(divisionPolys(design.division, box.w, box.h, box.cx, box.cy), s, s, W, H, f.second)
    const frame = framePolys(design.frame)
    const place = (polys: Polys, k: number): Polys => polys.map((p) => p.map(([x, y]): Pt => [box.cx + x * k, box.cy - y * k]))
    const r = box.r * design.scale
    const motif = MOTIFS[design.motif]
    fillPolys(place(motif.main, r * frame.inner), s, s, W, H, f.main)
    // the frame and the details share the trim's colour, but not one even-odd fill: they may overlap
    fillPolys(place(motif.accent, r * frame.inner), s, s, W, H, f.accent)
    if (frame.polys.length) {
      fillPolys(place(frame.polys, r * 0.86), s, s, W, H, f.tmp)
      for (let i = 0; i < f.tmp.length; i++) f.accent[i] = Math.max(f.accent[i], f.tmp[i])
    }

    const around = edgeField(outline, TRIM * 1.6, s, W, H, f.dist, f.along)
    const repeat = around / Math.round(around / REPEAT[design.border])
    const crisp = 1 / (TRIM * s) // one pixel, in shares of the trim

    this.makeNoise(design.seed, s)

    // what stands up from the field: emblem, details and trim
    for (let i = 0; i < f.raised.length; i++) {
      let t = 0
      if (f.dist[i] < TRIM * 1.1) {
        const d = f.dist[i] / TRIM
        t = Math.min(1, Math.max(0, 0.5 - borderAt(design.border, d, (f.along[i] / repeat) % 1) / crisp)) * f.shape[i]
      }
      f.tmp[i] = t
      f.raised[i] = Math.max(f.main[i], f.accent[i], t)
    }
    const trimCover = f.tmp.slice()
    blur(f.raised, f.high, f.soft, W, H, Math.max(1, Math.round(s / 190)))

    const [field, second, emblem, trim] = [design.field, design.second, design.emblem, design.trim].map(channels)
    const metalEmblem = isMetal(design.emblem) ? 1 : 0
    const metalTrim = isMetal(design.trim) ? 1 : 0
    const relief = s / 85

    for (let y = 0; y < H; y++) {
      const v = y / H
      for (let x = 0; x < W; x++) {
        const i = y * W + x
        const ux = x / s
        const broad = this.noise.broad[i]
        const fine = this.noise.fine[i]
        const m = f.main[i]
        const a = f.accent[i]
        const t = trimCover[i]
        const top = f.raised[i]
        const metal = Math.max(t, a) * metalTrim + m * (1 - Math.max(t, a)) * metalEmblem

        let red = field[0] + (second[0] - field[0]) * f.second[i]
        let green = field[1] + (second[1] - field[1]) * f.second[i]
        let blue = field[2] + (second[2] - field[2]) * f.second[i]
        // dye takes unevenly, and gives way to sun and rain
        const uneven = 0.9 + broad * 0.16 + (fine - 0.5) * 0.07
        const bleach = wear * 0.3 * (0.35 + 0.65 * broad)
        const grey = (red + green + blue) / 3
        red = (red + (grey * 0.55 + 92 - red) * bleach) * uneven
        green = (green + (grey * 0.55 + 90 - green) * bleach) * uneven
        blue = (blue + (grey * 0.55 + 82 - blue) * bleach) * uneven
        // the field darkens where the stitching pulls it in, or paint pools against a raised edge
        const tuck = 1 - 0.55 * f.soft[i] * (1 - top)
        red *= tuck
        green *= tuck
        blue *= tuck

        let high: number
        let rough: number
        if (cloth) {
          const weave = WEAVE[(y & 3) * 4 + (x & 3)]
          // emblem, details and trim are stitched in different directions, so they catch the light apart
          const rope = design.border === 'rope' && t > 0.5
          const twist = rope ? Math.abs(((f.along[i] + f.dist[i] * 0.8) / repeat) % 1 - 0.5) * 2 : 0
          const thread = a > m ? SATIN[(x + 4096 - y) & 3] : t > m ? SATIN[(x + y) & 3] : SATIN[(x + (y >> 1)) & 3]
          const lay = weave + (thread - weave) * top
          high = f.soft[i] * relief + lay * (0.34 - 0.08 * top) - twist * relief * 0.4
          const shade = 0.83 + 0.17 * lay
          red *= shade
          green *= shade
          blue *= shade
          const sheen = (0.84 + 0.2 * thread) * (1 - twist * 0.34) * (0.95 + broad * 0.1)
          red = over(red, emblem[0] * sheen, m, trim[0] * sheen, Math.max(a, t))
          green = over(green, emblem[1] * sheen, m, trim[1] * sheen, Math.max(a, t))
          blue = over(blue, emblem[2] * sheen, m, trim[2] * sheen, Math.max(a, t))
          // a running stitch just inside the trim
          const inside = f.dist[i] / TRIM - 1.16
          if (Math.abs(inside) < 0.06 && ((f.along[i] / 0.028) % 1) < 0.6 && top < 0.1) {
            red += (trim[0] - red) * 0.55
            green += (trim[1] - green) * 0.55
            blue += (trim[2] - blue) * 0.55
            high += relief * 0.3
          }
          rough = 0.93 - 0.24 * top - 0.12 * metal
          // rain and dust gather toward the hem
          const low = kind === 'banner' ? v : ux / box.w
          const dirt = wear * 0.62 * step(0.35, 1.05, low + (broad - 0.5) * 0.6) + wear * 0.16 * step(0.62, 0.9, fine * broad * 1.5)
          red += (DIRT[0] - red) * dirt
          green += (DIRT[1] - green) * dirt
          blue += (DIRT[2] - blue) * dirt
          rough += dirt * 0.1
        } else {
          const board = (ux * 5) % 1
          const seam = 1 - step(0, 0.022, Math.min(board, 1 - board))
          const grain = this.noise.extra[i] % 1
          const cut = Math.floor(this.noise.extra[i]) / 200
          const tone = 0.93 + broad * 0.12
          red = over(red, emblem[0] * tone, m, trim[0] * tone, Math.max(a, t))
          green = over(green, emblem[1] * tone, m, trim[1] * tone, Math.max(a, t))
          blue = over(blue, emblem[2] * tone, m, trim[2] * tone, Math.max(a, t))
          // blows chip the paint back to the wood, near the rim and across the middle first
          const rim = 1 - step(0, 0.16, f.dist[i])
          const chip = Math.min(1, step(1.02 - wear * 0.42, 1.08 - wear * 0.42, broad * 0.55 + fine * 0.5 + rim * 0.12) + step(0.9 - wear * 0.05, 0.96, cut) * wear)
          const bare = chip * (1 - metal * 0.75)
          const wood = 0.7 + grain * 0.5
          red += (WOOD[0] * wood - red) * bare
          green += (WOOD[1] * wood - green) * bare
          blue += (WOOD[2] * wood - blue) * bare
          const line = seam * (1 - 0.8 * top)
          red *= 1 - 0.45 * line
          green *= 1 - 0.45 * line
          blue *= 1 - 0.45 * line
          high = f.soft[i] * relief * 0.8 - line * relief * 0.6 - bare * 0.7 + grain * 0.22 + fine * 0.16
          rough = 0.52 + broad * 0.12 + bare * 0.3 - metal * 0.16
        }
        f.high[i] = high

        const o = (H - 1 - y) * W * 4 + x * 4
        color[o] = Math.min(255, Math.max(0, red))
        color[o + 1] = Math.min(255, Math.max(0, green))
        color[o + 2] = Math.min(255, Math.max(0, blue))
        color[o + 3] = cloth ? f.shape[i] * 255 : 255
        orm[o] = 255
        orm[o + 1] = Math.min(1, Math.max(0.05, rough)) * 255
        orm[o + 2] = metal * (cloth ? 0.55 : 0.88) * 255
        orm[o + 3] = 255
      }
    }

    // the slope of the heights, as a normal
    for (let y = 0; y < H; y++) {
      const up = Math.max(0, y - 1) * W
      const down = Math.min(H - 1, y + 1) * W
      for (let x = 0; x < W; x++) {
        const dx = (f.high[y * W + Math.min(W - 1, x + 1)] - f.high[y * W + Math.max(0, x - 1)]) * 0.5
        const dy = (f.high[down + x] - f.high[up + x]) * 0.5
        const len = Math.sqrt(dx * dx + dy * dy + 1)
        const o = (H - 1 - y) * W * 4 + x * 4
        normal[o] = (-dx / len) * 127.5 + 127.5
        normal[o + 1] = (dy / len) * 127.5 + 127.5
        normal[o + 2] = (1 / len) * 127.5 + 127.5
        normal[o + 3] = 255
      }
    }
    return pixels
  }
}
