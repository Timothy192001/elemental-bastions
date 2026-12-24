// Every surface of a district, painted in code: colour, slope (for the bumps), roughness and metal, one picture per
// surface, all of them tiling. Pure: plain bytes, no Three, so it also runs in tests.
import { makeRng, type FactionId } from '../../core/index.ts'
import { DISTRICT_THEMES, type DistrictTheme } from './theme.ts'

/** Which picture a face wears. The order is the order of the layers. */
export const SURFACE = {
  masonry: 0, render: 1, roof: 2, timber: 3, paving: 4, cobble: 5, metal: 6, cloth: 7,
  leaves: 8, lawn: 9, window: 10, rock: 11, trim: 12, polish: 13, soil: 14, ember: 15, bark: 16, lamp: 17,
} as const

export type SurfaceName = keyof typeof SURFACE
export const SURFACE_COUNT = Object.keys(SURFACE).length

/** Metres one picture covers. */
export const TILE: Readonly<Record<SurfaceName, number>> = {
  masonry: 3, render: 4, roof: 2.4, timber: 1.6, paving: 4, cobble: 2.6, metal: 1.2, cloth: 1.1,
  leaves: 1, lawn: 3, window: 1, rock: 5, trim: 2.4, polish: 2.6, soil: 3, ember: 2.6, bark: 1.5, lamp: 0.8,
}

type RGB = [number, number, number]
const rgb = (hex: number): RGB => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255]
const mix = (a: number, b: number, t: number): number => a + (b - a) * t
const sat = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)
const step = (a: number, b: number, v: number): number => {
  const t = sat((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}
const hash = (a: number, b: number, c = 0): number => {
  let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c + 11, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1103515245)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
const wrap = (i: number, n: number): number => ((i % n) + n) % n

/** Tiling noise, 0..1: `cells` across, each octave twice as fine. `sx` stretches it (grain runs along u when below 1). */
function noise(size: number, cu: number, cv: number, octaves: number, seed: number): Float32Array {
  const out = new Float32Array(size * size)
  let amp = 0.5
  let sum = 0
  for (let o = 0; o < octaves; o++) {
    const nu = cu << o
    const nv = cv << o
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * nv
      const iy = Math.floor(fy)
      const ty = step(0, 1, fy - iy)
      const y1 = (iy + 1) % nv
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * nu
        const ix = Math.floor(fx)
        const tx = step(0, 1, fx - ix)
        const x1 = (ix + 1) % nu
        const s = seed + o * 17
        out[y * size + x] += amp * mix(mix(hash(ix, iy, s), hash(x1, iy, s), tx), mix(hash(ix, y1, s), hash(x1, y1, s), tx), ty)
      }
    }
    sum += amp
    amp *= 0.5
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum
  return out
}

interface Noises {
  /** broad stains, middling lumps, fine grit, long grain */
  broad: Float32Array
  lump: Float32Array
  grit: Float32Array
  grain: Float32Array
}

/** What a painter says about one point. */
interface Dot {
  h: number
  c: RGB
  rough: number
  metal: number
  /** How much it glows, or for leaves, whether anything is there. */
  a: number
}

interface Layer {
  bump: number
  dot(u: number, v: number, i: number): Dot
}

/** Courses of blocks: where in its block a point is, how far from the joint (in tiles) and which block. */
function blocks(u: number, v: number, rows: number, cols: number, seed: number, shift = 0.5): { edge: number; id: number } {
  const r = Math.floor(v * rows)
  const fr = v * rows - r
  const jog = r % 2 === 0 ? 0 : shift
  // Uneven lengths: every joint is moved a little.
  const at = (k: number): number => k + (hash(wrap(k, cols), r, seed) - 0.5) * 0.45
  const x = u * cols + jog
  let k = Math.floor(x)
  if (x < at(k)) k--
  else if (x >= at(k + 1)) k++
  const du = Math.min(x - at(k), at(k + 1) - x) / cols
  const dv = Math.min(fr, 1 - fr) / rows
  return { edge: Math.min(du, dv), id: hash(wrap(k, cols), r, seed + 5) }
}

/** Rounded stones: distance to the crack round a point, and which stone. */
function stones(u: number, v: number, n: number, seed: number): { edge: number; id: number } {
  const x = u * n
  const y = v * n
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  let a = 9
  let b = 9
  let id = 0
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = wrap(ix + i, n)
      const cy = wrap(iy + j, n)
      const d = Math.hypot(ix + i + 0.2 + hash(cx, cy, seed) * 0.6 - x, iy + j + 0.2 + hash(cx, cy, seed + 1) * 0.6 - y)
      if (d < a) {
        b = a
        a = d
        id = hash(cx, cy, seed + 2)
      } else if (d < b) b = d
    }
  }
  return { edge: b - a, id }
}

const shade = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k]
const blend = (a: RGB, b: RGB, t: number): RGB => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]

function makeLayers(t: DistrictTheme, faction: FactionId, n: Noises, size: number): Record<SurfaceName, Layer> {
  const wall = rgb(t.masonry), joint = rgb(t.joint), roof = rgb(t.roof), wood = rgb(t.timber), pave = rgb(t.paving), cob = rgb(t.cobble)
  const metal = rgb(t.metal), lawn = rgb(t.lawn), soil = rgb(t.soil), rock = rgb(t.rock), trim = rgb(t.trim), polish = rgb(t.polish)
  const moss: RGB = faction === 'flame' ? [0.16, 0.13, 0.12] : faction === 'tide' ? [0.27, 0.36, 0.31] : [0.31, 0.35, 0.19]
  const leaf = paintLeaves(size, rgb(t.leaf), rgb(t.leafEdge), makeRng(77))
  const rows = faction === 'flame' ? 5 : 6
  const cols = faction === 'gale' ? 5 : 4
  return {
    masonry: {
      bump: 2.6,
      dot(u, v, i) {
        const b = blocks(u, v, rows, cols, 3)
        const face = step(0.003, 0.016, b.edge + (n.lump[i] - 0.5) * 0.006)
        const pit = step(0.62, 0.78, n.grit[i]) * 0.25
        const c = blend(joint, shade(wall, 0.78 + b.id * 0.34 + (n.lump[i] - 0.5) * 0.34 + (n.grit[i] - 0.5) * 0.22), face)
        const green = step(0.5, 0.72, n.broad[i]) * (1 - face * 0.72) * 0.75
        return { h: face * (0.62 + b.id * 0.12) + n.lump[i] * 0.26 + n.grit[i] * 0.08 - pit * 0.2, c: blend(c, moss, green), rough: 0.93 - face * 0.1, metal: 0, a: 0 }
      },
    },
    render: {
      bump: 1.1,
      dot(_u, v, i) {
        const crack = Math.abs(n.lump[i] - 0.5) < 0.006 && n.broad[i] > 0.56 ? 1 : 0
        const stain = step(0.48, 0.8, n.broad[i]) * 0.16 + step(0.6, 0.85, n.grain[i * 1]) * 0.05 * (0.5 + 0.5 * Math.sin(v * Math.PI * 2))
        const k = 0.96 - stain + (n.lump[i] - 0.5) * 0.14 + (n.grit[i] - 0.5) * 0.06 - crack * 0.16
        return { h: n.lump[i] * 0.42 + n.grit[i] * 0.2 - crack * 0.18, c: [k, k * 0.985, k * 0.96], rough: 0.92, metal: 0, a: 0 }
      },
    },
    roof: {
      bump: t.roofTile === 'pan' ? 3.2 : 2.4,
      dot(u, v, i) {
        if (t.roofTile === 'pan') {
          const across = u * 8
          const k = Math.floor(across)
          const f = across - k
          const r = v * 6
          const fr = r - Math.floor(r)
          const round = f < 0.62 ? Math.sqrt(Math.max(0, 1 - ((f - 0.31) / 0.31) ** 2)) : 0.16 * (1 - Math.sin(((f - 0.62) / 0.38) * Math.PI))
          const id = hash(k, Math.floor(r), 4)
          const lap = step(0, 0.09, fr)
          const c = shade(roof, (0.62 + id * 0.3 + round * 0.28 + (n.lump[i] - 0.5) * 0.3) * (0.5 + 0.5 * lap))
          return { h: round * 0.7 + (1 - fr) * 0.2 + n.grit[i] * 0.05, c, rough: 0.58 + n.lump[i] * 0.22, metal: 0, a: 0 }
        }
        const rowsUp = t.roofTile === 'shingle' ? 9 : 7
        const r = Math.floor(v * rowsUp)
        const fr = v * rowsUp - r
        const wide = t.roofTile === 'shingle' ? 10 : 6
        const x = u * wide + (r % 2) * 0.5 + (t.roofTile === 'slate' ? (hash(r, 2, 8) - 0.5) * 0.3 : 0)
        const k = wrap(Math.floor(x), wide)
        const f = x - Math.floor(x)
        const id = hash(k, r, 6)
        const side = Math.min(f, 1 - f)
        // Shingles are cut round at the foot, slates are only chipped there.
        const foot = t.roofTile === 'shingle' ? 0.34 - Math.sqrt(Math.max(0, 0.25 - (f - 0.5) ** 2)) * 0.66 : 0.04 + n.lump[i] * 0.07
        const on = step(0, 0.07, fr - foot) * step(0.012, 0.05, side)
        const c = blend(shade(roof, 0.32), shade(roof, 0.74 + id * 0.44 + (n.lump[i] - 0.5) * 0.3), on)
        const green = step(0.55, 0.75, n.broad[i]) * (faction === 'stone' ? 0.55 : 0.2)
        return { h: on * (0.5 + (1 - fr) * 0.42 + id * 0.08) + n.grit[i] * 0.07, c: blend(c, moss, green), rough: 0.78 + n.grit[i] * 0.12, metal: 0, a: 0 }
      },
    },
    timber: {
      bump: 1.5,
      dot(u, v, i) {
        const k = Math.floor(v * 5)
        const f = v * 5 - k
        const gap = step(0, 0.05, Math.min(f, 1 - f))
        const g = n.grain[i]
        const ring = Math.sin((g * 9 + v * 24 + hash(k, 1, 2) * 6) * 2)
        const nail = Math.hypot((((u + 0.06 + hash(k, 3, 1)) % 1) - 0.08) * 24, (f - 0.5) * 7.5) < 0.5 ? 1 : 0
        const tone = 0.68 + hash(k, 4, 1) * 0.3 + (g - 0.5) * 0.5 + ring * 0.055
        return { h: gap * 0.6 + g * 0.3 + ring * 0.04 - nail * 0.1, c: shade(wood, tone * (0.35 + 0.65 * gap) * (1 - nail * 0.5)), rough: 0.8, metal: 0, a: 0 }
      },
    },
    paving: {
      bump: 1.7,
      dot(u, v, i) {
        const b = blocks(u, v, 5, 4, 21)
        const face = step(0.002, 0.01, b.edge + (n.lump[i] - 0.5) * 0.004)
        const worn = step(0.4, 0.75, n.broad[i])
        const c = blend(shade(pave, 0.45), shade(pave, 0.78 + b.id * 0.26 + (n.lump[i] - 0.5) * 0.26 + (n.grit[i] - 0.5) * 0.18), face)
        return { h: face * (0.6 + b.id * 0.1) + n.lump[i] * 0.16 + n.grit[i] * 0.07, c: blend(c, moss, (1 - face) * 0.55 + worn * 0.1), rough: 0.88 - worn * 0.18, metal: 0, a: 0 }
      },
    },
    cobble: {
      bump: 3,
      dot(u, v, i) {
        const s = stones(u, v, 11, 5)
        const dome = Math.sqrt(sat(s.edge * 1.7))
        const c = blend(shade(soil, 0.95), shade(cob, 0.62 + s.id * 0.5 + (n.grit[i] - 0.5) * 0.24), step(0.04, 0.16, s.edge))
        return { h: dome * 0.8 + n.grit[i] * 0.08, c, rough: 0.86 - dome * 0.2, metal: 0, a: 0 }
      },
    },
    metal: {
      bump: 0.9,
      dot(_u, _v, i) {
        const rust = step(0.56, 0.74, n.lump[i])
        const old: RGB = faction === 'tide' || faction === 'gale' ? [0.36, 0.5, 0.45] : [0.36, 0.2, 0.12]
        return { h: n.lump[i] * 0.35 + n.grit[i] * 0.1, c: blend(shade(metal, 0.85 + n.grit[i] * 0.3), old, rust * 0.55), rough: 0.42 + rust * 0.36, metal: 0.85 - rust * 0.6, a: 0 }
      },
    },
    cloth: {
      bump: 1,
      dot(u, v, i) {
        const weave = Math.sin(u * Math.PI * 2 * 48) * Math.sin(v * Math.PI * 2 * 48)
        const hem = Math.min(v, 1 - v) < 0.05 ? 0.72 : 1
        const k = (0.88 + weave * 0.07 + (n.broad[i] - 0.5) * 0.26 + (n.grain[i] - 0.5) * 0.12) * hem
        return { h: weave * 0.12 + n.broad[i] * 0.6, c: [k, k, k * 0.98], rough: 0.95, metal: 0, a: 0 }
      },
    },
    leaves: {
      bump: 0.9,
      dot(_u, _v, i) {
        return { h: leaf[i * 5 + 4], c: [leaf[i * 5], leaf[i * 5 + 1], leaf[i * 5 + 2]], rough: 0.76, metal: 0, a: leaf[i * 5 + 3] }
      },
    },
    lawn: {
      bump: 1.8,
      dot(_u, _v, i) {
        const bare = step(0.6, 0.76, n.broad[i])
        const blade = n.grit[i]
        const c = blend(shade(lawn, 0.6 + blade * 0.66 + (n.lump[i] - 0.5) * 0.4), shade(soil, 0.9 + blade * 0.3), bare * 0.6)
        return { h: blade * 0.6 + n.lump[i] * 0.3, c, rough: 0.97, metal: 0, a: 0 }
      },
    },
    window: {
      bump: 2,
      dot(u, v, i) {
        // One whole window: a frame, glazing bars, old uneven panes lit from inside.
        const nu = faction === 'flame' ? 4 : faction === 'stone' ? 3 : 2
        const nv = faction === 'gale' ? 5 : faction === 'flame' ? 3 : 4
        const rim = Math.min(u, 1 - u, v, 1 - v)
        const fu = u * nu - Math.floor(u * nu)
        const fv = v * nv - Math.floor(v * nv)
        const bar = Math.min(Math.min(fu, 1 - fu) / nu, Math.min(fv, 1 - fv) / nv)
        const solid = rim < 0.06 ? 1 : 1 - step(0.012, 0.02, bar)
        const id = hash(Math.floor(u * nu), Math.floor(v * nv), 9)
        const pane: RGB = blend([0.09, 0.11, 0.13], rgb(t.glow), 0.12 + id * 0.12)
        const lit = (1 - solid) * (0.45 + id * 0.35) * (0.7 + 0.6 * (1 - Math.abs(v - 0.4)))
        return {
          h: solid * 0.7 + (1 - solid) * n.lump[i] * 0.08,
          c: solid ? shade(wood, 0.75 + n.grain[i] * 0.5) : pane, rough: solid ? 0.75 : 0.12 + id * 0.1, metal: 0, a: sat(lit),
        }
      },
    },
    rock: {
      bump: 3.4,
      dot(_u, v, i) {
        const beds = v * 7 + (n.broad[i] - 0.5) * 2.4
        const f = beds - Math.floor(beds)
        const ledge = step(0, 0.16, f) * (1 - f * 0.35)
        const crack = step(0.02, 0.06, Math.abs(n.lump[i] - 0.5))
        const c = shade(rock, 0.5 + ledge * 0.34 + n.lump[i] * 0.32 + (n.grit[i] - 0.5) * 0.24)
        return { h: ledge * 0.46 + n.lump[i] * 0.4 * crack + n.grit[i] * 0.1, c: blend(c, moss, step(0.55, 0.72, n.broad[i]) * 0.45), rough: 0.95, metal: 0, a: 0 }
      },
    },
    trim: {
      bump: 1.3,
      dot(u, v, i) {
        // Dressed stone: chisel strokes, chipped arrises where the blocks meet.
        const b = blocks(u, v, 4, 2, 31)
        const face = step(0.0015, 0.008, b.edge + (n.lump[i] - 0.5) * 0.003)
        const strokes = n.grain[i]
        const k = 0.78 + b.id * 0.14 + (n.lump[i] - 0.5) * 0.26 + (strokes - 0.5) * 0.08 - step(0.5, 0.8, n.broad[i]) * 0.12
        return { h: face * 0.55 + strokes * 0.07 + n.grit[i] * 0.05 + n.lump[i] * 0.16, c: blend(shade(trim, 0.52), shade(trim, k + 0.06), face), rough: 0.82, metal: 0, a: 0 }
      },
    },
    polish: {
      bump: 0.35,
      dot(_u, _v, i) {
        const vein = 1 - step(0, 0.035, Math.abs(n.lump[i] - 0.52 + (n.broad[i] - 0.5) * 0.35))
        const k = 0.86 + (n.broad[i] - 0.5) * 0.3
        return { h: n.lump[i] * 0.2, c: blend(shade(polish, k), shade(polish, faction === 'flame' ? 1.9 : 0.66), vein * 0.55), rough: 0.36 + n.lump[i] * 0.18, metal: 0, a: 0 }
      },
    },
    soil: {
      bump: 1.6,
      dot(_u, _v, i) {
        const stone = step(0.7, 0.78, n.grit[i])
        return { h: n.lump[i] * 0.6 + stone * 0.3, c: blend(shade(soil, 0.74 + n.lump[i] * 0.5), shade(cob, 0.95), stone * 0.6), rough: 0.98, metal: 0, a: 0 }
      },
    },
    ember: {
      bump: 2,
      dot(u, v, i) {
        const s = stones(u, v, 7, 15)
        const hot = 1 - step(0.02, 0.2, s.edge + (n.lump[i] - 0.5) * 0.16)
        return { h: 1 - hot, c: blend([0.09, 0.07, 0.07], rgb(t.glow), hot), rough: 0.9, metal: 0, a: sat(hot * 1.1) }
      },
    },
    bark: {
      bump: 3.4,
      dot(u, v, i) {
        // Long plates with deep furrows between them, running along u as a beam's grain does.
        const lean = (n.lump[i] - 0.5) * 0.09
        const plate = blocks(u, (((v + lean) % 1) + 1) % 1, 9, 3, 41)
        const top = step(0.004, 0.034, plate.edge)
        const tone = 0.42 + top * 0.34 + plate.id * 0.2 + (n.grain[i] - 0.5) * 0.5
        const c: RGB = faction === 'gale' ? [0.62, 0.58, 0.5] : faction === 'flame' ? [0.34, 0.28, 0.26] : [0.42, 0.34, 0.25]
        return { h: top * 0.7 + n.grain[i] * 0.3, c: blend(shade(c, tone * 1.15), moss, step(0.56, 0.74, n.broad[i]) * 0.45), rough: 0.96, metal: 0, a: 0 }
      },
    },
    lamp: {
      bump: 0.7,
      dot(_u, _v, i) {
        // Thick blown glass, never evenly bright.
        const k = 0.7 + (n.broad[i] - 0.5) * 0.7 + (n.lump[i] - 0.5) * 0.3
        return { h: n.lump[i] * 0.4, c: shade(rgb(t.glow), 0.55 + k * 0.4), rough: 0.25, metal: 0, a: sat(k) }
      },
    },
  }
}

/** A spray of leaves with nothing between them: colour, whether a leaf is there, how high it lies. */
function paintLeaves(size: number, dark: RGB, light: RGB, rnd: () => number): Float32Array {
  const out = new Float32Array(size * size * 5)
  for (let i = 0; i < size * size; i++) {
    out[i * 5] = dark[0] * 0.8
    out[i * 5 + 1] = dark[1] * 0.8
    out[i * 5 + 2] = dark[2] * 0.8
  }
  const count = 120
  for (let k = 0; k < count; k++) {
    // Thickest in the middle, never over the edge of the picture.
    const r = 0.41 * Math.sqrt(rnd())
    const a = rnd() * Math.PI * 2
    const cx = 0.5 + Math.cos(a) * r
    const cy = 0.5 + Math.sin(a) * r
    const turn = a + (rnd() - 0.5) * 1.8
    const len = 0.05 + rnd() * 0.035
    const wide = len * (0.36 + rnd() * 0.16)
    const tone = 0.7 + rnd() * 0.55
    const c = shade(blend(dark, light, rnd() ** 1.6), tone)
    const s = Math.sin(turn)
    const co = Math.cos(turn)
    const lo = Math.ceil(len * size)
    const px = Math.round(cx * size)
    const py = Math.round(cy * size)
    for (let y = -lo; y <= lo; y++) {
      for (let x = -lo; x <= lo; x++) {
        const u = (x * co + y * s) / size / len
        const v = (y * co - x * s) / size / wide
        const edge = Math.abs(v) - (1 - u * u) * (1 - 0.3 * u)
        if (Math.abs(u) > 1 || edge > 0) continue
        const at = (wrap(py + y, size) * size + wrap(px + x, size)) * 5
        const rib = Math.abs(v) < 0.12 ? 1.25 : 1
        out[at] = c[0] * rib
        out[at + 1] = c[1] * rib
        out[at + 2] = c[2] * rib
        out[at + 3] = 1
        out[at + 4] = 0.4 + (k / count) * 0.5 - Math.abs(v) * 0.1
      }
    }
  }
  return out
}

export interface PaintedSurfaces {
  size: number
  layers: number
  /** sRGB colour; alpha glows, except on leaves, where it cuts them out. */
  colour: Uint8Array<ArrayBuffer>
  /** Slope in r and g, roughness in b, metal in a. */
  detail: Uint8Array<ArrayBuffer>
}

export function paintSurfaces(faction: FactionId, size: number): PaintedSurfaces {
  const n: Noises = {
    broad: noise(size, 3, 3, 4, 101), lump: noise(size, 9, 9, 4, 202), grit: noise(size, 48, 48, 2, 303), grain: noise(size, 2, 40, 3, 404),
  }
  const layers = makeLayers(DISTRICT_THEMES[faction], faction, n, size)
  const names = Object.keys(SURFACE) as SurfaceName[]
  const colour = new Uint8Array(size * size * 4 * names.length)
  const detail = new Uint8Array(size * size * 4 * names.length)
  const height = new Float32Array(size * size)
  const byte = (v: number): number => Math.round(sat(v) * 255)
  for (const name of names) {
    const layer = layers[name]
    const from = SURFACE[name] * size * size * 4
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x
        const d = layer.dot((x + 0.5) / size, (y + 0.5) / size, i)
        height[i] = d.h
        const at = from + i * 4
        colour[at] = byte(d.c[0])
        colour[at + 1] = byte(d.c[1])
        colour[at + 2] = byte(d.c[2])
        colour[at + 3] = byte(d.a)
        detail[at + 2] = byte(d.rough)
        detail[at + 3] = byte(d.metal)
      }
    }
    // The same bumps at any size of picture.
    const k = layer.bump * (size / 256) * 0.9
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const l = height[y * size + wrap(x - 1, size)]
        const r = height[y * size + wrap(x + 1, size)]
        const b = height[wrap(y - 1, size) * size + x]
        const t = height[wrap(y + 1, size) * size + x]
        const nx = (l - r) * k
        const ny = (b - t) * k
        const len = Math.hypot(nx, ny, 1)
        const at = from + (y * size + x) * 4
        detail[at] = byte((nx / len) * 0.5 + 0.5)
        detail[at + 1] = byte((ny / len) * 0.5 + 0.5)
      }
    }
  }
  return { size, layers: names.length, colour, detail }
}

/** Little waves for a normal map, tiling. */
export function paintRipples(size: number): Uint8Array<ArrayBuffer> {
  const h = noise(size, 5, 5, 4, 909)
  const out = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const at = (y * size + x) * 4
      out[at] = Math.round(sat(0.5 + (h[y * size + wrap(x - 1, size)] - h[y * size + wrap(x + 1, size)]) * 5) * 255)
      out[at + 1] = Math.round(sat(0.5 + (h[wrap(y - 1, size) * size + x] - h[wrap(y + 1, size) * size + x]) * 5) * 255)
      out[at + 2] = 255
      out[at + 3] = 255
    }
  }
  return out
}
