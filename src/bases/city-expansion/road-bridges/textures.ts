// The roads' surfaces, painted in code: colour, normal, roughness and glow of each as the layers of two texture arrays,
// so a whole network is drawn with one material. Pure bytes: no canvas, nothing to download.
import { FACTION_IDS, makeRng, type FactionId } from '../../core/index.ts'
import { ROAD_THEMES } from './theme.ts'

export const SURF = {
  cobble: 0, slab: 1, kerb: 2, wall: 3, trim: 4, rock: 5, metal: 6, timber: 7, medallion: 8, fluid: 9, glow: 10,
} as const
export type SurfaceId = keyof typeof SURF
export const SURFACE_LAYERS = Object.keys(SURF).length

/** Metres one tile covers; the medallion is one whole tile, whatever its size. */
export const TILE: Readonly<Record<SurfaceId, number>> = {
  cobble: 1.8, slab: 2.4, kerb: 2, wall: 2.4, trim: 2, rock: 5, metal: 1, timber: 1.2, medallion: 1, fluid: 6, glow: 1,
}

type Rgb = readonly [number, number, number]
const rgb = (c: number): Rgb => [(c >> 16) & 255, (c >> 8) & 255, c & 255]
const mix = (a: number, b: number, t: number): number => a + (b - a) * t
const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const fract = (v: number): number => v - Math.floor(v)
const wrap = (v: number, n: number): number => ((v % n) + n) % n

/** Repeating noise, 0..1, `base` lumps across the tile. */
function noise(size: number, base: number, octaves: number, seed: number): Float32Array {
  const out = new Float32Array(size * size)
  const rnd = makeRng(seed)
  let weight = 0
  for (let o = 0, n = base, k = 1; o < octaves && n <= size; o++, n *= 2, k *= 0.5) {
    const grid = Float32Array.from({ length: n * n }, () => rnd())
    weight += k
    for (let j = 0; j < size; j++) {
      const y = (j / size) * n
      const y0 = Math.floor(y)
      const fy = smooth(0, 1, y - y0)
      const a = y0 * n
      const b = ((y0 + 1) % n) * n
      for (let i = 0; i < size; i++) {
        const x = (i / size) * n
        const x0 = Math.floor(x)
        const x1 = (x0 + 1) % n
        const fx = smooth(0, 1, x - x0)
        out[j * size + i] += k * mix(mix(grid[a + x0], grid[a + x1], fx), mix(grid[b + x0], grid[b + x1], fx), fy)
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] /= weight
  return out
}

/** Scattered stones that repeat: how far a point is from the joint round its stone (in stones), and which stone it is. */
function stones(across: number, jitter: number, stagger: boolean, seed: number): (u: number, v: number) => [number, number] {
  const rnd = makeRng(seed)
  const rows = stagger ? Math.round(across / 0.866 / 2) * 2 : across
  const px = new Float32Array(across * rows)
  const py = new Float32Array(across * rows)
  for (let i = 0; i < px.length; i++) {
    px[i] = 0.5 + (rnd() - 0.5) * jitter
    py[i] = 0.5 + (rnd() - 0.5) * jitter
  }
  const out: [number, number] = [0, 0]
  return (u, v) => {
    const y = v * rows
    const cy = Math.floor(y)
    let d1 = 9
    let d2 = 9
    let x1 = 0
    let y1 = 0
    let x2 = 0
    let y2 = 0
    for (let j = cy - 1; j <= cy + 1; j++) {
      const row = wrap(j, rows)
      const x = u * across - (stagger && row % 2 ? 0.5 : 0)
      const cx = Math.floor(x)
      for (let i = cx - 1; i <= cx + 1; i++) {
        const k = row * across + wrap(i, across)
        const dx = i + px[k] - x
        const dy = (j + py[k] - y) * (across / rows)
        const d = dx * dx + dy * dy
        if (d < d1) {
          d2 = d1; x2 = x1; y2 = y1
          d1 = d; x1 = dx; y1 = dy
          out[1] = k
        } else if (d < d2) {
          d2 = d; x2 = dx; y2 = dy
        }
      }
    }
    // Distance to the line halfway between the two nearest stones.
    const len = Math.hypot(x2 - x1, y2 - y1) || 1
    out[0] = (((x1 + x2) / 2) * (x2 - x1) + ((y1 + y2) / 2) * (y2 - y1)) / len
    return out
  }
}

/** The inlay of a faction's medallion, `x`, `y` in -1..1: how much of it is inlaid there. All four are our own. */
export function medallionInlay(faction: FactionId, x: number, y: number): number {
  const r = Math.hypot(x, y)
  const a = Math.atan2(y, x)
  const line = (d: number, w: number): number => 1 - smooth(w, w + 0.02, Math.abs(d))
  const rim = Math.max(line(r - 0.9, 0.025), line(r - 0.24, 0.02))
  if (r > 0.93) return 0
  if (faction === 'stone') {
    // Three quarried squares, each turned against the one outside it.
    let k = rim
    for (const [size, turn] of [[0.6, 0], [0.45, Math.PI / 4], [0.31, 0]]) {
      const c = Math.cos(turn)
      const s = Math.sin(turn)
      k = Math.max(k, line(Math.max(Math.abs(x * c + y * s), Math.abs(y * c - x * s)) - size, 0.03))
    }
    return k
  }
  if (faction === 'flame') {
    // Eight tongues leaning the same way round.
    const t = Math.min(1, Math.max(0, (r - 0.3) / 0.52))
    const p = Math.abs(fract((a / (Math.PI * 2)) * 8 + t * t * 0.55) - 0.5) * 2
    return Math.max(rim, r > 0.3 && r < 0.82 ? 1 - smooth(0, 0.08, p - (1 - t) * 0.62) : 0)
  }
  if (faction === 'gale') {
    // Four streams winding out of the middle, broad then fine.
    const p = Math.abs(fract((a / (Math.PI * 2)) * 4 - Math.log(Math.max(r, 0.05)) * 0.62) - 0.5) * 2
    return Math.max(rim, r > 0.27 && r < 0.84 ? 1 - smooth(0, 0.07, p - 0.34 * (0.95 - r)) : 0)
  }
  // Tide: ripples running out, each with six swells.
  let k = rim
  for (const [at, swell, turn] of [[0.38, 0.035, 0], [0.54, 0.05, 0.5], [0.71, 0.055, 0]]) k = Math.max(k, line(r - at - swell * Math.cos(a * 6 + turn * Math.PI * 2), 0.028))
  return k
}

export interface RoadSurfaces {
  size: number
  /** sRGB colour. */
  colour: Uint8Array<ArrayBuffer>
  /** Normal x, normal y, roughness, glow. */
  detail: Uint8Array<ArrayBuffer>
}

/** Paints every surface of a faction. `size`: pixels a tile, a power of two. */
export function paintRoadSurfaces(faction: FactionId, size: number): RoadSurfaces {
  const { palette: pal, cut, gap } = ROAD_THEMES[faction]
  const base = FACTION_IDS.indexOf(faction) * 1000
  const colour = new Uint8Array(size * size * SURFACE_LAYERS * 4)
  const detail = new Uint8Array(size * size * SURFACE_LAYERS * 4)
  const lumps = noise(size, 4, 6, base + 11)
  const fine = noise(size, 32, 4, base + 23)
  const slow = noise(size, 2, 4, base + 37)
  const rnds = Float32Array.from({ length: 509 }, makeRng(base + 53))
  const pick = (n: number): number => rnds[wrap(n, 509)]
  const m = size - 1
  const height = new Float32Array(size * size)
  const t = { h: 0, r: 0, g: 0, b: 0, rough: 1, glow: 0 }
  const fill = (c: Rgb, k: number): void => {
    t.r = c[0] * k; t.g = c[1] * k; t.b = c[2] * k
  }
  const over = (c: Rgb, k: number): void => {
    t.r = mix(t.r, c[0], k); t.g = mix(t.g, c[1], k); t.b = mix(t.b, c[2], k)
  }
  const byte = (v: number): number => Math.min(255, Math.max(0, v))

  /** `relief`: metres that a height of 1 stands out. */
  const layer = (id: SurfaceId, relief: number, paint: (u: number, v: number, p: number) => void): void => {
    const at = SURF[id] * size * size * 4
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      const p = j * size + i
      t.glow = 0
      paint((i + 0.5) / size, (j + 0.5) / size, p)
      height[p] = t.h
      const q = at + p * 4
      colour[q] = byte(t.r); colour[q + 1] = byte(t.g); colour[q + 2] = byte(t.b); colour[q + 3] = 255
      detail[q + 2] = byte(Math.max(0.05, t.rough) * 255)
      detail[q + 3] = byte(t.glow * 255)
    }
    const k = (relief * size) / (2 * (id === 'medallion' ? 4 : TILE[id]))
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      const row = j * size
      const nx = (height[row + ((i - 1) & m)] - height[row + ((i + 1) & m)]) * k
      const ny = (height[((j - 1) & m) * size + i] - height[((j + 1) & m) * size + i]) * k
      const l = Math.hypot(nx, ny, 1)
      const q = at + (row + i) * 4
      detail[q] = 127.5 + (127.5 * nx) / l
      detail[q + 1] = 127.5 + (127.5 * ny) / l
    }
  }

  const joint = rgb(pal.joint)
  const warm = (k: number): Rgb => [1 + k * 0.07, 1, 1 - k * 0.07] as const
  /** A face of stone of its own tone, pitted and stained. `n` is which stone. */
  const face = (c: number, n: number, p: number, uneven: number, pits: number): void => {
    const own = 1 + (pick(n) - 0.5) * uneven * 1.5
    const tone = warm((pick(n * 7 + 3) - 0.5) * 2 * uneven * 2)
    const k = own * (0.82 + 0.3 * lumps[p] + 0.16 * (fine[p] - 0.5))
    const s = rgb(c)
    fill([s[0] * tone[0], s[1], s[2] * tone[2]], k)
    const pit = smooth(0.62, 0.8, fine[p]) * pits
    over(joint, pit * 0.5)
    t.h -= pit * 0.18
  }

  // Cobbles: domed stones worn smooth on top, grit and growth between them.
  const cobble = stones(cut.across, cut.jitter, true, base + 71)
  layer('cobble', 0.026, (u, v, p) => {
    const [d, n] = cobble(u + (fine[p] - 0.5) * 0.008, v + (lumps[p] - 0.5) * 0.008)
    const edge = smooth(cut.joint * 0.55, cut.joint * 0.55 + 0.17, d)
    const crown = smooth(0, 0.5, d)
    t.h = edge * (0.62 + 0.3 * crown) + (pick(n + 5) - 0.5) * 0.22 + (fine[p] - 0.5) * 0.12
    face(pal.cobble, n, p, cut.uneven, 0.7)
    // The rim of a stone is darker and dirtier than its crown.
    const k = 0.72 + 0.34 * crown
    t.r *= k; t.g *= k; t.b *= k
    over(joint, (1 - edge) * 0.8)
    t.rough = mix(0.97, 0.86 - cut.gloss * (0.6 + crown), edge) + (lumps[p] - 0.5) * 0.12
    if (faction === 'flame') t.glow = (1 - smooth(0, cut.joint * 0.7, d)) * 0.8
  })

  /** Blocks laid in rows, every other row half a block on. Returns distance to the joint in metres and which block. */
  const course = (u: number, v: number, tile: number, cols: number, rows: number, p: number): [number, number] => {
    const y = v * rows
    const row = Math.floor(y)
    const shift = (row % 2) * 0.5 + (pick(row * 13 + cols) - 0.5) * 0.24
    const x = u * cols + shift
    const col = Math.floor(x)
    const wob = (lumps[p] - 0.5) * 0.02
    const dx = Math.min(fract(x), 1 - fract(x)) * (tile / cols)
    const dy = Math.min(fract(y), 1 - fract(y)) * (tile / rows)
    // Rounded corners.
    const r = 0.035
    const d = dx < r && dy < r ? r - Math.hypot(r - dx, r - dy) : Math.min(dx, dy)
    return [d + wob, row * 31 + wrap(col, cols)]
  }

  // Paving slabs: large, nearly flat, hollowed by feet; some cracked across.
  layer('slab', 0.02, (u, v, p) => {
    const [d, n] = course(u, v, TILE.slab, 2, 4, p)
    const edge = smooth(0.006, 0.03, d)
    const crack = pick(n + 91) > 0.66 ? 1 - smooth(0.004, 0.02, Math.abs(fract(u * 2 + (slow[p] - 0.5) * 0.9 + pick(n)) - 0.5) * 0.7) : 0
    t.h = edge * 0.8 - crack * 0.4 + (pick(n + 5) - 0.5) * 0.25 + (lumps[p] - 0.5) * 0.5 + (fine[p] - 0.5) * 0.1
    face(pal.slab, n + 40, p, cut.uneven * 0.75, 0.5)
    const worn = 0.9 + 0.16 * smooth(0, 0.25, d)
    t.r *= worn; t.g *= worn; t.b *= worn
    over(joint, Math.max((1 - edge) * 0.85, crack * 0.6))
    t.rough = mix(0.95, 0.8 - cut.gloss * 1.4, edge) + (fine[p] - 0.5) * 0.14
    if (faction === 'flame') t.glow = (1 - smooth(0.002, 0.012, d)) * 0.5
  })

  // Kerbstones: long blocks end to end, chipped along the edge. u runs along the kerb, v up over it.
  layer('kerb', 0.02, (u, v, p) => {
    const x = u * 2 + (pick(3) - 0.5) * 0.1
    const col = Math.floor(x) % 2
    const d = Math.min(fract(x), 1 - fract(x))
    const chip = smooth(0.6, 0.78, lumps[p])
    const edge = smooth(0.008, 0.03, d + (fine[p] - 0.5) * 0.012)
    t.h = edge * 0.9 + (lumps[p] - 0.5) * 0.35 + (fine[p] - 0.5) * 0.2 - chip * 0.22 + (pick(col + 9) - 0.5) * 0.2 + v * 0
    face(pal.kerb, col + 80, p, cut.uneven * 0.6, 0.6)
    over(joint, (1 - edge) * 0.7 + chip * 0.12)
    t.rough = 0.86 - cut.gloss * 0.7 + (fine[p] - 0.5) * 0.16
  })

  // Coursed masonry for abutments, spandrels and canal walls.
  const pitch = { stone: 0.9, flame: 0.7, gale: 0.55, tide: 0.4 }[faction]
  layer('wall', 0.05, (u, v, p) => {
    const [d, n] = course(u, v, TILE.wall, 3, 6, p)
    const edge = smooth(0.008, 0.05, d)
    t.h = edge * 0.7 + smooth(0, 0.16, d) * 0.3 * pitch + (lumps[p] - 0.5) * pitch * 0.9 + (fine[p] - 0.5) * 0.2 + (pick(n + 5) - 0.5) * 0.35
    face(pal.wall, n + 120, p, cut.uneven, 0.8)
    // Water has run down it.
    const run = smooth(0.45, 0.75, slow[(p % size) + Math.floor(((p / size) | 0) * 0.12) * size])
    t.r *= 1 - run * 0.16; t.g *= 1 - run * 0.14; t.b *= 1 - run * 0.14
    over(joint, (1 - edge) * 0.62)
    t.rough = 0.92 - cut.gloss * 0.8 * edge + (fine[p] - 0.5) * 0.1
    if (faction === 'flame') t.glow = (1 - smooth(0.004, 0.02, d)) * 0.35
  })

  // Dressed stone: tooled faces, no joints; blocks show by their own edges.
  layer('trim', 0.012, (u, v, p) => {
    const tool = 0.5 + 0.5 * Math.sin((u * 46 + v * 11 + (slow[p] - 0.5) * 2) * Math.PI * 2)
    t.h = tool * 0.28 * (0.4 + lumps[p]) + (lumps[p] - 0.5) * 1 + (fine[p] - 0.5) * 0.6
    face(pal.trim, 7, p, 0.12, 0.75)
    t.rough = 0.84 - cut.gloss * 1.1 + (fine[p] - 0.5) * 0.18
  })

  // Living rock in beds; basalt for Flame stands in columns instead.
  const upright = faction === 'flame'
  layer('rock', upright ? 0.22 : 0.42, (u, v, p) => {
    const bed = upright ? u * 9 + (slow[p] - 0.5) * 1.1 : v * 7 + (slow[p] - 0.5) * 2.2 + (lumps[p] - 0.5) * 1.5
    const f = fract(bed)
    const n = Math.floor(wrap(bed, upright ? 9 : 7))
    // Beds break off as ledges: they stand out, then fall back under the next one, and die away along their length.
    const strong = smooth(0.3, 0.7, lumps[p] * 0.5 + slow[wrap(p + n * 977, size * size)] * 0.5)
    const seam = upright ? smooth(0, 0.12, Math.min(f, 1 - f)) : 1 - (1 - smooth(0, 0.3, f)) * strong
    t.h = (upright ? seam * 0.35 : (1 - f) * smooth(0, 0.16, f) * 0.4 * strong) + pick(n + 200) * 0.12 + lumps[p] * 0.7 + (fine[p] - 0.5) * 0.14
    fill(rgb(pal.rock), (0.66 + 0.5 * lumps[p] + 0.16 * pick(n + 230) + 0.2 * (fine[p] - 0.5)) * (upright ? 0.66 + 0.34 * seam : 0.8 + 0.2 * seam))
    over(rgb(pal.settle), smooth(0.58, 0.8, slow[p]) * 0.3)
    t.rough = 0.95 - cut.gloss * 0.5
    if (upright) t.glow = (1 - seam) * smooth(0.5, 0.75, lumps[p]) * 0.5
  })

  layer('metal', 0.004, (u, v, p) => {
    const dent = lumps[p]
    const stain = smooth(0.52, 0.74, slow[p])
    t.h = dent + (fine[p] - 0.5) * 0.7 + (u + v) * 0
    fill(rgb(pal.metal), 0.76 + 0.44 * dent)
    over(faction === 'gale' ? [92, 142, 122] : [104, 66, 42], stain * 0.45)
    t.rough = 0.42 + 0.34 * stain + (fine[p] - 0.5) * 0.18
  })

  // Boards along u.
  layer('timber', 0.02, (u, v, p) => {
    const y = v * 6
    const n = Math.floor(y)
    const f = fract(y)
    const edge = smooth(0, 0.08, Math.min(f, 1 - f))
    const grain = 0.5 + 0.5 * Math.sin((y * 5 + slow[p] * 9 + Math.sin(u * Math.PI * 2 + n) * 0.7) * Math.PI * 2)
    t.h = edge + grain * 0.14
    fill(rgb(pal.timber), (0.72 + 0.26 * pick(n + 300) + 0.2 * grain * lumps[p]) * (0.4 + 0.6 * edge))
    t.rough = 0.84
  })

  // The medallion: wedges of slab round the middle, the faction's inlay let into them.
  layer('medallion', 0.03, (u, v, p) => {
    const x = u * 2 - 1
    const y = v * 2 - 1
    const r = Math.hypot(x, y)
    const ring = r < 0.24 ? 0 : r < 0.46 ? 1 : r < 0.68 ? 2 : r < 0.9 ? 3 : 4
    const lines = [0, 0.24, 0.46, 0.68, 0.9, 2]
    const count = [1, 8, 12, 16, 24][ring]
    const a = (Math.atan2(y, x) / (Math.PI * 2) + 0.5 + ring * 0.03) * count
    const d = Math.min(ring ? r - lines[ring] : 1, lines[ring + 1] - r, count > 1 ? (Math.min(fract(a), 1 - fract(a)) / count) * Math.PI * 2 * r : 1)
    const edge = smooth(0.002, 0.012, d)
    t.h = edge * 0.6 + (lumps[p] - 0.5) * 0.3 + (fine[p] - 0.5) * 0.1
    face(ring % 2 ? pal.slab : pal.trim, ring * 40 + Math.floor(a), p, cut.uneven * 0.5, 0.3)
    over(joint, (1 - edge) * 0.8)
    const k = medallionInlay(faction, x, y)
    over(rgb(pal.inlay), k * (0.72 + 0.28 * fine[p]))
    t.h -= k * 0.12
    t.rough = mix(0.8 - cut.gloss, 0.42, k) + (fine[p] - 0.5) * 0.12
    t.glow = faction === 'flame' ? k * 0.55 : 0
  })

  // What lies in the channels: running water, a cooling crust over magma, or cloud.
  const crust = stones(5, 0.95, true, base + 97)
  const chips = stones(17, 0.95, true, base + 101)
  layer('fluid', gap.level < -9 ? 0.5 : faction === 'flame' ? 0.3 : 0.09, (u, v, p) => {
    const deep = rgb(pal.fluidDeep)
    if (faction === 'flame') {
      // Plates of crust: broad cracks between them, open in some places and nearly shut in others, fine ones across them.
      const wx = (lumps[p] - 0.5) * 0.16
      const wy = (slow[p] - 0.5) * 0.16
      const plate = crust(u + wx, v + wy)[0]
      const chip = chips(u + wx * 0.7, v + wy * 0.7)[0]
      const wide = 0.02 + 0.2 * smooth(0.42, 0.7, slow[p] * 0.55 + lumps[p] * 0.45)
      const k = smooth(wide * 0.15, wide + 0.05, plate + (fine[p] - 0.5) * 0.07)
      const fineCrack = (1 - smooth(0, 0.09, chip)) * smooth(0.45, 0.75, 1 - plate * 1.6 + (lumps[p] - 0.5))
      t.h = k * (0.6 + 0.5 * lumps[p]) + smooth(0, 0.3, chip) * 0.25 + fine[p] * 0.15
      fill(deep, 0.6 + 0.9 * lumps[p])
      over(rgb(pal.fluidLight), 0.35 * fine[p] + 0.3 * (1 - k))
      t.glow = Math.min(1, (1 - k) ** 1.7 + fineCrack * 0.28)
      t.rough = mix(0.5, 0.95, k)
      return
    }
    const k = smooth(0.3, 0.72, lumps[p] * 0.6 + slow[p] * 0.4)
    fill(deep, 1)
    over(rgb(pal.fluidLight), k * (faction === 'gale' ? 1 : 0.34))
    t.h = lumps[p] * 0.7 + fine[p] * 0.3
    t.rough = faction === 'gale' ? 1 : 0.1
  })

  // A lamp's pane or coal: bright in the middle.
  layer('glow', 0.02, (u, v, p) => {
    const g = rgb(pal.glow)
    t.h = lumps[p]
    fill([g[0] * 0.75 + 40, g[1] * 0.75 + 40, g[2] * 0.75 + 40], 0.7 + 0.3 * lumps[p])
    t.rough = 0.35
    t.glow = 0.55 + 0.45 * lumps[p] + (u + v) * 0
  })
  return { size, colour, detail }
}
