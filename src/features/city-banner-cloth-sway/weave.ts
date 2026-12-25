// Paints one faction's cloth: threads, braid, cords, appliqué emblem, frieze, stains and a frayed hem. Worked out point by
// point in metres, so it also runs in node; in the page the pictures are canvases. All three kinds share one picture.
import * as THREE from 'three'
import { DistanceField, emblemShapes } from '../../bases/city-details/banners-emblems-water/emblems.ts'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { KINDS, LOOKS, SIZES, type ClothKind } from './looks.ts'

/** Columns of the picture, in 1024ths: a kind each with a margin round it, then plain gold and plain iron for the bars. */
export const COLUMNS: Readonly<Record<ClothKind | 'gold' | 'iron', readonly [from: number, wide: number]>> = {
  tapestry: [8, 464], banner: [488, 296], pennant: [800, 168], gold: [976, 24], iron: [1000, 24],
}

const clamp = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)
const step = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}
const mix = (a: number, b: number, k: number): number => a + (b - a) * k
/** 1 within `half` of 0, soft over `soft` */
const line = (v: number, half: number, soft: number): number => 1 - step(half - soft, half + soft, Math.abs(v))
const wrap = (v: number): number => v - Math.floor(v)
/** 0 at a whole number, 0.5 between two */
const off = (v: number): number => Math.abs(wrap(v + 0.5) - 0.5)

/** Soft noise over a grid of `n` cells that repeats at 1 both ways. */
function noise(rnd: () => number, n: number): (u: number, v: number) => number {
  const g = Float32Array.from({ length: n * n }, rnd)
  return (u, v) => {
    const x = wrap(u) * n
    const y = wrap(v) * n
    const [i, j] = [Math.floor(x), Math.floor(y)]
    const [a, b] = [step(0, 1, x - i), step(0, 1, y - j)]
    const [i1, j1] = [(i + 1) % n, (j + 1) % n]
    return mix(mix(g[j * n + i], g[j * n + i1], a), mix(g[j1 * n + i], g[j1 * n + i1], a), b)
  }
}

/** Where the cloth ends: metres above its lowest point. `u` -1..1 across. */
export function hemLine(faction: FactionId, kind: ClothKind, u: number): number {
  const a = Math.abs(u)
  if (kind === 'tapestry') return 0.13
  // a swallow's tail
  if (kind === 'pennant') return 0.05 + 0.62 * (1 - a) ** 1.1
  if (faction === 'stone') return 0.1 + (a > 0.66 ? 0.26 : a > 0.33 ? 0.13 : 0)
  if (faction === 'flame') return 0.1 + 0.34 * off(u * 1.5 + 0.5)
  if (faction === 'tide') return 0.1 + 0.16 * (1 - Math.sqrt(1 - (2 * off(u * 1.5)) ** 2))
  return 0.1 + 0.36 * a ** 1.4
}

/** The faction's own frieze: courses of stone, tongues of fire, rolling water, streaming air. `t` 0 top .. 1 bottom. */
function frieze(faction: FactionId, x: number, t: number, soft: number): number {
  if (t < 0 || t > 1) return 0
  if (faction === 'stone') {
    const row = Math.min(2, Math.floor(t * 3))
    const inBlock = Math.min(off(t * 3) * 0.11, off(x / 0.3 + (row % 2) * 0.5) * 0.3)
    return step(0.008, 0.008 + soft * 2, inBlock)
  }
  if (faction === 'flame') {
    const w = 2 * off(x / 0.22)
    return Math.max(step(0, 0.09, t - (0.06 + 0.8 * w ** 0.7)) * step(0, 0.09, 0.34 + 0.66 * w ** 0.6 + 0.3 * t - t * 0.5), step(0.86, 0.92, t))
  }
  if (faction === 'tide') return Math.max(...[0.2, 0.5, 0.8].map((y, i) => line(t - y - 0.11 * Math.sin((x / 0.44 + i * 0.25) * Math.PI * 2), 0.055 + 0.03 * Math.cos((x / 0.44 + i * 0.25) * Math.PI * 2), 0.03)))
  return Math.max(...[0, 1, 2].map((i) => {
    const run = wrap(x / 0.62 + i * 0.37)
    return line(t - 0.2 - i * 0.3 + 0.16 * (run - 0.4) ** 2, 0.075 * step(0, 0.35, run) * (1 - step(0.82, 1, run)), 0.025)
  }))
}

const bytes = (hex: string): readonly number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

export interface ClothPixels {
  size: number
  /** sRGB; the way the surface leans; red: is there cloth, green: roughness, blue: metal */
  color: Uint8ClampedArray<ArrayBuffer>
  normal: Uint8ClampedArray<ArrayBuffer>
  surface: Uint8ClampedArray<ArrayBuffer>
}

/** The painter, a row at a time. */
export function* weaveRows(faction: FactionId, size: number): Generator<number, ClothPixels> {
  const look = LOOKS[faction]
  const [field, thread, gold, iron, dust] = [look.field, look.thread, look.gold, look.iron, look.dust].map(bytes)
  const [braid, cord] = look.braid === 'gold' ? [gold, iron] : [iron, gold]
  // (iron as dark as the tokens' would be a hole in the cloth)
  const lift = (c: readonly number[]): readonly number[] => (c === iron ? c.map((v) => v * 0.75 + 62) : c)
  const [braidC, cordC, ironC] = [lift(braid), lift(cord), lift(iron)]
  const emblem = new DistanceField(emblemShapes(faction), 128)
  const rnd = makeRng(FACTIONS_SEED[faction])
  const [broad, fine] = [noise(rnd, 5), noise(rnd, 37)]
  const loose = Float32Array.from({ length: 4096 }, rnd)

  const N = size * size
  const color = new Uint8ClampedArray(N * 4)
  const normal = new Uint8ClampedArray(N * 4)
  const surface = new Uint8ClampedArray(N * 4)
  const height = new Float32Array(N)
  const K = size / 1024

  // what one point is made of
  let [r, g, b] = [0, 0, 0]
  let [rough, metal, tall, there] = [0, 0, 0, 1]
  const lay = (c: readonly number[], k: number, ro: number, me: number, up: number): void => {
    if (k <= 0) return
    r = mix(r, c[0], k)
    g = mix(g, c[1], k)
    b = mix(b, c[2], k)
    rough = mix(rough, ro, k)
    metal = mix(metal, me, k)
    tall = mix(tall, up, k)
  }

  const point = (kind: ClothKind, i: number, px: number, py: number): void => {
    const s = SIZES[kind]
    const H = s.head + s.middle + s.hem
    const [from, wide] = COLUMNS[kind]
    const pitch = s.width / (wide * K)
    const x = Math.min(s.width / 2, Math.max(-s.width / 2, ((i + 0.5) / (wide * K) - 0.5) * s.width))
    const y = ((py + 0.5) / size) * H
    const edge = s.width / 2 - Math.abs(x)
    const soft = pitch * 1.2
    /** 0 all through the middle, so that it repeats */
    const once = 1 - step(s.head - 0.3, s.head, y) * (1 - step(s.head + s.middle, s.head + s.middle + 0.3, y))
    // plain weave: over one, under one
    const over = (px ^ py) & 1
    const slub = fine(x * 1.3 + 0.2, y * 2)
    const worn = broad(x * 0.31 + 0.4, y * 2) - 0.5 + once * (broad(x * 0.4, y * 0.21 + 0.3) - 0.5)
    ;[r, g, b] = field
    rough = 0.88
    metal = 0
    tall = over * 0.34 + slub * 0.3
    // damask: the emblem again and again, small and tone in tone
    const row = Math.floor(y / 0.25)
    const cx = (wrap(x / 0.3 + (row % 2) * 0.5) - 0.5) * 2.9
    const cy = (0.5 - wrap(y / 0.25)) * 2.5
    const figure = 1 - step(-0.03, 0.07, emblem.at(cx, cy))
    const tone = 1 + figure * 0.24 + worn * 0.34 + (slub - 0.5) * 0.16 + over * 0.07
    r *= tone
    g *= tone
    b *= tone
    rough -= figure * 0.2
    tall += figure * 0.12

    // the frieze over the hem
    const low = s.head + s.middle
    const k = kind === 'tapestry' ? 1 : kind === 'banner' ? 0.8 : 0
    const inside = step(0.15 * mix(0.6, 1, k), 0.17 * mix(0.6, 1, k), edge)
    const satin = 0.55 + 0.12 * Math.sin((x + y) * 900)
    if (k) lay(thread, frieze(faction, x, (y - low - 0.16) / (0.31 * k), soft) * inside * 0.92, satin, 0.05, 0.75)
    else {
      // a pennant's chevrons, two to a middle: whole ones only
      const chevron = (y - s.head) / 0.25 + Math.abs(x) * 1.8
      if (chevron > -1 && chevron < s.middle / 0.25) lay(thread, line((off(chevron) - 0.5) * 0.25, 0.026, soft) * inside * 0.92, satin, 0.05, 0.75)
    }

    // the emblem: appliqué in satin thread, corded round its edge; on a tapestry in a braided ring
    const size0 = kind === 'tapestry' ? 0.56 : kind === 'banner' ? 0.43 : 0.215
    const at = kind === 'tapestry' ? 1.24 : kind === 'banner' ? 0.86 : 0.52
    const dy = at - y
    if (Math.abs(dy) < size0 * 1.6) {
      if (kind === 'tapestry') {
        const round = Math.hypot(x, dy)
        const angle = Math.atan2(dy, x) / (Math.PI * 2)
        lay([field[0] * 0.55, field[1] * 0.55, field[2] * 0.55], 1 - step(0.72, 0.73, round), 0.85, 0, 0.3)
        const plait = 0.5 + 0.5 * Math.cos((angle * 44 + (round - 0.77) * 9) * Math.PI * 2)
        const shade = 0.72 + 0.38 * plait
        lay([braidC[0] * shade, braidC[1] * shade, braidC[2] * shade], line(round - 0.77, 0.045, soft), 0.36 + 0.2 * (1 - plait), 0.85, 0.7 + plait * 0.6)
        lay(cordC, Math.max(line(round - 0.7, 0.01, soft), line(round - 0.84, 0.01, soft)), 0.4, 0.8, 1)
        // rays between ring and edge
        lay(thread, line((off(angle * 16) / 16) * Math.PI * 2 * round, 0.02 * (1 - step(0.87, 0.99, round)), soft) * step(0.86, 0.87, round) * (1 - step(0.97, 0.99, round)), satin, 0.05, 0.7)
      }
      const d = emblem.at(x / size0, dy / size0) * size0
      const sheen = 0.9 + 0.16 * Math.sin((x * 0.6 + y) * 420) + worn * 0.2
      lay([thread[0] * sheen, thread[1] * sheen, thread[2] * sheen], 1 - step(-soft, soft, d), 0.5, 0.08, 1.15)
      lay(gold, line(d - 0.004, 0.009, soft), 0.36, 0.85, 1.3)
    }

    // braid and cord: down both edges, across under the bar and round the frieze: all below
    // `low`, for what is above it repeats
    const kb = kind === 'pennant' ? 0.62 : 1
    const across = [0.27 * kb, ...(k ? [low + 0.095, low + 0.52 * k] : [])]
    const band = (v: number, along: number): void => {
      const plait = 0.5 + 0.5 * Math.cos((along / 0.0625 + Math.abs(v - 0.075 * kb) * 14) * Math.PI * 2)
      const shade = 0.72 + 0.38 * plait
      lay([braidC[0] * shade, braidC[1] * shade, braidC[2] * shade], line(v - 0.075 * kb, 0.035 * kb, soft), 0.34 + 0.22 * (1 - plait), 0.86, 0.7 + plait * 0.6)
      lay(cordC, line(v - 0.128 * kb, 0.008, soft), 0.4, 0.8, 0.95)
      // running stitch
      lay(thread, line(v - 0.024 * kb, 0.005, soft) * step(0.18, 0.24, off(along / 0.05)), 0.6, 0, 0.8)
    }
    for (const a of across) if (Math.abs(y - a) < 0.17 && edge > 0.075 * kb) band((y - a) * 0.72 + 0.075 * kb, x)
    band(edge, y)

    // where it ends
    const u = (x / s.width) * 2
    const end = H - hemLine(faction, kind, u)
    const warp = loose[(((i / Math.max(1, 2 * K)) | 0) * 7 + from) & 4095]
    there = 1
    const down = y - end
    if (kind === 'tapestry') {
      // bullion fringe, knotted at its head
      if (down > -0.02) {
        const strand = off(x / 0.028)
        lay(gold, 1, 0.42, 0.7, 0.4 + strand * 1.4)
        if (down > 0.012) there = strand > 0.17 && down < 0.08 + warp * 0.045 ? 1 : 0
      }
    } else {
      // a turned hem in cord, then what has worn away: warp threads with nothing across them
      lay(cordC, line(down + 0.06, 0.011, soft), 0.42, 0.7, 1)
      if (down > -0.03) lay([field[0] * 0.8 + 30, field[1] * 0.8 + 30, field[2] * 0.8 + 30], step(-0.03, 0.01, down) * 0.6, 0.95, 0, 0.3)
      if (down > -0.03 * warp) there = warp > 0.4 && down < 0.012 + 0.085 * ((warp - 0.4) / 0.6) ** 2 ? 1 : 0
    }
    // small tears low on the edges
    if (edge < 0.05 * broad(y * 3.1, x > 0 ? 0.2 : 0.7) * step(low, H, y) - 0.012) there = 0
    // loops for the bar: the head is cut into tabs
    if (y < 0.12 * kb && off((x / s.width) * (kind === 'pennant' ? 4 : 7) + (kind === 'pennant' ? 0 : 0.5)) > 0.3) there = 0

    // sun and rain: paler at the head, dust in the hem
    const grime = step(low, H, y) * clamp(0.34 + worn * 1.3)
    lay(dust, grime * 0.4, 0.95, metal * 0.6, tall)
    const sun = 1 + 0.1 * (1 - step(0, s.head * 0.8, y)) - 0.12 * step(low, H, y)
    r *= sun
    g *= sun
    b *= sun
  }

  for (let py = 0; py < size; py++) {
    for (const kind of KINDS) {
      const [from, wide] = COLUMNS[kind]
      const [a, z] = [Math.round((from - 8) * K), Math.round((from + wide + 8) * K)]
      for (let px = a; px < z; px++) {
        point(kind, px - from * K, px, py)
        put(px, py)
      }
    }
    for (let px = Math.round(976 * K); px < size; px++) {
      const isGold = px < 1000 * K
      ;[r, g, b] = isGold ? gold : ironC
      const worn = fine(px / 41, py / size) - 0.5
      rough = (isGold ? 0.34 : 0.5) + worn * 0.25
      metal = 0.9
      tall = worn * 0.3
      there = 1
      const shade = 0.9 + worn * 0.3
      r *= shade
      g *= shade
      b *= shade
      put(px, py)
    }
    if ((py & 7) === 7) yield (py + 1) / size
  }
  function put(px: number, py: number): void {
    const p = py * size + px
    const o = p * 4
    color[o] = r
    color[o + 1] = g
    color[o + 2] = b
    color[o + 3] = 255
    surface[o] = there * 255
    surface[o + 1] = clamp(rough) * 255
    surface[o + 2] = clamp(metal) * 255
    surface[o + 3] = 255
    height[p] = tall
  }

  // the relief's slopes (a canvas's first row is its top, and the texture's v runs up)
  const deep = 0.42 * Math.max(0.6, K)
  for (let py = 0; py < size; py++) {
    const [up, down] = [Math.max(0, py - 1) * size, Math.min(size - 1, py + 1) * size]
    for (let px = 0; px < size; px++) {
      const row = py * size
      const nx = (height[row + Math.max(0, px - 1)] - height[row + Math.min(size - 1, px + 1)]) * deep
      const ny = (height[down + px] - height[up + px]) * deep
      const l = 127.5 / Math.hypot(nx, ny, 1)
      const o = (row + px) * 4
      normal[o] = 127.5 + nx * l
      normal[o + 1] = 127.5 + ny * l
      normal[o + 2] = 127.5 + l
      normal[o + 3] = 255
    }
    if ((py & 63) === 63) yield 1
  }
  return { size, color, normal, surface }
}

const FACTIONS_SEED: Readonly<Record<FactionId, number>> = { stone: 611, flame: 612, tide: 613, gale: 614 }

export interface ClothMaps {
  map: THREE.Texture
  normalMap: THREE.Texture
  /** `there` in red, roughness in green, metalness in blue */
  surface: THREE.Texture
  dispose(): void
}

function texture(data: Uint8ClampedArray<ArrayBuffer>, size: number, srgb: boolean): THREE.Texture {
  let t: THREE.Texture
  if (typeof document === 'undefined') t = new THREE.DataTexture(new Uint8Array(data.buffer), size, size)
  else {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    canvas.getContext('2d')!.putImageData(new ImageData(data, size, size), 0, 0)
    t = new THREE.CanvasTexture(canvas)
  }
  t.flipY = true
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 8
  t.needsUpdate = true
  return t
}

const pause = (): Promise<void> => new Promise((done) => setTimeout(done, 0))

/** The three pictures, painted in slices of a few milliseconds. */
export async function weaveCloth(faction: FactionId, size: number): Promise<ClothMaps> {
  const rows = weaveRows(faction, size)
  let until = performance.now() + 8
  let at = rows.next()
  for (; !at.done; at = rows.next()) {
    if (performance.now() < until) continue
    await pause()
    until = performance.now() + 8
  }
  const { color, normal, surface } = at.value
  const maps = { map: texture(color, size, true), normalMap: texture(normal, size, false), surface: texture(surface, size, false) }
  return { ...maps, dispose: () => { for (const t of Object.values(maps)) t.dispose() } }
}
