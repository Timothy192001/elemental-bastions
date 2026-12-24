// The fortress's surfaces, painted in code: colour, normal, roughness and glow for each, as the layers of two texture
// arrays, so a whole ring is drawn with one material. Pure bytes: no canvas and nothing to download.
import { makeRng, type FactionId } from '../../core/index.ts'

export const SURF = {
  masonry: 0, ashlar: 1, fieldstone: 2, log: 3, plank: 4, iron: 5, roof: 6, deck: 7, banner: 8, core: 9,
} as const
export type SurfaceId = keyof typeof SURF
export const SURFACE_LAYERS = Object.keys(SURF).length

/** Metres one tile covers. A banner is one whole tile, whatever its size. */
export const TILE_METRES: Readonly<Record<SurfaceId, number>> = {
  masonry: 4, ashlar: 2, fieldstone: 2.6, log: 1.2, plank: 1.8, iron: 1, roof: 2.4, deck: 3, banner: 1, core: 2.7,
}

type Rgb = readonly [number, number, number]
const rgb = (c: number): Rgb => [(c >> 16) & 255, (c >> 8) & 255, c & 255]

export interface FortPalette {
  block: number
  joint: number
  ashlar: number
  field: number
  timber: number
  iron: number
  roof: number
  deck: number
  cloth: number
  emblem: number
  core: number
  /** What gathers on ledges: moss, ash, lichen or frost. */
  settle: number
  /** 0xrrggbb light of coals, crystal and charms. */
  glow: number
}

export const FORT_PALETTES: Readonly<Record<FactionId, Readonly<FortPalette>>> = {
  stone: {
    block: 0x8b8778, joint: 0x45483a, ashlar: 0xa29c88, field: 0x7f7a6a, timber: 0x6e5337, iron: 0x4a4a48, roof: 0x4a5450, deck: 0x857f70,
    cloth: 0x2f6a2c, emblem: 0xd8cfa0, core: 0x6b6a5c, settle: 0x5c6b33, glow: 0xa6e85c,
  },
  flame: {
    block: 0x544c4b, joint: 0x231c1b, ashlar: 0x6f625c, field: 0x5a504c, timber: 0x3d2a20, iron: 0x3b3532, roof: 0x6e2f26, deck: 0x4e4643,
    cloth: 0x9c1f20, emblem: 0xeeb45c, core: 0x2c1a16, settle: 0x2f2a2a, glow: 0xff6a1e,
  },
  gale: {
    block: 0xc3baa4, joint: 0x857b68, ashlar: 0xd8d0bd, field: 0xa39b88, timber: 0x86694a, iron: 0x5b5a57, roof: 0x5a7080, deck: 0xb3aa95,
    cloth: 0x587a90, emblem: 0xf2e4c2, core: 0xb9a267, settle: 0x8f9368, glow: 0xffe7b0,
  },
  tide: {
    block: 0x95a5ae, joint: 0x4d5f68, ashlar: 0xb9c6cb, field: 0x7f8d92, timber: 0x75695c, iron: 0x47525a, roof: 0x27506b, deck: 0x8c9ba2,
    cloth: 0x155a94, emblem: 0xd6eef4, core: 0x7fb9d2, settle: 0xe2edf0, glow: 0x58c8ff,
  },
}

/** Courses and blocks a tile, joint width, how rough the faces are left, how uneven the blocks' tone. */
const CUT: Readonly<Record<FactionId, Readonly<{ rows: number; cols: number; joint: number; rough: number; uneven: number; gloss: number }>>> = {
  stone: { rows: 6, cols: 4, joint: 0.13, rough: 1, uneven: 0.34, gloss: 0 },
  flame: { rows: 7, cols: 5, joint: 0.1, rough: 0.75, uneven: 0.3, gloss: 0.16 },
  gale: { rows: 10, cols: 5, joint: 0.1, rough: 0.5, uneven: 0.2, gloss: 0.04 },
  tide: { rows: 8, cols: 4, joint: 0.08, rough: 0.35, uneven: 0.17, gloss: 0.26 },
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t
const step = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const fract = (v: number): number => v - Math.floor(v)

/** Repeating noise, 0..1, `base` lumps across the tile. */
function noise(size: number, base: number, octaves: number, seed: number): Float32Array {
  const out = new Float32Array(size * size)
  const rnd = makeRng(seed)
  let weight = 0
  for (let o = 0, n = base, k = 1; o < octaves && n <= size; o++, n *= 2, k *= 0.52) {
    const grid = Float32Array.from({ length: n * n }, () => rnd())
    weight += k
    for (let j = 0; j < size; j++) {
      const y = (j / size) * n
      const y0 = Math.floor(y)
      const fy = step(0, 1, y - y0)
      const a = y0 * n
      const b = ((y0 + 1) % n) * n
      for (let i = 0; i < size; i++) {
        const x = (i / size) * n
        const x0 = Math.floor(x)
        const x1 = (x0 + 1) % n
        const fx = step(0, 1, x - x0)
        out[j * size + i] += k * mix(mix(grid[a + x0], grid[a + x1], fx), mix(grid[b + x0], grid[b + x1], fx), fy)
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] /= weight
  return out
}

/** Signed distance to the faction's mark, `x` and `y` in -1..1 with y up: below 0 is inside. All four are our own. */
export function emblemDistance(faction: FactionId, x: number, y: number): number {
  const seg = (ax: number, ay: number, bx: number, by: number, r: number): number => {
    const dx = bx - ax
    const dy = by - ay
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)))
    return Math.hypot(x - ax - dx * t, y - ay - dy * t) - r
  }
  if (faction === 'stone') {
    // A keystone over two courses of blocks.
    const key = Math.max(Math.abs(y - 0.36) - 0.4, Math.abs(x) - (0.36 + (y - 0.36) * 0.4))
    const course = (cy: number, half: number): number => Math.max(Math.abs(y - cy) - 0.14, Math.abs(x) - half, 0.05 - Math.abs(Math.abs(x) - half * 0.34))
    return Math.min(key, course(-0.24, 0.62), course(-0.62, 0.86))
  }
  if (faction === 'flame') {
    // Three coals' tongues rising out of a shallow bowl.
    const tongue = (cx: number, base: number, top: number, w: number, lean: number): number => {
      const t = (y - base) / (top - base)
      const cxx = cx + lean * t * t
      return t < 0 || t > 1 ? 1 : Math.abs(x - cxx) - w * Math.sqrt(Math.max(0, 1 - t)) * (0.55 + t)
    }
    const bowl = Math.max(Math.abs(Math.hypot(x, y - 0.22) - 0.86) - 0.09, y + 0.28)
    return Math.min(tongue(0, -0.42, 0.88, 0.26, 0.1), tongue(-0.46, -0.3, 0.4, 0.17, -0.12), tongue(0.46, -0.3, 0.4, 0.17, 0.14), bowl)
  }
  if (faction === 'gale') {
    // Three streams of wind, each curling back on itself.
    let d = 1
    for (const [cy, len, r] of [[0.42, 0.34, 0.24], [-0.04, 0.58, 0.2], [-0.48, 0.12, 0.2]] as const) {
      d = Math.min(d, seg(-0.86, cy, len, cy, 0.065))
      const a = Math.atan2(y - (cy + r), x - len)
      const ring = Math.abs(Math.hypot(x - len, y - (cy + r)) - r) - 0.065
      if (a > -Math.PI / 2 - 0.05 && a < Math.PI * 0.95) d = Math.min(d, ring)
    }
    return d
  }
  // Tide: a rising swell over two still lines, a drop above it.
  const swell = Math.abs(y - (0.02 + 0.26 * Math.cos(x * 3.1))) - 0.1
  const line = (cy: number, half: number): number => Math.max(Math.abs(y - cy - 0.05 * Math.sin(x * 7)) - 0.06, Math.abs(x) - half)
  const drop = Math.hypot(x, (y - 0.62) * (y > 0.62 ? 0.62 : 1)) - 0.16 * (y > 0.62 ? 1 - (y - 0.62) * 1.4 : 1)
  return Math.min(Math.max(swell, Math.abs(x) - 0.84), line(-0.42, 0.66), line(-0.7, 0.42), drop)
}

export interface FortSurfaces {
  size: number
  layers: number
  /** sRGB, and what is cut away. */
  colour: Uint8Array<ArrayBuffer>
  /** Normal x, normal y, roughness, glow. */
  detail: Uint8Array<ArrayBuffer>
}

/** Paints every surface of a faction. `size`: a power of two, pixels a tile. */
export function paintFortSurfaces(faction: FactionId, size: number): FortSurfaces {
  const pal = FORT_PALETTES[faction]
  const colour = new Uint8Array(size * size * SURFACE_LAYERS * 4)
  const detail = new Uint8Array(size * size * SURFACE_LAYERS * 4)
  const lumps = noise(size, 4, 6, 17)
  const fine = noise(size, 32, 4, 29)
  const slow = noise(size, 2, 4, 43)
  const rnds = Float32Array.from({ length: 257 }, makeRng(101))
  const m = size - 1
  const at = (n: Float32Array, i: number, j: number): number => n[((j | 0) & m) * size + ((i | 0) & m)]
  const pick = (n: number): number => rnds[((n % 257) + 257) % 257]
  const height = new Float32Array(size * size)
  const t = { h: 0, r: 0, g: 0, b: 0, rough: 1, glow: 0, alpha: 1 }
  const paintIn = (c: Rgb, k: number): void => {
    t.r = c[0] * k
    t.g = c[1] * k
    t.b = c[2] * k
  }
  const over = (c: Rgb, k: number): void => {
    t.r = mix(t.r, c[0], k)
    t.g = mix(t.g, c[1], k)
    t.b = mix(t.b, c[2], k)
  }
  const byte = (v: number): number => Math.min(255, Math.max(0, v))

  /** `relief`: metres a height of 1 stands out. */
  const layer = (id: SurfaceId, relief: number, paint: (u: number, v: number, i: number, j: number) => void): void => {
    const base = SURF[id] * size * size * 4
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      t.glow = 0
      t.alpha = 1
      paint((i + 0.5) / size, (j + 0.5) / size, i, j)
      height[j * size + i] = t.h
      const q = base + (j * size + i) * 4
      colour[q] = byte(t.r)
      colour[q + 1] = byte(t.g)
      colour[q + 2] = byte(t.b)
      colour[q + 3] = byte(t.alpha * 255)
      detail[q + 2] = byte(Math.max(0.04, t.rough) * 255)
      detail[q + 3] = byte(t.glow * 255)
    }
    const k = (relief * size) / (2 * TILE_METRES[id])
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      const nx = (at(height, i - 1, j) - at(height, i + 1, j)) * k
      const ny = (at(height, i, j - 1) - at(height, i, j + 1)) * k
      const l = Math.hypot(nx, ny, 1)
      const q = base + (j * size + i) * 4
      detail[q] = 127.5 + (127.5 * nx) / l
      detail[q + 1] = 127.5 + (127.5 * ny) / l
    }
  }

  /** Courses of blocks of uneven length: how far from a joint (in courses), and the block's number. */
  const blocks = (u: number, v: number, rows: number, cols: number): { edge: number; id: number } => {
    const y = v * rows
    const row = Math.floor(y) % rows
    const x = u * cols + pick(row * 5) + (row % 2) * 0.5
    const joint = (c: number): number => c + (pick(row * 31 + (((c % cols) + cols) % cols) * 7 + 40) - 0.5) * 0.5
    let c = Math.floor(x)
    if (x < joint(c)) c--
    else if (x >= joint(c + 1)) c++
    const wide = Math.min(x - joint(c), joint(c + 1) - x) * (rows / cols)
    return { edge: Math.min(wide, fract(y), 1 - fract(y)), id: row * 53 + (((c % cols) + cols) % cols) * 17 + 5 }
  }

  const cut = CUT[faction]
  const block = rgb(pal.block)
  const joint = rgb(pal.joint)
  const settle = rgb(pal.settle)
  const glow = rgb(pal.glow)
  layer('masonry', 0.075, (u, v, i, j) => {
    const wob = (at(lumps, i * 2, j * 2) - 0.5) * 0.022 * cut.rough
    const b = blocks(fract(u + wob), fract(v + wob * 0.7), cut.rows, cut.cols)
    const seam = 1 - step(cut.joint * 0.25, cut.joint, b.edge)
    const lip = step(0, 0.32, b.edge)
    const g = at(lumps, i * 2 + b.id * 13, j * 2 + b.id * 7)
    const f = at(fine, i, j)
    const own = pick(b.id)
    paintIn(block, 0.88 + (own - 0.5) * cut.uneven + (g - 0.5) * 0.5 * cut.rough + (f - 0.5) * 0.22 + (lip - 0.8) * 0.1)
    // Some blocks come from a warmer bed.
    if (pick(b.id + 9) > 0.7) over([t.r * 1.06, t.g * 0.98, t.b * 0.88], 0.8)
    over(joint, seam * 0.8)
    over(settle, seam * step(0.5, 0.75, at(slow, i, j)) * (faction === 'flame' ? 0.1 : 0.5))
    t.h = (1 - seam) * (0.55 + own * 0.2 + lip * 0.2) + g * 0.42 * cut.rough + f * 0.1
    t.rough = 0.86 + g * 0.14 - cut.gloss * (1 - seam) * (0.6 + own * 0.4)
    if (faction === 'flame') {
      const hot = seam * step(0.45, 0.7, at(lumps, i + 30, j + 80))
      over(glow, hot * 0.12)
      t.glow = hot * 0.5
    }
  })

  const ashlar = rgb(pal.ashlar)
  layer('ashlar', 0.03, (u, v, i, j) => {
    const b = blocks(u, v, 2, 2)
    const seam = 1 - step(0.008, 0.022, b.edge)
    // A tooled margin round a face dressed with a chisel.
    const face = step(0.075, 0.1, b.edge)
    const chisel = Math.sin((u + v * 0.35) * Math.PI * 2 * 26 + at(lumps, i * 2, j * 2) * 14)
    const g = at(lumps, i, j + b.id * 5)
    const f = at(fine, i, j)
    paintIn(ashlar, 0.92 + (pick(b.id) - 0.5) * 0.14 + (g - 0.5) * 0.3 + (f - 0.5) * 0.16 + face * chisel * 0.02)
    over(joint, seam * 0.7)
    t.h = (1 - seam) * 0.8 + face * (0.12 + chisel * 0.035) + g * 0.3 + f * 0.15
    t.rough = 0.84 + f * 0.12 - cut.gloss * 0.8
  })

  const field = rgb(pal.field)
  const cells = 6
  layer('fieldstone', 0.12, (u, v, i, j) => {
    const x = u * cells + (at(lumps, i * 2, j * 2) - 0.5) * 0.35
    const y = v * cells * 1.0 + (at(lumps, i * 2 + 50, j * 2) - 0.5) * 0.35
    let d1 = 9
    let d2 = 9
    let id = 0
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const cx = Math.floor(x) + a
      const cy = Math.floor(y) + b
      const n = (((cx % cells) + cells) % cells) * 19 + (((cy % cells) + cells) % cells) * 71
      const d = Math.hypot(cx + 0.15 + pick(n) * 0.7 - x, (cy + 0.15 + pick(n + 3) * 0.7 - y) * 1.25)
      if (d < d1) {
        d2 = d1
        d1 = d
        id = n
      } else if (d < d2) d2 = d
    }
    const body = step(0.02, 0.3, d2 - d1)
    const g = at(lumps, i * 2 + id, j * 2)
    paintIn(field, 0.82 + (pick(id + 11) - 0.5) * 0.5 + (g - 0.5) * 0.45 + (at(fine, i, j) - 0.5) * 0.2)
    if (pick(id + 5) > 0.6) over([t.r * 1.1, t.g * 0.98, t.b * 0.82], 0.7)
    over(joint, (1 - step(0.02, 0.12, d2 - d1)) * 0.85)
    over(settle, step(0.55, 0.75, at(slow, i, j)) * (1 - body) * 0.7)
    t.h = Math.sqrt(body) * 0.95 + g * 0.22
    t.rough = 0.88 + g * 0.1
  })

  const timber = rgb(pal.timber)
  const wood = (u: number, i: number, j: number, own: number): number => {
    // Grain runs along v: fine threads that wander, and checks where the log has dried and split.
    const wander = (at(lumps, i, j >> 2) - 0.5) * 0.5
    const thread = at(fine, i * 2 + own * 90, j >> 4)
    const ring = 0.5 + 0.5 * Math.sin((u * 9 + wander * 2.4 + own * 7) * Math.PI * 2)
    return thread * 0.65 + ring * 0.35
  }
  layer('log', 0.028, (u, _v, i, j) => {
    const w = wood(u, i, j, 0.3)
    const check = step(0.71, 0.8, at(lumps, i * 3, j >> 3))
    const knot = step(0.77, 0.84, at(lumps, i, (j >> 1) + 40))
    paintIn(timber, 0.72 + w * 0.5 + (at(slow, i, j) - 0.5) * 0.35)
    // Weather greys the outside.
    const grey = (t.r + t.g + t.b) / 3
    over([grey * 1.04, grey, grey * 0.95], 0.32)
    over([26, 19, 14], check * 0.75 + knot * 0.35)
    t.h = w * 0.55 - check * 0.9 + knot * 0.4
    t.rough = 0.86 + w * 0.1
  })
  layer('plank', 0.03, (u, v, i, j) => {
    const x = u * 6
    const n = Math.floor(x)
    const f = fract(x)
    const gap = 1 - step(0.015, 0.05, Math.min(f, 1 - f))
    const butt = 1 - step(0.002, 0.008, Math.abs(fract(v + pick(n * 3)) - 0.5))
    const w = wood(f * 0.35 + pick(n) * 3, i, j, pick(n))
    const nail = Math.min(...[0.22, 0.78].map((s) => Math.hypot((f - s) / 6, Math.abs(fract(v + pick(n * 3)) - 0.5) - 0.025)))
    const head = 1 - step(0.004, 0.0065, nail)
    paintIn(timber, 0.74 + w * 0.42 + (pick(n + 20) - 0.5) * 0.35)
    over([18, 13, 10], Math.max(gap, butt) * 0.9)
    over([58, 52, 48], head * 0.9)
    t.h = w * 0.35 + 0.6 - Math.max(gap, butt) * 0.95 + head * 0.35
    t.rough = 0.8 + w * 0.12 - head * 0.3
  })

  const iron = rgb(pal.iron)
  layer('iron', 0.012, (_u, _v, i, j) => {
    const g = at(lumps, i, j)
    const f = at(fine, i, j)
    const rust = step(0.55, 0.72, at(lumps, i + 70, j + 20)) * (0.5 + f * 0.6)
    paintIn(iron, 0.85 + (g - 0.5) * 0.6 + (f - 0.5) * 0.2)
    over([108, 62, 36], rust * 0.55)
    t.h = g * 0.7 + f * 0.2 + rust * 0.25
    t.rough = 0.46 + f * 0.12 + rust * 0.36
  })

  const roof = rgb(pal.roof)
  layer('roof', 0.07, (u, v, i, j) => {
    const rows = 8
    const cols = faction === 'stone' ? 6 : 10
    const y = v * rows
    const row = Math.floor(y)
    const x = u * cols + (row % 2) * 0.5
    const id = row * 37 + (Math.floor(x) % cols) * 11
    const fx = fract(x)
    const fy = y - row
    const slate = faction === 'stone' || faction === 'gale'
    const edge = Math.min(fx, 1 - fx)
    // Slates lie flat, tiles are half round; both overlap the course below (v runs up the slope).
    const shape = slate ? step(0.0, 0.05, edge) : Math.sqrt(Math.max(0, 1 - (fx * 2 - 1) ** 2))
    const foot = (1 - fy) * 0.8
    const g = at(lumps, i * 2 + id, j * 2)
    paintIn(roof, 0.8 + (pick(id) - 0.5) * 0.36 + (g - 0.5) * 0.4 + shape * 0.12)
    over([16, 14, 14], (1 - step(0.0, 0.14, fy)) * 0.0 + step(0.88, 1, fy) * 0.65 + (1 - step(0, 0.06, edge)) * 0.55)
    over(settle, step(0.6, 0.8, at(slow, i, j)) * (faction === 'tide' ? 0.45 : 0.3))
    t.h = shape * 0.45 + foot + g * 0.15
    t.rough = (slate ? 0.72 : 0.55) + g * 0.2
  })

  const deck = rgb(pal.deck)
  layer('deck', 0.03, (u, v, i, j) => {
    const b = blocks(v, u, 5, 4)
    const seam = 1 - step(0.02, 0.06, b.edge)
    const g = at(lumps, i * 2 + b.id, j * 2)
    paintIn(deck, 0.86 + (pick(b.id) - 0.5) * 0.24 + (g - 0.5) * 0.35 + (at(fine, i, j) - 0.5) * 0.14)
    over(joint, seam * 0.7)
    over(settle, seam * 0.3)
    t.h = (1 - seam) * (0.7 + pick(b.id + 2) * 0.2) + g * 0.2
    t.rough = 0.8 + g * 0.16 - cut.gloss * 0.5
  })

  const cloth = rgb(pal.cloth)
  const mark = rgb(pal.emblem)
  layer('banner', 0.004, (u, v, i, j) => {
    // v = 1 at the pole. A swallowtail, frayed at its ends.
    const x = u * 2 - 1
    const fray = (at(fine, i * 3, 5) - 0.5) * 0.05
    const tail = 0.13 * (1 - Math.abs(x)) + 0.015 + fray
    t.alpha = v > tail && Math.abs(x) < 0.985 + fray * 0.4 ? 1 : 0
    const warp = at(fine, i * 2, j >> 2) - 0.5 + at(fine, i >> 2, j * 2) - 0.5
    const fold = at(slow, i, j)
    paintIn(cloth, 0.86 + (fold - 0.5) * 0.35 + warp * 0.16 - (1 - v) * 0.14)
    const edge = Math.abs(x)
    const trim = step(0.8, 0.815, edge) * (1 - step(0.88, 0.895, edge)) + (Math.abs(v - 0.945) < 0.009 ? 1 : 0)
    // A banner is about three times as tall as it is wide.
    const d = emblemDistance(faction, x / 0.74, ((v - 0.64) * 6) / 0.74)
    const aa = 3 / size
    const ink = Math.max(trim, 1 - step(-aa, aa, d), (Math.abs(v - 0.36) < 0.008 || Math.abs(v - 0.335) < 0.004) && edge < 0.8 ? 1 : 0)
    over(mark, ink * (0.86 + (fold - 0.5) * 0.3))
    t.h = warp + ink * 1.5
    t.rough = 0.9 - ink * 0.12
  })

  const core = rgb(pal.core)
  layer('core', 0.05, (_u, _v, i, j) => {
    // Coals, glacier ice, veined boulder or bright brass: cracks that carry the light.
    const g = at(lumps, i, j)
    const vein = 1 - step(0.004, 0.05, Math.abs(at(lumps, i + 90, j + 33) - 0.5))
    const wide = 1 - step(0.02, 0.16, Math.abs(at(slow, i, j) - 0.5))
    const lit = faction === 'tide' ? 0.22 + vein * 0.6 + wide * 0.2 : faction === 'flame' ? Math.max(vein, wide * g * 1.4) : vein
    paintIn(core, 0.8 + (g - 0.5) * 0.6)
    over(glow, lit * (faction === 'gale' ? 0.35 : 0.7))
    t.glow = Math.min(1, lit * (faction === 'gale' ? 0.35 : 1))
    t.h = g * 0.8 - vein * 0.5
    t.rough = faction === 'tide' ? 0.14 + g * 0.2 : faction === 'gale' ? 0.34 : 0.85
  })

  return { size, layers: SURFACE_LAYERS, colour, detail }
}
