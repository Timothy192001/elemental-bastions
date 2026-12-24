// The yard's materials: every surface is painted here from noise, as colour, normal and roughness maps that tile. No
// files, no canvas (it runs in node too), and the same faction and seed always paint the same.
import * as THREE from 'three'
import { FACTION_COLORS, clamp, makeRng, type FactionId } from '../../core/index.ts'
import { BASE_THEMES } from '../../layout/index.ts'

export type SurfaceId = 'earth' | 'stone' | 'timber' | 'iron' | 'straw' | 'mat' | 'hide' | 'banner'
export const SURFACE_IDS: readonly SurfaceId[] = ['earth', 'stone', 'timber', 'iron', 'straw', 'mat', 'hide', 'banner']

/** Metres one repeat covers (the banner covers itself once). */
export const TILE: Readonly<Record<SurfaceId, number>> = { earth: 4, stone: 1.6, timber: 1.1, iron: 0.7, straw: 0.6, mat: 0.8, hide: 1, banner: 1 }

type Rgb = readonly [number, number, number]
interface Texel { h: number; r: number; g: number; b: number; rough: number }
type Paint = (u: number, v: number, o: Texel) => void

const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
const fract = (v: number): number => v - Math.floor(v)

/** Noise that repeats every `cells` cells over 0..1 (0..1 out). */
type Noise = (u: number, v: number, cellsU: number, cellsV: number, octaves?: number) => number
function makeNoise(seed: number): Noise {
  const rng = makeRng(seed)
  const grid = Float32Array.from({ length: 4096 }, () => rng())
  const at = (x: number, y: number, k: number): number => grid[(Math.imul(x, 73) ^ Math.imul(y, 179) ^ Math.imul(k, 947)) & 4095]
  return (u, v, cu, cv, octaves = 1) => {
    let sum = 0
    let all = 0
    let w = 1
    for (let o = 0; o < octaves; o++) {
      const x = fract(u) * cu
      const y = fract(v) * cv
      const x0 = Math.floor(x)
      const y0 = Math.floor(y)
      const fx = x - x0
      const fy = y - y0
      const sx = fx * fx * (3 - 2 * fx)
      const sy = fy * fy * (3 - 2 * fy)
      const x1 = (x0 + 1) % cu
      const y1 = (y0 + 1) % cv
      sum += w * lerp(lerp(at(x0, y0, o), at(x1, y0, o), sx), lerp(at(x0, y1, o), at(x1, y1, o), sx), sy)
      all += w
      w *= 0.5
      cu *= 2
      cv *= 2
    }
    return sum / all
  }
}

const rgb = (hex: number): Rgb => [(hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255]
const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
const put = (o: Texel, c: Rgb, k: number): void => {
  o.r = c[0] * k
  o.g = c[1] * k
  o.b = c[2] * k
}

interface Look { earth: Rgb; grit: Rgb; stone: Rgb; joint: Rgb; timber: Rgb; iron: Rgb; mat: Rgb; course: number; block: number }
const LOOKS: Readonly<Record<FactionId, Look>> = {
  stone: { earth: [0.44, 0.38, 0.3], grit: [0.58, 0.54, 0.46], stone: [0.5, 0.51, 0.48], joint: [0.26, 0.27, 0.21], timber: [0.42, 0.3, 0.19], iron: [0.3, 0.3, 0.31], mat: [0.5, 0.46, 0.33], course: 4, block: 2 },
  flame: { earth: [0.29, 0.25, 0.23], grit: [0.44, 0.38, 0.34], stone: [0.235, 0.225, 0.235], joint: [0.1, 0.085, 0.08], timber: [0.31, 0.2, 0.14], iron: [0.2, 0.19, 0.2], mat: [0.42, 0.27, 0.2], course: 3, block: 3 },
  gale: { earth: [0.56, 0.52, 0.4], grit: [0.7, 0.67, 0.56], stone: [0.76, 0.74, 0.67], joint: [0.5, 0.47, 0.4], timber: [0.63, 0.52, 0.36], iron: [0.46, 0.47, 0.49], mat: [0.6, 0.59, 0.5], course: 4, block: 2 },
  tide: { earth: [0.55, 0.53, 0.47], grit: [0.74, 0.74, 0.7], stone: [0.7, 0.75, 0.77], joint: [0.38, 0.45, 0.48], timber: [0.47, 0.39, 0.3], iron: [0.34, 0.38, 0.41], mat: [0.34, 0.42, 0.45], course: 4, block: 2 },
}

/** Each faction's own sign, 0..1 inside it, in a square from -1 to 1 (y up). Drawn for this game. */
export function sigil(faction: FactionId, x: number, y: number): number {
  const d = Math.hypot(x, y)
  const ring = smooth(0.05, 0.025, Math.abs(d - 0.92))
  const edge = 0.02
  let s = 0
  if (faction === 'stone') {
    // two peaks standing in a split block
    const peak = (cx: number, base: number, top: number, w: number): number => smooth(edge, -edge, Math.abs(x - cx) / w - (top - y) / (top - base)) * smooth(base - edge, base + edge, y)
    s = Math.max(peak(-0.18, -0.3, 0.62, 0.52), peak(0.34, -0.3, 0.3, 0.36)) * (1 - smooth(0.05, 0.03, Math.abs(y - 0.12 + x * 0.35)))
    s = Math.max(s, smooth(0.1, 0.07, Math.abs(y + 0.5)) * smooth(0.6, 0.56, Math.abs(x)))
  } else if (faction === 'flame') {
    // three tongues out of one ember
    const tongue = (cx: number, lean: number, top: number, w: number): number => {
      const v = (y + 0.55) / (top + 0.55)
      if (v < 0 || v > 1) return 0
      const mid = cx + lean * v * v + Math.sin(v * 4.4) * 0.06
      return smooth(edge, -edge, Math.abs(x - mid) - w * Math.sin(Math.PI * Math.pow(v, 0.55)) * (1 - v * 0.35))
    }
    s = Math.max(tongue(0, 0.08, 0.78, 0.25), tongue(-0.34, -0.12, 0.34, 0.16), tongue(0.34, 0.14, 0.42, 0.16))
    s *= 1 - smooth(0.15, 0.12, Math.hypot(x, (y + 0.24) * 0.8))
  } else if (faction === 'tide') {
    // three rollers under one crest
    for (let i = 0; i < 3; i++) {
      const mid = -0.46 + i * 0.33 + Math.sin(x * 5.2 + i * 1.9) * 0.1
      s = Math.max(s, smooth(0.085, 0.055, Math.abs(y - mid)) * smooth(0.74 - i * 0.1, 0.68 - i * 0.1, Math.abs(x)))
    }
    s = Math.max(s, smooth(0.13, 0.1, Math.hypot(x - 0.18, y - 0.56)))
  } else {
    // three streams curling off one gust
    for (let i = 0; i < 3; i++) {
      const a = Math.atan2(y, x) + (i * Math.PI * 2) / 3
      const w = fract((a - d * 3.1) / (Math.PI * 2)) - 0.5
      s = Math.max(s, smooth(0.3, 0.24, Math.abs(w) * d * 6) * smooth(0.14, 0.2, d) * smooth(0.76, 0.7, d))
    }
  }
  return Math.max(ring, s)
}

function painter(id: SurfaceId, faction: FactionId, noise: Noise): Paint {
  const L = LOOKS[faction]
  const colors = FACTION_COLORS[faction]
  const main = rgb(colors.main)
  const dark = rgb(colors.dark)
  const theme = BASE_THEMES[faction].palette
  /** Rounded stones strewn in cells: how far one stands out here (0-1) and its own tone. */
  const pebbles = (u: number, v: number, cells: number, share: number): readonly [number, number] => {
    const x = fract(u) * cells
    const y = fract(v) * cells
    let out = 0
    let tone = 0
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = Math.floor(x) + i
      const cy = Math.floor(y) + j
      const k = ((cy + cells) % cells) * cells + ((cx + cells) % cells)
      const own = fract(Math.sin(k * 12.9898 + cells) * 43758.5453)
      if (own > share) continue
      const a = fract(own * 971.3 + 0.1)
      const b = fract(own * 531.7 + 0.3)
      const turn = own * 900
      const dx = x - cx - 0.25 - a * 0.5
      const dy = y - cy - 0.25 - b * 0.5
      const px = dx * Math.cos(turn) + dy * Math.sin(turn)
      const py = (dy * Math.cos(turn) - dx * Math.sin(turn)) * (1.1 + a * 0.7)
      const size = 0.16 + b * 0.26
      const h = 1 - (px * px + py * py) / (size * size)
      if (h > out) {
        out = h
        tone = a
      }
    }
    return [Math.sqrt(out), tone]
  }
  switch (id) {
    case 'earth': return (u, v, o) => {
      const broad = noise(u, v, 3, 3, 4)
      const fine = noise(u + 0.31, v, 40, 40, 3)
      // trodden hollows, and pebbles that stand out of them
      const tread = noise(u, v + 0.17, 11, 11, 2)
      const [big, bigTone] = pebbles(u, v, 30, 0.13)
      const [small, smallTone] = pebbles(u + 0.37, v + 0.11, 74, 0.3)
      const stone = Math.max(big, small * 0.55)
      const sand = noise(u, v + 0.4, 190, 190, 2)
      // it has dried and split only here and there, in hairlines
      const crack = smooth(0.012, 0, Math.abs(noise(u, v, 9, 9, 4) - 0.5)) * smooth(0.6, 0.72, noise(u + 0.7, v, 4, 4, 2))
      o.h = broad * 0.5 + tread * 0.5 + fine * 0.22 + sand * 0.1 + stone * 0.26 - crack * 0.12
      const base = mixRgb(mixRgb(L.earth, rgb(theme.ground), 0.25), L.grit, smooth(0.5, 0.85, broad) * 0.4)
      const c = mixRgb(base, L.grit, smooth(0.05, 0.4, stone) * 0.6)
      const tone = big > small * 0.55 ? bigTone : smallTone
      put(o, c, (0.6 + tread * 0.24 + fine * 0.26 + (sand - 0.5) * 0.3) * (1 - crack * 0.3) * lerp(1, 0.72 + tone * 0.4, smooth(0.05, 0.4, stone)))
      o.rough = 0.97 - tread * 0.05 - smooth(0.1, 0.5, stone) * 0.12
    }
    case 'stone': return (u, v, o) => {
      const course = Math.floor(v * L.course)
      const shift = course % 2 ? 0.5 / L.block : 0
      const x = fract(u + shift) * L.block
      const y = fract(v) * L.course
      const block = Math.floor(x) + course * 7
      const wob = (noise(u, v, 16, 16, 2) - 0.5) * 0.07
      const inX = Math.min(fract(x), 1 - fract(x)) / L.block + wob * 0.18
      const inY = Math.min(fract(y), 1 - fract(y)) / L.course + wob * 0.18
      const face = smooth(0.006, 0.03, Math.min(inX, inY))
      const grain = noise(u, v, 30, 30, 4)
      const pits = smooth(0.3, 0.16, noise(u + 0.4, v, 48, 48, 2))
      const chisel = Math.sin((u * 0.6 + v) * 190 + block * 2) * 0.03
      const own = fract(Math.sin(block * 91.7) * 437.5)
      o.h = face * (0.75 + own * 0.14) + grain * 0.2 * face - pits * 0.12 + chisel * face
      const moss = faction === 'stone' ? smooth(0.52, 0.72, noise(u, v + 0.3, 5, 5, 4)) * (1 - face * 0.55) : 0
      let c = mixRgb(L.joint, L.stone, face)
      c = mixRgb(c, [0.25, 0.32, 0.14], moss * 0.75)
      put(o, c, (0.78 + own * 0.2 + (grain - 0.5) * 0.35) * (1 - pits * 0.25))
      o.rough = lerp(0.96, faction === 'tide' ? 0.62 : faction === 'flame' ? 0.7 : 0.82, face) + (grain - 0.5) * 0.15
    }
    case 'timber': return (u, v, o) => {
      // the grain runs along u: long fibres, a few knots, and checks where it has dried
      const bow = (noise(u, v, 2, 3, 2) - 0.5) * 0.12
      const rings = noise(u, v + bow, 2, 26, 3)
      const fibre = noise(u, v + bow, 6, 110, 2)
      const kx = fract(u - 0.63) - 0.5
      const ky = fract(v - 0.32) - 0.5
      const knot = smooth(0.075, 0.02, Math.hypot(kx * 0.7, ky + Math.sin(u * 6.28) * 0.012))
      const check = smooth(0.035, 0, Math.abs(noise(u + 0.2, v, 3, 34) - 0.5)) * smooth(0.55, 0.75, noise(u, v, 4, 5))
      o.h = rings * 0.16 + fibre * 0.62 - check * 0.7 - knot * 0.2
      const c = mixRgb(L.timber, [L.timber[0] * 0.42, L.timber[1] * 0.36, L.timber[2] * 0.3], clamp(knot * 0.85 + check * 0.75, 0, 1))
      put(o, c, 0.76 + rings * 0.2 + (fibre - 0.5) * 0.62)
      o.rough = 0.78 + (fibre - 0.5) * 0.25 + check * 0.15
    }
    case 'iron': return (u, v, o) => {
      // hammered: shallow facets, dark scale, rust in the low places
      const facet = noise(u, v, 13, 13)
      const scale = noise(u, v, 34, 34, 3)
      const rust = smooth(0.58, 0.8, noise(u + 0.6, v, 6, 6, 4)) * 0.6
      o.h = facet * 0.5 + scale * 0.12 + rust * 0.08
      put(o, mixRgb(L.iron, [0.36, 0.17, 0.08], rust), 0.85 + facet * 0.35)
      o.rough = 0.36 + scale * 0.2 + rust * 0.4
    }
    case 'straw': return (u, v, o) => {
      const lean = (noise(u, v, 4, 4, 2) - 0.5) * 0.22
      const stalk = noise(u + lean, v, 90, 7, 2)
      const over = noise(u - lean * 0.8, v + 0.5, 58, 5, 2)
      const top = Math.max(stalk, over)
      o.h = top
      put(o, mixRgb([0.3, 0.22, 0.1], [0.8, 0.66, 0.37], smooth(0.35, 0.85, top)), 0.75 + noise(u, v, 5, 5, 2) * 0.4)
      o.rough = 0.92
    }
    case 'mat': return (u, v, o) => {
      // rush matting: bundles woven over and under
      const n = 12
      const x = u * n
      const y = v * n
      const over = (Math.floor(x) + Math.floor(y)) % 2 === 0
      const across = over ? fract(y) : fract(x)
      const along = over ? fract(x) : fract(y)
      const dome = Math.sin(Math.PI * across) * (0.6 + 0.4 * Math.sin(Math.PI * along))
      const rush = noise(over ? u : v, over ? v : u, 10, 120, 2)
      o.h = dome * 0.8 + rush * 0.25
      put(o, L.mat, 0.45 + dome * 0.45 + (rush - 0.5) * 0.45 + (noise(u, v, 4, 4, 3) - 0.5) * 0.25)
      o.rough = 0.9
    }
    case 'hide': return (u, v, o) => {
      // scraped skin below, the orders of the day in ink above (whoever wants none uses v under 0.5)
      const cloud = noise(u, v, 3, 3, 4)
      const pores = noise(u, v, 90, 90, 2)
      const stain = smooth(0.6, 0.78, noise(u + 0.2, v + 0.6, 4, 4, 3))
      let ink = 0
      if (v > 0.5) {
        const y = (v - 0.5) * 2
        const line = fract(y * 11)
        const at = Math.floor(y * 11)
        // rows of quick strokes, no real script, and one small plan of ranks
        const plan = y > 0.36 && y < 0.72
        const stroke = noise(u, at * 0.09, 46, 11) > 0.46 && noise(u, y, 9, 20) > 0.24
        if (!plan) ink = stroke && u > 0.12 && u < 0.86 - fract(at * 0.37) * 0.3 ? smooth(0.2, 0.3, line) * smooth(0.62, 0.5, line) : 0
        else {
          const cx = fract(u * 6) - 0.5
          const cy = fract((y - 0.36) * 8.4) - 0.5
          ink = u > 0.17 && u < 0.83 ? smooth(0.24, 0.19, Math.hypot(cx, cy)) * smooth(0.1, 0.14, Math.hypot(cx, cy)) : 0
        }
        ink *= 0.6 + pores * 0.5
      }
      o.h = pores * 0.3 + cloud * 0.4
      put(o, mixRgb(mixRgb([0.78, 0.69, 0.53], [0.52, 0.39, 0.24], stain * 0.6), [0.13, 0.1, 0.08], clamp(ink, 0, 1) * 0.85), 0.78 + cloud * 0.3)
      o.rough = 0.82
    }
    case 'banner': return (u, v, o) => {
      // twill, the sign in the faction's light colour, a darker border and a hem that has seen weather
      const weave = Math.sin((u * 190 + v * 380) * Math.PI) * 0.5 + 0.5
      const thread = noise(u, v, 140, 280)
      const worn = noise(u, v, 5, 10, 4)
      const inU = Math.min(u, 1 - u)
      const border = smooth(0.1, 0.09, inU) * smooth(0.045, 0.055, inU) + smooth(0.055, 0.05, Math.min(v, 1 - v)) * smooth(0.022, 0.027, Math.min(v, 1 - v))
      const sign = sigil(faction, (u - 0.5) * 2.75, (v - 0.6) * 5.5)
      let c: Rgb = faction === 'gale' ? mixRgb([0.72, 0.72, 0.68], main, 0.4) : mixRgb(main, dark, 0.35)
      const light: Rgb = faction === 'gale' ? [0.26, 0.36, 0.46] : faction === 'stone' ? [0.82, 0.8, 0.62] : faction === 'flame' ? [0.93, 0.68, 0.36] : [0.82, 0.92, 0.94]
      c = mixRgb(c, light, clamp(Math.max(sign, border * 0.8), 0, 1) * (0.78 + worn * 0.22))
      const mud = smooth(0.16, 0, v) * worn
      c = mixRgb(c, [0.3, 0.25, 0.19], mud * 0.8)
      o.h = weave * 0.35 + thread * 0.3 + sign * 0.12
      put(o, c, 0.72 + worn * 0.22 + thread * 0.14)
      o.rough = 0.9
    }
  }
}

/** Slope of the normal map: how deep the surface's relief reads. */
const RELIEF: Readonly<Record<SurfaceId, number>> = { earth: 3.2, stone: 4.5, timber: 2, iron: 1.4, straw: 3.5, mat: 3.2, hide: 1.2, banner: 1.1 }

export interface SurfaceMaps { map: THREE.DataTexture; normalMap: THREE.DataTexture; roughnessMap: THREE.DataTexture }

const toByte = (v: number): number => Math.round(clamp(v, 0, 1) * 255)
/** The maps are painted in the colours as seen, which is what an sRGB texture holds. */
export function paintSurface(id: SurfaceId, faction: FactionId, seed: number, size: number): SurfaceMaps {
  const w = size
  const h = id === 'banner' ? size * 2 : size
  const paint = painter(id, faction, makeNoise(seed * 7 + SURFACE_IDS.indexOf(id) * 101))
  const height = new Float32Array(w * h)
  const color = new Uint8Array(w * h * 4)
  const rough = new Uint8Array(w * h * 4)
  const normal = new Uint8Array(w * h * 4)
  const o: Texel = { h: 0, r: 0, g: 0, b: 0, rough: 1 }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      paint((x + 0.5) / w, (y + 0.5) / h, o)
      const i = y * w + x
      height[i] = o.h
      color[i * 4] = toByte(o.r)
      color[i * 4 + 1] = toByte(o.g)
      color[i * 4 + 2] = toByte(o.b)
      color[i * 4 + 3] = 255
      // three.js reads roughness from green, metalness from blue
      rough[i * 4] = 255
      rough[i * 4 + 1] = toByte(o.rough)
      rough[i * 4 + 2] = 255
      rough[i * 4 + 3] = 255
    }
  }
  const k = (RELIEF[id] * size) / 512
  for (let y = 0; y < h; y++) {
    const up = ((y + 1) % h) * w
    const down = ((y + h - 1) % h) * w
    for (let x = 0; x < w; x++) {
      const nx = (height[y * w + ((x + w - 1) % w)] - height[y * w + ((x + 1) % w)]) * k
      const ny = (height[down + x] - height[up + x]) * k
      const l = 1 / Math.hypot(nx, ny, 1)
      const i = (y * w + x) * 4
      normal[i] = toByte(nx * l * 0.5 + 0.5)
      normal[i + 1] = toByte(ny * l * 0.5 + 0.5)
      normal[i + 2] = toByte(l * 0.5 + 0.5)
      normal[i + 3] = 255
    }
  }
  const make = (data: Uint8Array<ArrayBuffer>, srgb = false): THREE.DataTexture => {
    const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.magFilter = THREE.LinearFilter
    t.minFilter = THREE.LinearMipmapLinearFilter
    t.generateMipmaps = true
    t.anisotropy = 4
    if (srgb) t.colorSpace = THREE.SRGBColorSpace
    t.needsUpdate = true
    return t
  }
  return { map: make(color, true), normalMap: make(normal), roughnessMap: make(rough) }
}

export interface Surfaces {
  materials: Readonly<Record<SurfaceId, THREE.MeshStandardMaterial>>
  /** Lamp glass and coals: glows, lights nothing. */
  glow: THREE.MeshBasicMaterial
  /** The banners' clock. */
  clock: { value: number }
}

interface Shared { surfaces: Surfaces; users: number }
const shared = new Map<string, Shared>()

/** One set of materials for every yard of a faction, seed and size; give it back with `release`. */
export function takeSurfaces(faction: FactionId, seed: number, size: number): { surfaces: Surfaces; release: () => void } {
  // (a handful of paintings is plenty: neighbouring yards differ by what stands in them)
  const key = `${faction} ${seed & 1} ${size}`
  let s = shared.get(key)
  if (!s) shared.set(key, (s = { surfaces: makeSurfaces(faction, seed & 1, size), users: 0 }))
  const mine = s
  mine.users++
  let held = true
  return {
    surfaces: mine.surfaces,
    release() {
      if (!held) return
      held = false
      if (--mine.users > 0) return
      shared.delete(key)
      for (const m of Object.values(mine.surfaces.materials)) {
        m.map?.dispose()
        m.normalMap?.dispose()
        m.roughnessMap?.dispose()
        m.dispose()
      }
      mine.surfaces.glow.dispose()
    },
  }
}

/** Material sets alive now (for checks). */
export const surfaceSets = (): number => shared.size

function makeSurfaces(faction: FactionId, seed: number, size: number): Surfaces {
  const clock = { value: 0 }
  const materials = {} as Record<SurfaceId, THREE.MeshStandardMaterial>
  for (const id of SURFACE_IDS) {
    const big = id === 'earth' || id === 'stone'
    const maps = paintSurface(id, faction, seed, big ? size : Math.min(256, size))
    const m = new THREE.MeshStandardMaterial({ ...maps, vertexColors: true, roughness: 1, metalness: id === 'iron' ? 0.85 : 0, name: `training-yard-${id}` })
    if (id === 'banner') {
      m.side = THREE.DoubleSide
      sway(m, clock)
    }
    materials[id] = m
  }
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(BASE_THEMES[faction].palette.glow).multiplyScalar(1.6), name: 'training-yard-glow' })
  return { materials, glow, clock }
}

/** Cloth hangs still at its rod and moves more the further down (`uv.y` 1 at the top; past 1: pinned flat). */
function sway(m: THREE.Material, clock: { value: number }): void {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uYardClock = clock
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uYardClock;')
      .replace('#include <begin_vertex>', `vec3 transformed = vec3(position);
  {
    float yFree = max(0.0, 1.0 - uv.y);
    float yAt = uYardClock * 1.7 + position.x * 0.9 + position.z * 1.3;
    float yWave = sin(yAt - uv.y * 5.0) * 0.6 + sin(yAt * 0.43 + uv.x * 2.0) * 0.4;
    transformed += normal * yWave * yFree * yFree * 0.16;
  }`)
  }
  m.customProgramCacheKey = () => 'training-yard-cloth'
}
