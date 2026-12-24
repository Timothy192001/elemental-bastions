// The soldiers' surfaces, painted by numbers at load: no picture files, and no DOM, so tests can run them.
// Each is one tiling layer of a texture array: red and green the normal, blue the roughness, alpha the shade.
import {
  DataArrayTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, RepeatWrapping, SRGBColorSpace, UnsignedByteType,
} from 'three'
import { clamp, makeRng, type FactionId } from '../../core/index.ts'

export const LAYER = { plate: 0, mail: 1, scale: 2, cloth: 3, leather: 4, wood: 5, emblem: 6 } as const
export type LayerId = keyof typeof LAYER
/** Metres one tile covers. */
export const TILE: Readonly<Record<LayerId, number>> = {
  plate: 0.34, mail: 0.085, scale: 0.2, cloth: 0.07, leather: 0.16, wood: 0.12, emblem: 1,
}

const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const fract = (x: number): number => x - Math.floor(x)

/** Tiling value noise: `cells` lattice points a side. */
function noise(seed: number): (u: number, v: number, cells: number) => number {
  const rng = makeRng(seed)
  const table = Float32Array.from({ length: 4096 }, () => rng())
  const at = (x: number, y: number, n: number): number => table[(((x % n) + n) % n) * 61 + (((y % n) + n) % n) * 131 & 4095]
  return (u, v, n) => {
    const x = u * n
    const y = v * n
    const ix = Math.floor(x)
    const iy = Math.floor(y)
    const fx = smooth(0, 1, x - ix)
    const fy = smooth(0, 1, y - iy)
    const a = at(ix, iy, n) + (at(ix + 1, iy, n) - at(ix, iy, n)) * fx
    const b = at(ix, iy + 1, n) + (at(ix + 1, iy + 1, n) - at(ix, iy + 1, n)) * fx
    return a + (b - a) * fy
  }
}

/** How far inside the faction's mark a point is (above 0 in it); x and y run -1..1, y up. Our own shapes. */
export function emblemAt(f: FactionId, x: number, y: number): number {
  const line = (ax: number, ay: number, bx: number, by: number, w: number): number => {
    const dx = bx - ax
    const dy = by - ay
    const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1)
    return w - Math.hypot(x - ax - dx * t, y - ay - dy * t)
  }
  const arc = (cx: number, cy: number, r: number, from: number, to: number, w: number): number => {
    let a = Math.atan2(y - cy, x - cx)
    while (a < from) a += Math.PI * 2
    if (a > to) return -1
    return w - Math.abs(Math.hypot(x - cx, y - cy) - r)
  }
  switch (f) {
    case 'stone': {
      // A peak of three courses inside a hexagon.
      const hex = Math.max(Math.abs(x) * 0.866 + Math.abs(y) * 0.5, Math.abs(y))
      const ring = 0.06 - Math.abs(hex - 0.8)
      const peak = Math.max(line(-0.5, -0.35, 0, 0.42, 0.07), line(0.5, -0.35, 0, 0.42, 0.07))
      const low = Math.max(line(-0.24, -0.35, 0.02, 0.02, 0.055), line(0.3, -0.35, 0.02, 0.02, 0.055))
      return Math.max(ring, peak, low)
    }
    case 'flame': {
      // A tongue of fire with a second one inside it left open.
      const h = clamp((y + 0.8) / 1.6, 0, 1)
      const lean = 0.2 * Math.sin(h * 4.2)
      const wide = 0.62 * Math.sin(Math.PI * Math.pow(h, 0.62)) * (1 - 0.35 * h)
      const outer = y < -0.8 || y > 0.8 ? -1 : wide - Math.abs(x - lean)
      const k = clamp((y + 0.62) / 0.75, 0, 1)
      const inner = y < -0.62 || y > 0.13 ? -1 : 0.27 * Math.sin(Math.PI * Math.pow(k, 0.6)) - Math.abs(x + 0.04 - 0.1 * Math.sin(k * 5))
      return Math.min(outer, 0.03 - inner)
    }
    case 'gale':
      // Three streams, each curling over at its end.
      return Math.max(
        line(-0.75, 0.22, 0.3, 0.22, 0.065), arc(0.3, 0.46, 0.24, -Math.PI / 2, Math.PI * 0.95, 0.065),
        line(-0.8, -0.05, 0.5, -0.05, 0.065), arc(0.5, -0.27, 0.22, -Math.PI * 0.9, Math.PI / 2, 0.065),
        line(-0.5, -0.32, 0, -0.32, 0.06), arc(0, -0.52, 0.2, -Math.PI * 0.9, Math.PI / 2, 0.06),
      )
    case 'tide': {
      // A breaking crest over two swells.
      const swell = (at: number, a: number): number => 0.06 - Math.abs(y - at - a * Math.sin(x * 5.2)) * 0.85
      const inSea = Math.abs(x) < 0.76
      return Math.max(
        inSea ? swell(-0.42, 0.08) : -1, inSea && Math.abs(x) < 0.5 ? swell(-0.68, 0.06) : -1,
        arc(0.02, 0.1, 0.52, Math.PI * 0.12, Math.PI * 1.12, 0.075), arc(0.24, 0.26, 0.26, Math.PI * -0.5, Math.PI * 0.35, 0.06),
      )
    }
  }
}

type Texel = { h: number; rough: number; shade: number }

function painter(layer: LayerId, faction: FactionId): { bump: number; at: (u: number, v: number, out: Texel) => void } {
  const n = noise(LAYER[layer] * 977 + 13)
  switch (layer) {
    case 'plate':
      return {
        bump: 1.1,
        at: (u, v, o) => {
          // Shallow hammer marks, laid askew so they never read as a grid.
          const dents = n(u + 0.08 * Math.sin(v * Math.PI * 2), v + 0.08 * Math.sin(u * Math.PI * 2), 7)
          const fine = n(u, v, 61) * 0.6 + n(u, v, 113) * 0.4
          const deep = smooth(0.965, 1, 1 - Math.abs(fract(u * 3 + v * 2 + n(u, v, 5) * 0.35) - 0.5) * 2) * smooth(0.55, 0.75, n(u, v, 7))
          const grime = smooth(0.4, 0.9, n(u, v, 5) * 0.45 + n(u, v, 17) * 0.33 + n(u, v, 43) * 0.22)
          o.h = dents * 0.3 + fine * 0.035 - deep * 0.07
          o.rough = 0.34 + fine * 0.14 + grime * 0.28
          o.shade = 0.96 - grime * 0.26 + deep * 0.1
        },
      }
    case 'mail':
      return {
        bump: 2.2,
        at: (u, v, o) => {
          let best = 0
          // Rings eight to a row, every other row half a ring along, each laid over the row below.
          for (let row = -1; row <= 1; row++) {
            const y = Math.floor(v * 8) + row
            const x = u * 8 - (((y % 2) + 2) % 2) * 0.5
            const dx = fract(x) - 0.5
            const dy = v * 8 - y - 0.5
            const d = Math.abs(Math.hypot(dx, dy) - 0.5)
            best = Math.max(best, Math.sqrt(Math.max(0, 1 - (d / 0.17) ** 2)) * (0.8 - dy * 0.25))
          }
          o.h = best
          o.rough = 0.36 + 0.3 * (1 - best)
          o.shade = 0.24 + 0.76 * smooth(0, 0.7, best)
        },
      }
    case 'scale':
      return {
        bump: 1.7,
        at: (u, v, o) => {
          const rows = 6
          let h = 0
          let edge = 0
          for (let k = 0; k < 2; k++) {
            const y = Math.floor(v * rows) + k
            const x = u * 6 + (((y % 2) + 2) % 2) * 0.5
            const dx = fract(x) - 0.5
            const dy = v * rows - y
            // A plate hanging from its top edge at `y + 1`, rounded at the bottom.
            const inside = dy > -0.35 + 0.35 * (1 - Math.sqrt(Math.max(0, 1 - 4 * dx * dx))) * 1.6 && dy < 1
            if (inside) {
              h = 0.55 + k * 0.12 - dy * 0.3 - dx * dx * 0.7
              edge = smooth(-0.35, -0.1, dy)
              break
            }
          }
          o.h = h
          o.rough = 0.34 + 0.2 * n(u, v, 24)
          o.shade = (0.5 + 0.5 * edge) * (0.86 + 0.14 * n(u, v, 12))
        },
      }
    case 'cloth':
      return {
        bump: 0.8,
        at: (u, v, o) => {
          const a = u * 28
          const b = v * 28
          const over = fract((Math.floor(a) + Math.floor(b)) / 4) < 0.5
          const thread = over ? Math.sin(Math.PI * fract(a)) : Math.sin(Math.PI * fract(b))
          o.h = thread * 0.45 + (over ? 0.12 : 0) + n(u, v, 11) * 0.15
          o.rough = 0.92 - thread * 0.06
          o.shade = 0.76 + thread * 0.16 + n(u, v, 40) * 0.1
        },
      }
    case 'leather':
      return {
        bump: 1,
        at: (u, v, o) => {
          const grain = 1 - Math.abs(n(u, v, 26) - 0.5) * 2
          const crease = 1 - Math.abs(n(u, v, 9) - 0.5) * 2
          o.h = 0.6 - smooth(0.8, 1, grain) * 0.3 - smooth(0.88, 1, crease) * 0.35
          o.rough = 0.62 + 0.22 * n(u, v, 15)
          o.shade = 0.72 + 0.28 * n(u, v, 6) - smooth(0.85, 1, crease) * 0.16
        },
      }
    case 'wood':
      return {
        bump: 0.8,
        at: (u, v, o) => {
          const fibre = n(u, v * 0.1, 40) * 0.6 + n(u, v * 0.2, 90) * 0.4
          o.h = fibre * 0.6
          o.rough = 0.66 + 0.2 * fibre
          o.shade = 0.66 + 0.36 * fibre
        },
      }
    case 'emblem':
      return {
        bump: 1.6,
        at: (u, v, o) => {
          const d = emblemAt(faction, (u - 0.5) * 2.7, (v - 0.5) * 2.7)
          const mark = smooth(-0.012, 0.028, d)
          const worn = smooth(0.6, 0.78, n(u, v, 13) * 0.6 + n(u, v, 37) * 0.4)
          o.h = mark * 0.5 + n(u, v, 30) * 0.12
          o.rough = 0.56 + 0.2 * n(u, v, 18) - mark * 0.14
          // Up to a half is the painted ground, above it the mark.
          o.shade = (mark > 0.5 ? 0.82 + 0.16 * mark : 0.44) - worn * 0.13
        },
      }
  }
}

const byte = (x: number): number => Math.round(clamp(x, 0, 1) * 255)

function paint(size: number, bump: number, at: (u: number, v: number, o: Texel) => void, out: Uint8Array, from: number): void {
  const h = new Float32Array(size * size)
  const t: Texel = { h: 0, rough: 0, shade: 0 }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      at((x + 0.5) / size, (y + 0.5) / size, t)
      const i = y * size + x
      h[i] = t.h
      out[from + i * 4 + 2] = byte(t.rough)
      out[from + i * 4 + 3] = byte(t.shade)
    }
  }
  // The slope is taken over the tile, not per pixel, so both texture sizes look alike.
  const k = (bump * size) / 128
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      const dx = (h[y * size + ((x + 1) % size)] - h[y * size + ((x + size - 1) % size)]) * k
      const dy = (h[((y + 1) % size) * size + x] - h[((y + size - 1) % size) * size + x]) * k
      const len = Math.hypot(dx, dy, 1)
      out[from + i * 4] = byte(0.5 - (0.5 * dx) / len)
      out[from + i * 4 + 1] = byte(0.5 - (0.5 * dy) / len)
    }
  }
}

export function makeSurfaces(faction: FactionId, size: number): DataArrayTexture {
  const names = Object.keys(LAYER) as LayerId[]
  const data = new Uint8Array(size * size * 4 * names.length)
  for (const name of names) {
    const p = painter(name, faction)
    paint(size, p.bump, p.at, data, LAYER[name] * size * size * 4)
  }
  const tex = new DataArrayTexture(data, size, size, names.length)
  tex.format = RGBAFormat
  tex.type = UnsignedByteType
  tex.wrapS = tex.wrapT = RepeatWrapping
  tex.magFilter = LinearFilter
  tex.minFilter = LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

export interface BannerCloth {
  color: DataTexture
  normal: DataTexture
}

/** A banner's cloth: woven ground, a double border and the faction's mark, with its own weave relief. */
export function makeBannerCloth(faction: FactionId, ground: number, mark: number, size: number): BannerCloth {
  const w = size
  const h = size * 2
  const color = new Uint8Array(w * h * 4)
  const n = noise(4242)
  const rgb = (hex: number): number[] => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]
  const g = rgb(ground)
  const m = rgb(mark)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w
      const v = (y + 0.5) / h
      const e = Math.min(u, 1 - u, v * 2, (1 - v) * 2)
      const border = smooth(0.035, 0.045, e) * (1 - smooth(0.085, 0.095, e)) + smooth(0.115, 0.122, e) * (1 - smooth(0.135, 0.142, e))
      const sign = smooth(-0.01, 0.02, emblemAt(faction, (u - 0.5) * 2.9, (v - 0.56) * 5.8))
      const k = Math.max(border, sign)
      // Dirt creeps up from the hem, and sun bleaches the upper half a little.
      const wear = 0.8 + 0.2 * n(u, v, 9) - 0.24 * smooth(0.3, 0, v) * n(u, v, 17)
      const weave = 0.93 + 0.07 * Math.sin(x * 1.57) * Math.sin(y * 1.57)
      for (let c = 0; c < 3; c++) color[(y * w + x) * 4 + c] = clamp((g[c] + (m[c] - g[c]) * k) * wear * weave, 0, 255)
      color[(y * w + x) * 4 + 3] = 255
    }
  }
  const normals = new Uint8Array(128 * 128 * 4)
  const cloth = painter('cloth', faction)
  paint(128, cloth.bump, cloth.at, normals, 0)
  for (let i = 0; i < 128 * 128; i++) {
    normals[i * 4 + 2] = 230
    normals[i * 4 + 3] = 255
  }
  const make = (data: Uint8Array<ArrayBuffer>, tw: number, th: number): DataTexture => {
    const t = new DataTexture(data, tw, th, RGBAFormat)
    t.wrapS = t.wrapT = RepeatWrapping
    t.magFilter = LinearFilter
    t.minFilter = LinearMipmapLinearFilter
    t.generateMipmaps = true
    t.anisotropy = 4
    t.needsUpdate = true
    return t
  }
  const map = make(color, w, h)
  map.colorSpace = SRGBColorSpace
  const normal = make(normals, 128, 128)
  return { color: map, normal }
}
