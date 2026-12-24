// The ground's pictures, painted as plain bytes (RGBA): colour, normal, roughness and, for lit seams, light.
// Pure, so node can test them; materials.ts makes textures of them.
import { clamp } from '../../core/index.ts'
import { fbm, hash2, mix, noise2, smooth } from './noise.ts'
import { cobblePattern, flagPattern, mosaicShapes, mosaicTone, type StonePattern } from './patterns.ts'
import type { ThemeConfig } from './theme.ts'

export interface Picture {
  width: number
  height: number
  color: Uint8Array<ArrayBuffer>
  normal: Uint8Array<ArrayBuffer>
  /** roughness in the green channel */
  rough: Uint8Array<ArrayBuffer>
  glow: Uint8Array<ArrayBuffer> | null
}

type Rgb = readonly [number, number, number]
const rgb = (hex: number): Rgb => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]

class Canvas {
  readonly color: Uint8Array<ArrayBuffer>
  readonly rough: Uint8Array<ArrayBuffer>
  readonly glow: Uint8Array<ArrayBuffer> | null
  readonly lift: Float32Array
  readonly w: number
  readonly h: number
  constructor(w: number, h: number, lit = false) {
    this.w = w
    this.h = h
    this.color = new Uint8Array(w * h * 4)
    this.rough = new Uint8Array(w * h * 4)
    this.glow = lit ? new Uint8Array(w * h * 4) : null
    this.lift = new Float32Array(w * h)
  }

  /** The height map (m) turned into a normal map; pixels are `sx` by `sy(row)` metres. */
  finish(sx: (row: number) => number, sy: number, strength: number, wrapY = true): Picture {
    const { w, h, lift } = this
    const normal = new Uint8Array(w * h * 4)
    for (let y = 0; y < h; y++) {
      const up = wrapY ? (y + 1) % h : Math.min(h - 1, y + 1)
      const down = wrapY ? (y + h - 1) % h : Math.max(0, y - 1)
      const kx = strength / (2 * sx(y))
      const ky = strength / (2 * sy)
      for (let x = 0; x < w; x++) {
        const nx = (lift[y * w + ((x + w - 1) % w)] - lift[y * w + ((x + 1) % w)]) * kx
        const ny = (lift[down * w + x] - lift[up * w + x]) * ky
        const l = 127.5 / Math.hypot(nx, ny, 1)
        const i = (y * w + x) * 4
        normal[i] = 127.5 + nx * l
        normal[i + 1] = 127.5 + ny * l
        normal[i + 2] = 127.5 + l
        normal[i + 3] = 255
      }
    }
    return { width: w, height: h, color: this.color, normal, rough: this.rough, glow: this.glow }
  }

  put(i: number, c: Rgb, k: number, rough: number): void {
    const j = i * 4
    this.color[j] = clamp(c[0] * k, 0, 255)
    this.color[j + 1] = clamp(c[1] * k, 0, 255)
    this.color[j + 2] = clamp(c[2] * k, 0, 255)
    this.color[j + 3] = 255
    this.rough[j + 1] = clamp(rough, 0, 1) * 255
    this.rough[j + 3] = 255
  }
}

const blend = (a: Rgb, b: Rgb, t: number): Rgb => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]

/** The seed a theme's pictures are painted from: the same for every city of a skin, so they share them. */
const PAINT_SEED = 4177

/** The stones the road picture shows, to lay real ones exactly on top. */
export const roadPattern = (t: ThemeConfig): StonePattern => cobblePattern(t.cut, PAINT_SEED)

/** Road cobbles: worn domes in dirty joints, moss creeping in from them. */
export function paintCobbles(t: ThemeConfig, px: number): Picture {
  const pat = roadPattern(t)
  const c = new Canvas(px, px, t.seamGlow > 0)
  const m = pat.tile / px
  const tones = t.palette.cobble.map(rgb)
  const mortar = rgb(t.palette.mortar)
  const moss = rgb(t.palette.moss)
  const glow = rgb(t.palette.glow)
  const round = t.cut === 'round' ? 0.06 : t.cut === 'slab' ? 0.022 : 0.03
  const gap = t.cut === 'round' ? 0.009 : 0.0065
  const hit = { id: 0, edge: 0 }
  for (let y = 0; y < px; y++) {
    for (let x = 0; x < px; x++) {
      const i = y * px + x
      const u = (x + 0.5) / px
      const v = (y + 0.5) / px
      // the joints waver a little, so no stone has a ruler-straight side
      const wx = (noise2(u * 40, v * 40, 5, 40) - 0.5) * 0.014 + (noise2(u * 130, v * 130, 5, 130) - 0.5) * 0.008
      const wz = (noise2(u * 40, v * 40, 6, 40) - 0.5) * 0.014 + (noise2(u * 130, v * 130, 6, 130) - 0.5) * 0.008
      pat.at(u * pat.tile + wx, v * pat.tile + wz, hit)
      const r1 = hash2(hit.id, 1, PAINT_SEED)
      const r2 = hash2(hit.id, 2, PAINT_SEED)
      const grain = fbm(u * 48, v * 48, 11, 3, 48)
      const grit = hash2(x, y, 12)
      const pit = smooth(0.7, 0.88, noise2(u * 90, v * 90, 32, 90))
      const patch = fbm(u * 4, v * 4, 21, 3, 4)
      const stone = smooth(gap * 0.5, gap * 1.5, hit.edge)
      const dome = smooth(0, round, hit.edge)
      const chip = smooth(0.66, 0.82, noise2(u * 26, v * 26, 31, 26)) * (1 - smooth(0.02, 0.07, hit.edge))
      const creep = t.mossiness * smooth(0.36, 0.72, patch) * mix(1, 0.22, smooth(0.01, 0.075, hit.edge)) * smooth(0.25, 0.55, grain + 0.15)
      const body = blend(tones[Math.floor(r1 * 2.999)], tones[(Math.floor(r1 * 2.999) + 1) % 3], r2 * 0.6)
      let col = blend(mortar, body, stone)
      col = blend(col, moss, clamp(creep * 1.25, 0, 0.92))
      const shade = mix(0.72, 1, smooth(0, 0.028, hit.edge)) * (0.62 + 0.72 * grain) * (0.84 + 0.3 * r2) * (0.9 + 0.2 * grit) * (1 - 0.3 * pit * stone)
      const worn = smooth(0.35, 1, dome) * (0.4 + 0.6 * patch)
      const rough = mix(0.97, mix(0.9, t.polish, worn) + (grain - 0.5) * 0.2, stone)
      c.put(i, col, shade, mix(rough, 1, creep))
      c.lift[i] = dome * (0.02 + r1 * 0.008) - chip * 0.007 - pit * 0.0022 * stone + (grain - 0.5) * 0.013 + creep * 0.006 * noise2(u * 128, v * 128, 41, 128)
      if (c.glow) {
        const hot = t.seamGlow * (1 - smooth(0, gap * 1.6, hit.edge)) * smooth(0.52, 0.72, fbm(u * 5, v * 5, 61, 2, 5))
        for (let k = 0; k < 3; k++) c.glow[i * 4 + k] = glow[k] * hot
        c.glow[i * 4 + 3] = 255
      }
    }
  }
  return c.finish(() => m, m, 1)
}

/** Open ground: big flags half lost under soil, ash or turf. */
export function paintField(t: ThemeConfig, px: number): Picture {
  const pat = flagPattern(PAINT_SEED)
  const c = new Canvas(px, px)
  const m = pat.tile / px
  const flag = rgb(t.palette.flag)
  const soil = rgb(t.palette.soil)
  const moss = rgb(t.palette.moss)
  const hit = { id: 0, edge: 0 }
  for (let y = 0; y < px; y++) {
    for (let x = 0; x < px; x++) {
      const i = y * px + x
      const u = (x + 0.5) / px
      const v = (y + 0.5) / px
      pat.at(u * pat.tile + (noise2(u * 24, v * 24, 7, 24) - 0.5) * 0.12, v * pat.tile + (noise2(u * 24, v * 24, 8, 24) - 0.5) * 0.12, hit)
      const r = hash2(hit.id, 3, PAINT_SEED)
      const grain = fbm(u * 64, v * 64, 12, 3, 64)
      const drift = fbm(u * 7, v * 7, 22, 4, 7)
      const bare = Math.max(1 - smooth(0.03, 0.1, hit.edge), smooth(0.62 - t.bareness * 0.32, 0.72 - t.bareness * 0.32, drift + (r - 0.5) * 0.2))
      const pebble = smooth(0.7, 0.86, noise2(u * 72, v * 72, 13, 72)) * bare
      const green = t.mossiness * smooth(0.45, 0.75, fbm(u * 9, v * 9, 23, 3, 9)) * (0.35 + 0.65 * bare)
      let col = blend(blend(flag, soil, bare), flag, pebble * 0.7)
      col = blend(col, moss, green * 0.8)
      c.put(i, col, (0.5 + 0.86 * grain) * (0.9 + 0.2 * r) * (0.88 + 0.24 * hash2(x, y, 14)) * mix(1, 0.86, bare), mix(0.84, 0.98, Math.max(bare, green)))
      c.lift[i] = (1 - bare) * 0.022 + (grain - 0.5) * mix(0.012, 0.03, bare) + pebble * 0.014
    }
  }
  return c.finish(() => m, m, 1)
}

/** Metres a tile of the cut stone's picture covers. */
export const DRESSED_TILE = 1.6

/** Cut stone, in greys (the geometry brings the colour): chisel strokes, pits, stains. */
export function paintDressed(px: number): Picture {
  const c = new Canvas(px, px)
  const m = DRESSED_TILE / px
  for (let y = 0; y < px; y++) {
    for (let x = 0; x < px; x++) {
      const i = y * px + x
      const u = (x + 0.5) / px
      const v = (y + 0.5) / px
      const grain = fbm(u * 48, v * 48, 14, 3, 48)
      const stain = fbm(u * 5, v * 5, 24, 4, 5)
      const pit = smooth(0.84, 0.96, noise2(u * 44, v * 44, 15, 44)) * smooth(0.46, 0.66, stain)
      const chisel = Math.abs(((u * 22 + v * 16 + (noise2(u * 9, v * 9, 16, 9) - 0.5) * 1.6) % 1) - 0.5) * 2
      const vein = 1 - smooth(0, 0.035, Math.abs(fbm(u * 4, v * 4, 25, 4, 4) - 0.5))
      const k = (0.74 + 0.3 * grain) * (0.86 + 0.24 * stain) * (1 - pit * 0.26) * (1 - vein * 0.1)
      c.put(i, [255, 253, 248], k, 0.7 + 0.24 * grain + pit * 0.1)
      c.lift[i] = (grain - 0.5) * 0.007 - pit * 0.006 + chisel * 0.0016 - vein * 0.0025
    }
  }
  return c.finish(() => m, m, 1)
}

/** One sector of the medallion, across = its angle, up = from the middle out: small cut tiles following the design. */
export function paintMosaic(t: ThemeConfig, radius: number, px: number): Picture {
  const w = px
  const h = px * 2
  const c = new Canvas(w, h)
  const shapes = mosaicShapes(t.design)
  const tones = t.palette.mosaic.map(rgb)
  const mortar = rgb(t.palette.mortar)
  const moss = rgb(t.palette.moss)
  const rows = Math.max(8, Math.round(radius / 0.13))
  const arcAt = (r: number): number => Math.max(0.02, (r * radius * Math.PI * 2) / t.fold)
  // which tone is where, first: the tiles are cut along its borders
  const tone = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) tone[y * w + x] = mosaicTone(shapes, (x + 0.5) / w, (y + 0.5) / h)
  for (let y = 0; y < h; y++) {
    const r = (y + 0.5) / h
    const arc = arcAt(r)
    const row = Math.min(rows - 1, Math.floor(r * rows))
    const count = Math.max(1, Math.round(arcAt((row + 0.5) / rows) / 0.15))
    const dz = Math.min(r * rows - row, row + 1 - r * rows) * (radius / rows)
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      const u = (x + 0.5) / w
      const s = u * count + (row % 2) * 0.5
      const k = Math.floor(s)
      const dx = (Math.min(s - k, k + 1 - s) * arc) / count
      const mine = tone[i]
      const cut =
        tone[y * w + ((x + 1) % w)] !== mine || tone[y * w + ((x + w - 1) % w)] !== mine || (y + 1 < h && tone[i + w] !== mine) || (y > 0 && tone[i - w] !== mine)
      const edge = cut ? 0 : Math.min(dx, dz)
      const id = hash2(k % count, row, 91)
      const grain = noise2(u * 60, r * 120, 17, 60)
      const face = smooth(0.003, 0.011, edge)
      const dirt = t.mossiness * smooth(0.55, 0.8, fbm(u * 3, r * 6, 27, 3, 3))
      const col = blend(blend(mortar, moss, dirt), tones[mine], face)
      c.put(i, col, (0.76 + 0.34 * id) * (0.88 + 0.2 * grain) * mix(0.8, 1, face), mix(0.95, mine === 3 ? 0.34 : 0.4 + id * 0.24, face))
      c.lift[i] = smooth(0, 0.02, edge) * 0.007 + (id - 0.5) * 0.002 * face
    }
  }
  return c.finish((row) => arcAt((row + 0.5) / h) / w, radius / h, 1, false)
}
