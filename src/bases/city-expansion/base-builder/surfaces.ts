// Every surface of the custom base, painted here from the faction and the seed: one array texture for colour and
// roughness, one for the bump, the shade in the joints and the metal. One material wears them all (material.ts), so a
// whole city is a handful of draw calls. Pure number work: runs in node.
import { clamp, makeRng, type FactionId } from '../../core/index.ts'

export const SURFACES = [
  'masonry', 'dressed', 'plaster', 'timber', 'roof', 'metal', 'cloth', 'burlap', 'paver', 'ground', 'leaf', 'water', 'glow',
] as const
export type Surface = (typeof SURFACES)[number]
export const surfaceIndex = (s: Surface): number => SURFACES.indexOf(s)

/** Metres one repeat of each surface covers. */
export const TILE_METRES: Readonly<Record<Surface, number>> = {
  masonry: 2.4, dressed: 2, plaster: 3, timber: 1.2, roof: 2, metal: 1, cloth: 1, burlap: 0.8, paver: 3, ground: 5, leaf: 0.8, water: 3, glow: 1,
}

type Rgb = readonly [number, number, number]

/** What a faction's surfaces are made of. Colours are sRGB, 0-255. */
interface Look {
  /** blocks: coursed squared stone; columns: upright basalt; render: smoothed stone; ashlar: large fine blocks. */
  masonry: 'blocks' | 'columns' | 'render' | 'ashlar'
  stone: Rgb
  stoneAlt: Rgb
  joint: Rgb
  dressed: Rgb
  plaster: Rgb
  timber: Rgb
  /** slate: flat slabs; tile: rolled clay tiles; shingle: split wood; scale: rounded tiles. */
  roof: 'slate' | 'tile' | 'shingle' | 'scale'
  roofColor: Rgb
  roofShine: number
  metal: Rgb
  cloth: Rgb
  paver: Rgb
  ground: Rgb
  groundAlt: Rgb
  leaf: Rgb
  water: Rgb
}

export const LOOKS: Readonly<Record<FactionId, Look>> = {
  stone: {
    masonry: 'blocks', stone: [134, 132, 120], stoneAlt: [108, 112, 104], joint: [70, 72, 60], dressed: [122, 126, 120], plaster: [196, 182, 150],
    timber: [92, 66, 44], roof: 'slate', roofColor: [66, 82, 76], roofShine: 0.62, metal: [96, 92, 84], cloth: [62, 104, 56],
    paver: [124, 120, 106], ground: [112, 98, 72], groundAlt: [86, 92, 58], leaf: [76, 94, 50], water: [38, 84, 78],
  },
  flame: {
    masonry: 'columns', stone: [74, 68, 68], stoneAlt: [56, 52, 55], joint: [26, 22, 22], dressed: [92, 82, 80], plaster: [176, 136, 104],
    timber: [66, 38, 28], roof: 'tile', roofColor: [112, 50, 38], roofShine: 0.42, metal: [74, 66, 62], cloth: [142, 40, 36],
    paver: [84, 78, 76], ground: [88, 76, 68], groundAlt: [62, 54, 50], leaf: [138, 70, 42], water: [44, 62, 66],
  },
  gale: {
    masonry: 'render', stone: [206, 200, 184], stoneAlt: [190, 184, 170], joint: [146, 140, 126], dressed: [186, 188, 184], plaster: [222, 216, 200],
    timber: [148, 116, 80], roof: 'shingle', roofColor: [132, 118, 98], roofShine: 0.85, metal: [150, 140, 112], cloth: [190, 146, 72],
    paver: [186, 180, 164], ground: [126, 136, 82], groundAlt: [150, 142, 98], leaf: [122, 148, 70], water: [78, 128, 138],
  },
  tide: {
    masonry: 'ashlar', stone: [196, 208, 212], stoneAlt: [178, 194, 202], joint: [122, 142, 152], dressed: [214, 224, 228], plaster: [218, 222, 220],
    timber: [98, 88, 78], roof: 'scale', roofColor: [52, 84, 108], roofShine: 0.36, metal: [132, 146, 152], cloth: [44, 92, 138],
    paver: [172, 184, 188], ground: [158, 154, 136], groundAlt: [120, 136, 118], leaf: [68, 100, 74], water: [30, 98, 128],
  },
}

export interface SurfaceMaps {
  size: number
  layers: number
  /** Colour (sRGB), and roughness in the fourth. */
  color: Uint8Array
  /** Bump direction across and up, the shade in the joints, and metal. */
  relief: Uint8Array
}

/** One point of a surface. `h` is height in metres; the rest 0-1 or sRGB 0-255. */
interface Spot {
  r: number; g: number; b: number
  rough: number; h: number; ao: number
}

const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const mix = (a: number, b: number, t: number): number => a + (b - a) * t

class Painter {
  private readonly table = new Float32Array(4096)
  constructor(seed: number) {
    const rng = makeRng(seed)
    for (let i = 0; i < 4096; i++) this.table[i] = rng()
  }
  /** A fixed random number for a whole-numbered place. */
  cell(x: number, y: number, salt = 0): number {
    return this.table[(Math.imul(x, 73) ^ Math.imul(y, 419) ^ Math.imul(salt + 1, 1031)) & 4095]
  }
  /** Soft noise that repeats every `n` steps; u and v run 0-1 over the tile. */
  noise(u: number, v: number, nx: number, ny = nx, salt = 0): number {
    const x = u * nx
    const y = v * ny
    const x0 = Math.floor(x)
    const y0 = Math.floor(y)
    const fx = x - x0
    const fy = y - y0
    const sx = fx * fx * (3 - 2 * fx)
    const sy = fy * fy * (3 - 2 * fy)
    const xa = ((x0 % nx) + nx) % nx
    const ya = ((y0 % ny) + ny) % ny
    const xb = (xa + 1) % nx
    const yb = (ya + 1) % ny
    const top = mix(this.cell(xa, ya, salt), this.cell(xb, ya, salt), sx)
    return mix(top, mix(this.cell(xa, yb, salt), this.cell(xb, yb, salt), sx), sy)
  }
  /** Three sizes of it at once, about 0-1. */
  rough(u: number, v: number, n: number, salt = 0): number {
    return this.noise(u, v, n, n, salt) * 0.55 + this.noise(u, v, n * 2, n * 2, salt + 1) * 0.29 + this.noise(u, v, n * 4, n * 4, salt + 2) * 0.16
  }
}

/** Distance in metres to the nearest edge of a block laid in rows, and which block it is. */
function courses(p: Painter, u: number, v: number, across: number, rows: number, metres: number, stagger: number, jitter: number): { edge: number; id: number; id2: number } {
  const row = Math.floor(v * rows)
  const x = u * across + (row % 2) * stagger
  let col = Math.floor(x)
  const wrap = (c: number): number => ((c % across) + across) % across
  const cut = (c: number): number => c + (p.cell(wrap(c), row, 5) - 0.5) * jitter
  if (x < cut(col)) col--
  else if (x >= cut(col + 1)) col++
  const dx = Math.min(x - cut(col), cut(col + 1) - x) * (metres / across)
  const fy = v * rows - row
  const dy = Math.min(fy, 1 - fy) * (metres / rows)
  return { edge: Math.min(dx, dy), id: p.cell(wrap(col), row, 9), id2: p.cell(wrap(col), row, 13) }
}

function shade(s: Spot, c: Rgb, k: number): void {
  s.r = c[0] * k
  s.g = c[1] * k
  s.b = c[2] * k
}
function toward(s: Spot, c: Rgb, t: number): void {
  s.r = mix(s.r, c[0], t)
  s.g = mix(s.g, c[1], t)
  s.b = mix(s.b, c[2], t)
}

/** Blocks with worn edges, stains and dirt in the joints. */
function blocks(s: Spot, p: Painter, l: Look, u: number, v: number, a: { across: number; rows: number; metres: number; joint: number; deep: number; jitter: number; base: Rgb; alt: Rgb }): void {
  const c = courses(p, u, v, a.across, a.rows, a.metres, 0.5, a.jitter)
  const grain = p.rough(u, v, 16, 20)
  const stain = p.noise(u, v, 5, 5, 40)
  const face = smooth(a.joint * 0.4, a.joint * 1.6, c.edge + (grain - 0.5) * a.joint * 0.9)
  shade(s, a.base, 0.86 + c.id * 0.24 + (grain - 0.5) * 0.26)
  toward(s, a.alt, c.id2 * 0.55)
  toward(s, l.joint, smooth(0.55, 0.9, stain) * 0.28)
  toward(s, l.joint, (1 - face) * 0.85)
  s.h = face * a.deep * (0.75 + c.id2 * 0.35) + (grain - 0.5) * a.deep * 0.45
  s.ao = 0.45 + 0.55 * face
  s.rough = 0.8 + (grain - 0.5) * 0.2 + (1 - face) * 0.12
}

const PAINT: Readonly<Record<Surface, (s: Spot, p: Painter, l: Look, u: number, v: number) => void>> = {
  masonry(s, p, l, u, v) {
    if (l.masonry === 'columns') {
      // Six-sided columns of uneven height stand side by side, cracked across.
      const c = courses(p, v, u, 2, 8, 2.4, 0.5, 0.7)
      const fx = (u * 8) % 1
      const round = Math.sin(fx * Math.PI)
      const grain = p.rough(u, v, 18, 20)
      const gap = smooth(0.05, 0.3, round) * smooth(0.004, 0.02, c.edge)
      shade(s, l.stone, 0.8 + c.id * 0.32 + (grain - 0.5) * 0.35)
      toward(s, l.stoneAlt, c.id2 * 0.6)
      toward(s, l.joint, (1 - gap) * 0.9)
      s.h = Math.min(1, round * 1.35) * 0.045 + c.id * 0.012 + (grain - 0.5) * 0.012
      s.ao = 0.35 + 0.65 * gap
      s.rough = 0.72 + (grain - 0.5) * 0.25
    } else if (l.masonry === 'render') {
      // Lime render over rubble: it has come away in places and shows the stones.
      const wear = smooth(0.6, 0.74, p.rough(u, v, 3, 60)) * 0.6
      blocks(s, p, l, u, v, { across: 6, rows: 10, metres: 2.4, joint: 0.02, deep: 0.02, jitter: 0.5, base: l.stoneAlt, alt: l.joint })
      const g = p.rough(u, v, 14, 24)
      const k = 0.93 + (g - 0.5) * 0.16
      toward(s, [l.stone[0] * k, l.stone[1] * k, l.stone[2] * k], 1 - wear)
      s.h = mix(0.03 + (g - 0.5) * 0.008, s.h, wear)
      s.ao = mix(0.97, s.ao, wear)
      s.rough = 0.9
    } else if (l.masonry === 'ashlar') {
      blocks(s, p, l, u, v, { across: 3, rows: 5, metres: 2.4, joint: 0.009, deep: 0.012, jitter: 0.25, base: l.stone, alt: l.stoneAlt })
      s.rough = 0.52 + p.noise(u, v, 12, 12, 3) * 0.2
    } else {
      blocks(s, p, l, u, v, { across: 4, rows: 6, metres: 2.4, joint: 0.02, deep: 0.034, jitter: 0.5, base: l.stone, alt: l.stoneAlt })
      toward(s, [92, 106, 58], smooth(0.6, 0.85, p.rough(u, v, 7, 70)) * (1.1 - s.ao) * 1.2)
    }
  },
  dressed(s, p, l, u, v) {
    const grain = p.rough(u, v, 26, 20)
    const chisel = p.noise(u, v, 90, 12, 8)
    const stain = p.rough(u, v, 4, 44)
    shade(s, l.dressed, 0.86 + (grain - 0.5) * 0.2 + (stain - 0.5) * 0.3 + (chisel - 0.5) * 0.08)
    s.h = grain * 0.006 + chisel * 0.004
    s.ao = 0.9 + stain * 0.1
    s.rough = 0.7 + (grain - 0.5) * 0.24
  },
  plaster(s, p, l, u, v) {
    const g = p.rough(u, v, 9, 20)
    const fine = p.noise(u, v, 64, 64, 4)
    const streak = p.noise(u, v, 22, 3, 6)
    // Cracks run where two slow noises meet.
    const crack = 1 - smooth(0, 0.014, Math.abs(p.rough(u, v, 5, 80) - 0.52))
    const some = smooth(0.5, 0.7, p.noise(u, v, 3, 3, 90))
    shade(s, l.plaster, 0.92 + (g - 0.5) * 0.18 - smooth(0.6, 1, streak) * 0.1 + (fine - 0.5) * 0.05)
    toward(s, [70, 58, 46], crack * some * 0.6)
    s.h = g * 0.01 + fine * 0.0016 - crack * some * 0.005
    s.ao = 1 - crack * some * 0.4
    s.rough = 0.9
  },
  timber(s, p, l, u, v) {
    // The grain runs along u. Four boards to a tile.
    const board = Math.floor(v * 4)
    const fv = v * 4 - board
    const id = p.cell(board, 3, 2)
    const wave = p.noise(u, v, 4, 8, 11) * 0.35
    const ring = Math.sin((fv * 5 + wave * 6 + id * 7) * Math.PI * 2) * 0.5 + 0.5
    const fibre = p.noise(u, v, 6, 128, 7)
    const seam = smooth(0, 0.05, Math.min(fv, 1 - fv))
    shade(s, l.timber, (0.74 + id * 0.3 + (fibre - 0.5) * 0.42 + ring * 0.14) * (0.45 + 0.55 * seam))
    s.h = seam * 0.008 + fibre * 0.0035 + ring * 0.0012
    s.ao = 0.55 + 0.45 * seam
    s.rough = 0.76 + (fibre - 0.5) * 0.2
  },
  roof(s, p, l, u, v) {
    const rows = l.roof === 'tile' ? 5 : 7
    const across = l.roof === 'tile' ? 8 : l.roof === 'scale' ? 10 : 7
    const grain = p.rough(u, v, 20, 20)
    const row = Math.floor(v * rows)
    const fy = v * rows - row
    const x = u * across + (l.roof === 'tile' ? 0 : (row % 2) * 0.5)
    const col = ((Math.floor(x) % across) + across) % across
    const fx = x - Math.floor(x)
    const id = p.cell(col, row, 17)
    const side = Math.min(fx, 1 - fx)
    // Every row lies over the one below: high at its lower edge, sinking under the next.
    let lap = 1 - fy
    let open = smooth(0.0, 0.05, side) * smooth(0, 0.09, fy)
    let bulge = 0
    if (l.roof === 'tile') {
      bulge = Math.sin(fx * Math.PI) ** 0.7 * 0.05
      open = smooth(0, 0.14, side) * smooth(0, 0.08, fy)
    } else if (l.roof === 'scale') {
      const lip = 0.34 * (1 - Math.sqrt(Math.max(0, 1 - (2 * fx - 1) ** 2)))
      open = smooth(0, 0.08, fy - lip)
      if (fy < lip) lap = 0
    }
    shade(s, l.roofColor, (0.76 + id * 0.44 + (grain - 0.5) * 0.3) * (0.5 + 0.5 * open))
    if (l.roof === 'slate') toward(s, [104, 118, 62], smooth(0.62, 0.84, p.rough(u, v, 6, 71)) * 0.5)
    if (l.roof === 'shingle') toward(s, [176, 168, 150], p.noise(u, v, 96, 5, 6) * 0.35)
    s.h = lap * 0.03 + bulge + id * 0.005 + (grain - 0.5) * 0.004
    s.ao = 0.5 + 0.5 * open
    s.rough = l.roofShine + (grain - 0.5) * 0.24
  },
  metal(s, p, l, u, v) {
    const g = p.rough(u, v, 10, 20)
    const rust = smooth(0.56, 0.78, p.rough(u, v, 6, 50))
    const beat = p.noise(u, v, 18, 18, 9)
    shade(s, l.metal, 0.86 + (g - 0.5) * 0.4)
    toward(s, [104, 62, 38], rust * 0.5)
    s.h = beat * 0.005 + rust * 0.002
    s.ao = 1
    s.rough = 0.42 + (g - 0.5) * 0.3 + rust * 0.36
  },
  cloth(s, p, l, u, v) {
    const warp = Math.sin(u * Math.PI * 2 * 48)
    const weft = Math.sin(v * Math.PI * 2 * 48)
    const g = p.rough(u, v, 6, 20)
    shade(s, l.cloth, 0.86 + warp * weft * 0.1 + (g - 0.5) * 0.3)
    s.h = warp * weft * 0.0012 + g * 0.012
    s.ao = 1
    s.rough = 0.94
  },
  burlap(s, p, _l, u, v) {
    const warp = Math.sin(u * Math.PI * 2 * 26)
    const weft = Math.sin(v * Math.PI * 2 * 26)
    const g = p.rough(u, v, 8, 20)
    shade(s, [186, 158, 106], 0.82 + warp * weft * 0.14 + (g - 0.5) * 0.36)
    s.h = warp * weft * 0.0022 + g * 0.014
    s.ao = 0.9 + warp * weft * 0.1
    s.rough = 0.96
  },
  paver(s, p, l, u, v) {
    blocks(s, p, l, u, v, { across: 4, rows: 6, metres: 3, joint: 0.022, deep: 0.02, jitter: 0.6, base: l.paver, alt: l.stoneAlt })
    toward(s, l.ground, (1 - s.ao) * 0.6)
  },
  ground(s, p, l, u, v) {
    const g = p.rough(u, v, 12, 20)
    const patch = smooth(0.42, 0.62, p.rough(u, v, 4, 33))
    const fine = p.noise(u, v, 120, 120, 3)
    const pebble = smooth(0.8, 0.94, p.noise(u, v, 56, 56, 5))
    shade(s, l.ground, 0.82 + (g - 0.5) * 0.4 + (fine - 0.5) * 0.24)
    const k = 0.8 + fine * 0.36
    toward(s, [l.groundAlt[0] * k, l.groundAlt[1] * k, l.groundAlt[2] * k], patch * 0.85)
    toward(s, l.paver, pebble * (1 - patch) * 0.6)
    s.h = g * 0.05 + fine * 0.012 + pebble * 0.016
    s.ao = 0.8 + g * 0.2
    s.rough = 0.95
  },
  leaf(s, p, l, u, v) {
    // Leaves lie over one another: the nearest of nine scattered ovals wins.
    const n = 9
    let best = 9
    let id = 0
    const cx = Math.floor(u * n)
    const cy = Math.floor(v * n)
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const a = (cx + i + n) % n
        const b = (cy + j + n) % n
        const dx = u * n - (cx + i + p.cell(a, b, 1))
        const dy = v * n - (cy + j + p.cell(a, b, 2))
        const t = p.cell(a, b, 3) * Math.PI
        const along = dx * Math.cos(t) + dy * Math.sin(t)
        const over = dy * Math.cos(t) - dx * Math.sin(t)
        const dist = Math.hypot(along * 0.8, over * 1.7)
        if (dist < best) {
          best = dist
          id = p.cell(a, b, 4)
        }
      }
    }
    const top = 1 - smooth(0.2, 0.75, best)
    shade(s, l.leaf, 0.6 + top * 0.3 + id * 0.36)
    s.h = top * 0.05 + id * 0.02
    s.ao = 0.62 + 0.38 * top
    s.rough = 0.72
  },
  water(s, p, l, u, v) {
    const g = p.rough(u, v, 7, 20)
    shade(s, l.water, 0.8 + g * 0.4)
    s.h = g * 0.05
    s.ao = 1
    s.rough = 0.08
  },
  glow(s) {
    s.r = s.g = s.b = 255
    s.h = 0
    s.ao = 1
    s.rough = 0.6
  },
}

/** Paints all of them. The same faction, seed and size always give the same bytes. */
export function paintSurfaces(faction: FactionId, seed: number, size = 256): SurfaceMaps {
  const base = LOOKS[faction]
  // The seed also shifts the plaster, roofs and cloth a little, so two bases of one faction differ in tone.
  const rng = makeRng(seed ^ 0x51ed)
  const shift = (c: Rgb, by: number): Rgb => {
    const k = 1 + (rng() - 0.5) * by
    const warm = (rng() - 0.5) * by * 0.5
    return [c[0] * (k + warm), c[1] * k, c[2] * (k - warm)]
  }
  const look: Look = {
    ...base, stone: shift(base.stone, 0.1), plaster: shift(base.plaster, 0.12), roofColor: shift(base.roofColor, 0.24),
    timber: shift(base.timber, 0.24), cloth: shift(base.cloth, 0.16),
  }
  const n = size * size
  const color = new Uint8Array(n * 4 * SURFACES.length)
  const relief = new Uint8Array(n * 4 * SURFACES.length)
  const height = new Float32Array(n)
  const s: Spot = { r: 0, g: 0, b: 0, rough: 0, h: 0, ao: 1 }
  const byte = (v: number): number => clamp(Math.round(v), 0, 255)
  SURFACES.forEach((name, layer) => {
    const p = new Painter((seed ^ Math.imul(layer + 1, 0x9e3779b1)) >>> 0)
    const paint = PAINT[name]
    const at = layer * n * 4
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x
        const o = at + i * 4
        paint(s, p, look, (x + 0.5) / size, (y + 0.5) / size)
        height[i] = s.h
        color[o] = byte(s.r)
        color[o + 1] = byte(s.g)
        color[o + 2] = byte(s.b)
        color[o + 3] = byte(clamp(s.rough, 0.04, 1) * 255)
        relief[o + 2] = byte(s.ao * 255)
        relief[o + 3] = name === 'metal' ? 200 : 0
      }
    }
    // Slope from the heights, round the tile's edge and on.
    const k = size / TILE_METRES[name] / 2
    for (let y = 0; y < size; y++) {
      const up = ((y + 1) % size) * size
      const down = ((y + size - 1) % size) * size
      for (let x = 0; x < size; x++) {
        const row = y * size
        const nx = (height[row + ((x + size - 1) % size)] - height[row + ((x + 1) % size)]) * k
        const ny = (height[down + x] - height[up + x]) * k
        const len = Math.hypot(nx, ny, 1)
        const o = at + (row + x) * 4
        relief[o] = byte((nx / len) * 127.5 + 127.5)
        relief[o + 1] = byte((ny / len) * 127.5 + 127.5)
      }
    }
  })
  return { size, layers: SURFACES.length, color, relief }
}
