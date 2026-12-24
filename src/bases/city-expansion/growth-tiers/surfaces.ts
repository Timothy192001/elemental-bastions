// The city's surfaces, painted in code: one tile per surface, all in two texture arrays (colour with cut-out, and
// normal / roughness / glow), so a whole city is drawn with one material. Pure bytes: no canvas needed.
import { makeRng, type FactionId } from '../../core/index.ts'

export const SURFACE = {
  wall: 0, plaster: 1, roof: 2, wood: 3, pave: 4, ground: 5, trim: 6, window: 7, leaf: 8, cloth: 9, glow: 10, iron: 11,
} as const
export type Surface = keyof typeof SURFACE
export const SURFACE_COUNT = Object.keys(SURFACE).length

/** Metres one tile covers. */
export const TILE: Readonly<Record<Surface, number>> = {
  wall: 4, plaster: 5, roof: 3, wood: 2.4, pave: 5, ground: 7, trim: 1.5, window: 1, leaf: 1, cloth: 0.8, glow: 2, iron: 1.2,
}

type Rgb = readonly [number, number, number]
const hex = (c: number): Rgb => [(c >> 16) & 255, (c >> 8) & 255, c & 255]

export interface CityPalette {
  wall: number
  wallJoint: number
  plaster: number
  roof: number
  wood: number
  pave: number
  paveJoint: number
  ground: number
  groundPatch: number
  trim: number
  leaf: number
  cloth: number
  glow: number
  water: number
}

/** Muted, weathered colours; the faction's own colour is kept for roofs, cloth and glow. */
export const CITY_PALETTES: Readonly<Record<FactionId, Readonly<CityPalette>>> = {
  stone: {
    wall: 0x8c8878, wallJoint: 0x4d5140, plaster: 0xc2b493, roof: 0x4c5b50, wood: 0x5f4630, pave: 0x8f897a, paveJoint: 0x545a3f,
    ground: 0x776a4e, groundPatch: 0x667040, trim: 0x8a7a4e, leaf: 0x55783a, cloth: 0x3c7a34, glow: 0xffc979, water: 0x2f5a50,
  },
  flame: {
    wall: 0x716560, wallJoint: 0x352d2b, plaster: 0xa8806a, roof: 0x7c3b2f, wood: 0x43291f, pave: 0x6b605a, paveJoint: 0x332b28,
    ground: 0x5d4c42, groundPatch: 0x42383a, trim: 0xa36a35, leaf: 0xa8552a, cloth: 0xa8262a, glow: 0xff8a3a, water: 0x8a2c10,
  },
  gale: {
    wall: 0xc4bdab, wallJoint: 0x857f70, plaster: 0xded8c8, roof: 0x5f7686, wood: 0x7b6448, pave: 0xb8b09d, paveJoint: 0x7b8060,
    ground: 0x928a66, groundPatch: 0x7d8a54, trim: 0xc09a58, leaf: 0x83994c, cloth: 0xd59a3c, glow: 0xffdca0, water: 0x4d7f88,
  },
  tide: {
    wall: 0xb3bfc4, wallJoint: 0x66797f, plaster: 0xd9dfde, roof: 0x2c5573, wood: 0x5c5148, pave: 0x9caab0, paveJoint: 0x5b7276,
    ground: 0x85886f, groundPatch: 0x64785a, trim: 0xa3c4cb, leaf: 0x4f7f62, cloth: 0x1f6aa8, glow: 0xffd9a2, water: 0x1c6277,
  },
}

/** How big a faction's stones are cut: courses and stones a tile, and how rough they are left. */
const MASONRY: Readonly<Record<FactionId, Readonly<{ rows: number; cols: number; joint: number; rough: number; uneven: number }>>> = {
  stone: { rows: 5, cols: 3, joint: 0.05, rough: 1, uneven: 0.36 },
  flame: { rows: 4, cols: 8, joint: 0.045, rough: 0.9, uneven: 0.3 },
  gale: { rows: 9, cols: 5, joint: 0.03, rough: 0.45, uneven: 0.2 },
  tide: { rows: 7, cols: 4, joint: 0.022, rough: 0.35, uneven: 0.14 },
}

export interface SurfaceTiles {
  size: number
  layers: number
  /** sRGB colour and cut-out. */
  colour: Uint8Array<ArrayBuffer>
  /** Normal x and y, roughness, glow. */
  detail: Uint8Array<ArrayBuffer>
}

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const mix = (a: number, b: number, t: number): number => a + (b - a) * t

/** Repeating noise in 0..1, `base` lumps across the tile and `octaves` finer ones. */
function noiseTile(size: number, base: number, octaves: number, seed: number): Float32Array {
  const out = new Float32Array(size * size)
  const rnd = makeRng(seed)
  let weight = 0
  for (let o = 0, n = base, k = 1; o < octaves && n <= size; o++, n *= 2, k *= 0.5) {
    const grid = Float32Array.from({ length: n * n }, () => rnd())
    weight += k
    for (let j = 0; j < size; j++) {
      const v = (j / size) * n
      const v0 = Math.floor(v)
      const fv = smooth(0, 1, v - v0)
      const r0 = v0 * n
      const r1 = ((v0 + 1) % n) * n
      for (let i = 0; i < size; i++) {
        const u = (i / size) * n
        const u0 = Math.floor(u)
        const u1 = (u0 + 1) % n
        const fu = smooth(0, 1, u - u0)
        out[j * size + i] += k * mix(mix(grid[r0 + u0], grid[r0 + u1], fu), mix(grid[r1 + u0], grid[r1 + u1], fu), fv)
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] /= weight
  return out
}

/** What a surface is at one point of its tile. */
interface Texel {
  h: number
  r: number
  g: number
  b: number
  rough: number
  glow: number
  alpha: number
}

/** Courses of stone with uneven widths: how far a point is from the nearest joint, and a number for its stone. */
function courses(u: number, v: number, rows: number, cols: number, rnds: Float32Array): { edge: number; id: number } {
  const y = v * rows
  const row = Math.floor(y) % rows
  const shift = rnds[row] + (row % 2) * 0.5
  const x = (u * cols + shift) % cols
  const line = (c: number): number => c + (rnds[(row * 31 + (((c % cols) + cols) % cols) * 7 + 40) % rnds.length] - 0.5) * 0.44
  let c = Math.floor(x)
  if (x < line(c)) c--
  else if (x >= line(c + 1)) c++
  const wide = Math.min(x - line(c), line(c + 1) - x) / cols
  const high = Math.min(y - Math.floor(y), 1 - (y - Math.floor(y))) / rows
  return { edge: Math.min(wide, high), id: (row * 53 + (((c % cols) + cols) % cols) * 17 + 5) % rnds.length }
}

export function paintSurfaces(faction: FactionId, size: number): SurfaceTiles {
  const pal = CITY_PALETTES[faction]
  const colour = new Uint8Array(size * size * SURFACE_COUNT * 4)
  const detail = new Uint8Array(size * size * SURFACE_COUNT * 4)
  const lumps = noiseTile(size, 4, 6, 11)
  const fine = noiseTile(size, 32, 3, 23)
  const blots = noiseTile(size, 3, 3, 37)
  const rnds = Float32Array.from({ length: 211 }, makeRng(91))
  const mask = size - 1
  const at = (n: Float32Array, i: number, j: number): number => n[(j & mask) * size + (i & mask)]
  const heights = new Float32Array(size * size)
  const t: Texel = { h: 0, r: 0, g: 0, b: 0, rough: 1, glow: 0, alpha: 1 }
  const shade = (c: Rgb, k: number): void => {
    t.r = c[0] * k
    t.g = c[1] * k
    t.b = c[2] * k
  }
  const toward = (c: Rgb, k: number): void => {
    t.r = mix(t.r, c[0], k)
    t.g = mix(t.g, c[1], k)
    t.b = mix(t.b, c[2], k)
  }

  const layer = (surface: Surface, relief: number, paint: (u: number, v: number, i: number, j: number) => void): void => {
    const base = SURFACE[surface] * size * size * 4
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        t.glow = 0
        t.alpha = 1
        paint(i / size, j / size, i, j)
        const p = j * size + i
        heights[p] = t.h
        const q = base + p * 4
        colour[q] = Math.min(255, Math.max(0, t.r))
        colour[q + 1] = Math.min(255, Math.max(0, t.g))
        colour[q + 2] = Math.min(255, Math.max(0, t.b))
        colour[q + 3] = Math.min(255, Math.max(0, t.alpha * 255))
        detail[q + 2] = Math.min(255, Math.max(8, t.rough * 255))
        detail[q + 3] = Math.min(255, Math.max(0, t.glow * 255))
      }
    }
    // `relief` is how many metres a height of 1 stands out.
    const k = (relief * size) / (2 * TILE[surface])
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        const nx = -(at(heights, i + 1, j) - at(heights, i - 1, j)) * k
        const ny = -(at(heights, i, j + 1) - at(heights, i, j - 1)) * k
        const len = Math.hypot(nx, ny, 1)
        const q = base + (j * size + i) * 4
        detail[q] = 127.5 + (127.5 * nx) / len
        detail[q + 1] = 127.5 + (127.5 * ny) / len
      }
    }
  }

  const m = MASONRY[faction]
  const wall = hex(pal.wall)
  const wallJoint = hex(pal.wallJoint)
  layer('wall', 0.07, (u, v, i, j) => {
    const wob = (at(lumps, i * 2, j * 2) - 0.5) * 0.02 * m.rough
    // Basalt stands in columns, so Flame's courses run up the wall.
    const c = faction === 'flame'
      ? courses((v + wob + 1) % 1, (u + wob + 1) % 1, m.cols, m.rows - 1, rnds)
      : courses((u + wob + 1) % 1, (v + wob + 1) % 1, m.rows, m.cols, rnds)
    const joint = 1 - smooth(m.joint * 0.12, m.joint * 0.42, c.edge)
    const grain = at(lumps, i * 3 + c.id * 13, j * 3)
    const f = at(fine, i, j)
    shade(wall, 0.86 + (rnds[c.id] - 0.5) * m.uneven + (grain - 0.5) * 0.4 * m.rough + (f - 0.5) * 0.16)
    toward(wallJoint, joint * 0.78 + smooth(0.6, 0.8, at(blots, i, j + 9)) * 0.22)
    t.h = (1 - joint) * (0.72 + rnds[c.id] * 0.16) + grain * 0.32 * m.rough + f * 0.08
    t.rough = 0.8 + grain * 0.14 + joint * 0.06 - (faction === 'tide' ? 0.22 : 0)
  })

  const plaster = hex(pal.plaster)
  layer('plaster', 0.025, (_u, _v, i, j) => {
    const g = at(lumps, i, j)
    const f = at(fine, i * 2, j)
    // Hair cracks where two slow noises meet, and old rain stains running down.
    const crack = 1 - smooth(0.002, 0.012, Math.abs(at(lumps, i + 60, j + 90) - 0.5))
    const patch = smooth(0.58, 0.72, at(blots, i, j))
    shade(plaster, 0.93 + (g - 0.5) * 0.3 + (f - 0.5) * 0.1 - patch * 0.1 - crack * 0.16 * patch)
    toward(wallJoint, smooth(0.62, 0.8, at(lumps, i * 4, j >> 1)) * 0.14)
    t.h = g * 0.6 + f * 0.3 - crack * patch * 0.7
    t.rough = 0.88 + f * 0.1
  })

  const roof = hex(pal.roof)
  layer('roof', 0.09, (u, v, i, j) => {
    const rows = 9
    const cols = 12
    const y = v * rows
    const row = Math.floor(y)
    const x = u * cols + (row % 2) * 0.5
    const col = Math.floor(x) % cols
    const fx = x - Math.floor(x)
    const fy = y - row
    const id = (row * 37 + col * 11) % rnds.length
    // Each tile is half round, and its foot lies over the head of the one below.
    const round = Math.sqrt(Math.max(0, 1 - (fx * 2 - 1) ** 2))
    const lap = smooth(0, 0.12, fy)
    const g = at(lumps, i * 3, j * 3)
    shade(roof, (0.72 + rnds[id] * 0.34 + (g - 0.5) * 0.36) * (0.62 + 0.38 * round) * (0.6 + 0.4 * lap))
    toward(hex(pal.groundPatch), smooth(0.64, 0.8, at(blots, i, j)) * 0.3 * (1 - round * 0.6))
    t.h = round * 0.6 + (1 - fy) * 0.45 + rnds[id] * 0.1 + g * 0.08
    t.rough = 0.62 + g * 0.22
  })

  const wood = hex(pal.wood)
  layer('wood', 0.02, (u, _v, i, j) => {
    const planks = 8
    const x = u * planks
    const id = Math.floor(x)
    const fx = x - id
    const seam = 1 - smooth(0.02, 0.09, Math.min(fx, 1 - fx))
    const grain = at(lumps, i * 7 + id * 31, (j >> 1) + id * 50)
    const f = at(fine, i * 4, j >> 2)
    shade(wood, (0.78 + rnds[id + 3] * 0.34 + (grain - 0.5) * 0.7 + (f - 0.5) * 0.24) * (1 - seam * 0.6))
    t.h = (1 - seam) * 0.8 + grain * 0.4 + f * 0.2
    t.rough = 0.78 + grain * 0.16
  })

  const pave = hex(pal.pave)
  const paveJoint = hex(pal.paveJoint)
  layer('pave', 0.035, (u, v, i, j) => {
    const wob = (at(lumps, i, j) - 0.5) * 0.012
    const c = courses((u + wob + 1) % 1, (v - wob + 1) % 1, 7, 5, rnds)
    const joint = 1 - smooth(0.004, 0.013, c.edge)
    const g = at(lumps, i * 2 + c.id * 7, j * 2)
    const f = at(fine, i, j)
    shade(pave, 0.86 + (rnds[c.id] - 0.5) * 0.3 + (g - 0.5) * 0.3 + (f - 0.5) * 0.14)
    toward(paveJoint, joint * 0.85 + smooth(0.6, 0.78, at(blots, i, j)) * 0.2)
    t.h = (1 - joint) * (0.8 + rnds[c.id] * 0.2) + g * 0.2 + f * 0.08
    // Worn smooth in the middle of each flag.
    t.rough = 0.72 + g * 0.2 + joint * 0.1
  })

  // Bare earth: the grass is laid over it by the shader, in patches that never repeat.
  const ground = hex(pal.ground)
  const stones = hex(pal.wall)
  layer('ground', 0.06, (_u, _v, i, j) => {
    const g = at(lumps, i, j)
    const f = at(fine, i, j)
    const f2 = at(fine, i * 2 + 7, j * 2)
    const pebble = smooth(0.7, 0.8, f)
    shade(ground, 0.8 + (g - 0.5) * 0.5 + (f2 - 0.5) * 0.4)
    toward(stones, pebble * 0.55)
    t.h = g * 0.5 + f * 0.3 + pebble * 0.35
    t.rough = 0.95
  })

  const trim = hex(pal.trim)
  layer('trim', 0.03, (u, v, i, j) => {
    // A carved band: two beads with a running figure between them.
    const g = at(lumps, i * 2, j * 2)
    const bead = Math.max(1 - smooth(0.02, 0.05, Math.abs(v - 0.09)), 1 - smooth(0.02, 0.05, Math.abs(v - 0.91)))
    const x = (u * 4) % 1
    const y = v - 0.5
    const wave = faction === 'tide' ? Math.abs(y - Math.sin(x * Math.PI * 2) * 0.2)
      : faction === 'gale' ? Math.abs(Math.hypot((x - 0.5) * 0.9, y) - 0.24)
        : faction === 'flame' ? Math.abs(Math.abs(x - 0.5) * 0.9 + y * 0.5 - 0.12)
          : Math.abs(Math.max(Math.abs(x - 0.5) * 0.8, Math.abs(y)) - 0.24)
    const figure = 1 - smooth(0.035, 0.08, wave)
    const up = Math.max(bead, figure)
    shade(trim, 0.6 + up * 0.42 + (g - 0.5) * 0.3)
    t.h = up * 0.9 + g * 0.15
    t.rough = 0.62 - up * 0.2 + g * 0.16
  })

  const lit = hex(pal.glow)
  layer('window', 0.03, (u, v, i, j) => {
    // Lattice bars over panes lit from within; brighter low down, where the lamp stands.
    const bar = (x: number, n: number, w: number): number => {
      const f = (x * n) % 1
      return 1 - smooth(w, w + 0.04, Math.min(f, 1 - f))
    }
    const rim = 1 - smooth(0.05, 0.07, Math.min(u, 1 - u, v, 1 - v))
    const bars = Math.max(bar(u, 3, 0.08), bar(v, 4, 0.07), rim)
    const g = at(lumps, i, j)
    shade(lit, 0.42 + g * 0.3)
    toward([wood[0] * 0.6, wood[1] * 0.6, wood[2] * 0.6], bars)
    t.h = bars
    t.rough = mix(0.22, 0.8, bars)
    t.glow = (1 - bars) * (0.35 + 0.45 * (1 - Math.abs(v - 0.35)) * (0.6 + g * 0.6))
  })

  const leaf = hex(pal.leaf)
  // Leaves scattered over the card, each a pointed oval with a rib; the rest is cut out.
  const leaves = Array.from({ length: 150 }, (_, k) => ({
    x: 0.5 + Math.cos(k * 2.4) * Math.sqrt(k / 150) * 0.42, y: 0.5 + Math.sin(k * 2.4) * Math.sqrt(k / 150) * 0.42,
    a: rnds[k] * 6.3, s: 0.035 + rnds[k + 40] * 0.025, tone: 0.62 + rnds[k + 60] * 0.62,
  }))
  layer('leaf', 0.02, (u, v, i, j) => {
    let best = 0
    let tone = 0.6
    let rib = 0
    for (const l of leaves) {
      const dx = u - l.x
      const dy = v - l.y
      if (Math.abs(dx) > 0.07 || Math.abs(dy) > 0.07) continue
      const along = (dx * Math.cos(l.a) + dy * Math.sin(l.a)) / l.s
      const across = (dy * Math.cos(l.a) - dx * Math.sin(l.a)) / (l.s * 0.48)
      const inside = 1 - Math.hypot(along, across)
      if (inside > 0) {
        best = Math.max(best, smooth(0, 0.18, inside))
        tone = l.tone
        rib = 1 - smooth(0.04, 0.16, Math.abs(across))
      }
    }
    shade(leaf, tone * (0.86 + rib * 0.2) + (at(fine, i, j) - 0.5) * 0.2)
    t.h = best * 0.6 + rib * 0.3
    t.rough = 0.72
    t.alpha = best
  })

  const cloth = hex(pal.cloth)
  layer('cloth', 0.004, (u, v, i, j) => {
    const w = Math.sin(u * Math.PI * 2 * 32) * Math.sin(v * Math.PI * 2 * 32)
    const g = at(lumps, i, j)
    shade(cloth, 0.86 + w * 0.08 + (g - 0.5) * 0.34)
    t.h = w * 0.5 + g
    t.rough = 0.92
  })

  layer('glow', 0.08, (_u, _v, i, j) => {
    // Coals: dark crusts with the heat in the gaps.
    const g = at(lumps, i, j)
    const hot = 1 - smooth(0.01, 0.085, Math.abs(g - 0.5))
    shade(lit, 0.16 + hot * 0.84)
    t.h = g
    t.rough = 0.8
    t.glow = 0.12 + hot * 0.88
  })

  layer('iron', 0.012, (_u, _v, i, j) => {
    const g = at(lumps, i * 2, j * 2)
    const f = at(fine, i, j)
    const rust = smooth(0.58, 0.74, at(blots, i * 2, j * 2))
    shade([104, 100, 98], 0.7 + g * 0.5)
    toward([104, 62, 40], rust * 0.6)
    t.h = g * 0.8 + f * 0.3
    t.rough = 0.5 + rust * 0.36 + f * 0.1
  })

  return { size, layers: SURFACE_COUNT, colour, detail }
}

/** Two sets of small waves for the canal's water, as a repeating normal map. */
export function paintRipples(size: number): Uint8Array<ArrayBuffer> {
  const n = noiseTile(size, 6, 4, 57)
  const out = new Uint8Array(size * size * 4)
  const mask = size - 1
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const nx = (n[j * size + ((i - 1) & mask)] - n[j * size + ((i + 1) & mask)]) * 2.4
      const ny = (n[((j - 1) & mask) * size + i] - n[((j + 1) & mask) * size + i]) * 2.4
      const len = Math.hypot(nx, ny, 1)
      const q = (j * size + i) * 4
      out[q] = 127.5 + (127.5 * nx) / len
      out[q + 1] = 127.5 + (127.5 * ny) / len
      out[q + 2] = 127.5 + 127.5 / len
      out[q + 3] = 255
    }
  }
  return out
}
