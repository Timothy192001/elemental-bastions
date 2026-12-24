// One painted picture for everything the people wear and hold beside their robes: six surfaces in a 3 x 2 sheet, as
// colour, normal and roughness/metal maps. Made from noise (no files, no canvas), the same for the same faction.
import * as THREE from 'three'
import { FACTION_COLORS, FACTION_IDS, clamp, makeRng, type FactionId } from '../../core/index.ts'

export type SurfaceId = 'leather' | 'cloth' | 'wood' | 'iron' | 'brass' | 'paper'
const SHEET: readonly SurfaceId[] = ['leather', 'cloth', 'wood', 'iron', 'brass', 'paper']
const CELL = 256
const W = CELL * 3
const H = CELL * 2

/** u, v 0..1 on a surface to its place in the sheet, kept off the cell's edge. */
export function onSheet(id: SurfaceId, u: number, v: number): [number, number] {
  const i = SHEET.indexOf(id)
  const k = (x: number): number => 0.03 + 0.94 * clamp(x, 0, 1)
  return [((i % 3) + k(u)) / 3, (Math.floor(i / 3) + k(v)) / 2]
}

type Rgb = [number, number, number]
const rgb = (hex: number): Rgb => [(hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255]
const mix = (a: number, b: number, k: number): number => a + (b - a) * k
const step = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/** The faction's cloth, its trim, and how dark its leather is. */
const DYES: Readonly<Record<FactionId, { cloth: Rgb; trim: Rgb; leather: Rgb }>> = {
  stone: { cloth: [0.27, 0.33, 0.21], trim: [0.72, 0.6, 0.34], leather: [0.36, 0.24, 0.15] },
  flame: { cloth: [0.4, 0.09, 0.08], trim: [0.8, 0.56, 0.24], leather: [0.24, 0.15, 0.11] },
  gale: { cloth: [0.6, 0.63, 0.64], trim: [0.78, 0.68, 0.42], leather: [0.45, 0.34, 0.23] },
  tide: { cloth: [0.12, 0.27, 0.42], trim: [0.78, 0.82, 0.84], leather: [0.31, 0.24, 0.19] },
}

export interface Trade {
  material: THREE.MeshStandardMaterial
  dispose(): void
}

export function tradeMaterial(faction: FactionId): Trade {
  const rng = makeRng(7 + FACTION_IDS.indexOf(faction))
  const grid = Float32Array.from({ length: 4096 }, () => rng())
  const at = (x: number, y: number): number => grid[((y & 63) << 6) | (x & 63)]
  const noise = (x: number, y: number, octaves = 1): number => {
    let sum = 0
    let all = 0
    for (let o = 0, w = 1; o < octaves; o++, w *= 0.5, x *= 2.03, y *= 2.03) {
      const ix = Math.floor(x)
      const iy = Math.floor(y)
      const fx = step(0, 1, x - ix)
      const fy = step(0, 1, y - iy)
      sum += w * mix(mix(at(ix, iy), at(ix + 1, iy), fx), mix(at(ix, iy + 1), at(ix + 1, iy + 1), fx), fy)
      all += w
    }
    return sum / all
  }
  const dye = DYES[faction]
  const accent = rgb(FACTION_COLORS[faction].main)
  /** height, colour, roughness, metal */
  const paint = (id: SurfaceId, u: number, v: number): [number, Rgb, number, number] => {
    const edge = Math.min(u, v, 1 - u, 1 - v)
    if (id === 'leather') {
      const grain = noise(u * 46, v * 46, 2)
      const pore = step(0.62, 0.8, noise(u * 90 + 9, v * 90))
      const wear = noise(u * 4, v * 5, 4)
      // a seam along the edge, stitch by stitch
      const seam = step(0.012, 0.004, Math.abs(edge - 0.045)) * step(0.25, 0.4, Math.abs((((u + v) * 38) % 1) - 0.5) * 2)
      const scorch = step(0.62, 0.78, noise(u * 7 + 3, v * 7, 3))
      const k = (0.7 + 0.5 * wear + 0.12 * grain) * (1 - 0.35 * scorch) * (edge < 0.02 ? 0.7 : 1)
      const c: Rgb = [dye.leather[0] * k + seam * 0.3, dye.leather[1] * k + seam * 0.25, dye.leather[2] * k + seam * 0.18]
      return [grain * 0.5 - pore * 0.25 + seam * 0.9 + wear * 0.6, c, clamp(0.78 - 0.25 * step(0.5, 0.8, wear) + 0.1 * grain, 0.4, 1), 0]
    }
    if (id === 'cloth') {
      // v 0: the hem. A woven band above it, then plain weave
      const warp = Math.abs(Math.sin(u * CELL * 0.5 * Math.PI)) * 0.5 + Math.abs(Math.sin(v * CELL * 0.5 * Math.PI)) * 0.5
      const fade = 0.8 + 0.32 * noise(u * 5, v * 5, 4)
      const band = step(0.05, 0.06, v) * step(0.2, 0.19, v)
      const x = ((u * 14) % 1) - 0.5
      const y = (v - 0.125) / 0.07
      const motif = step(0.12, 0.04, Math.abs(Math.abs(x) * 2 + Math.abs(y) - 0.72)) + step(0.2, 0.1, Math.hypot(x * 2, y))
      const line = step(0.008, 0.003, Math.abs(v - 0.06)) + step(0.008, 0.003, Math.abs(v - 0.19))
      const gold = clamp(band * motif + line, 0, 1)
      const base: Rgb = band > 0.5 ? [mix(dye.cloth[0], accent[0], 0.25) * 0.6, mix(dye.cloth[1], accent[1], 0.25) * 0.6, mix(dye.cloth[2], accent[2], 0.25) * 0.6] : dye.cloth
      const k = fade * (0.86 + 0.2 * warp)
      return [warp * 0.45 + gold * 0.8 + noise(u * 9, v * 9, 2) * 0.4, [mix(base[0] * k, dye.trim[0] * k, gold), mix(base[1] * k, dye.trim[1] * k, gold), mix(base[2] * k, dye.trim[2] * k, gold)], 0.92 - gold * 0.35, 0]
    }
    if (id === 'wood') {
      const g = noise(u * 26 + noise(u * 3, v * 2, 2) * 3, v * 2.5, 3)
      const k = 0.62 + 0.6 * g
      return [g, [0.44 * k, 0.29 * k, 0.17 * k], 0.62 + 0.2 * g, 0]
    }
    if (id === 'iron') {
      const dent = noise(u * 11, v * 11, 3)
      const scale = step(0.55, 0.75, noise(u * 17 + 5, v * 17, 3))
      const k = 0.75 + 0.35 * dent
      return [dent * 1.2 - scale * 0.3, [mix(0.34, 0.2, scale) * k, mix(0.34, 0.17, scale) * k, mix(0.355, 0.15, scale) * k], mix(0.38, 0.8, scale), mix(1, 0.45, scale)]
    }
    if (id === 'brass') {
      const tarnish = step(0.45, 0.8, noise(u * 8, v * 8, 4))
      return [noise(u * 30, v * 30) * 0.2, [mix(0.78, 0.4, tarnish), mix(0.57, 0.33, tarnish), mix(0.27, 0.2, tarnish)], mix(0.26, 0.62, tarnish), mix(1, 0.75, tarnish)]
    }
    // paper: lines of ink with a margin
    const fibre = noise(u * 40, v * 40, 2)
    const row = (v * 15) % 1
    const word = noise(u * 24 + Math.floor(v * 15) * 7.3, Math.floor(v * 15) * 3.1) > 0.4 ? 1 : 0
    const stroke = noise(u * 150, v * 110) > 0.42 ? 1 : 0
    const ink = edge > 0.1 && Math.abs(u - 0.5) > 0.04 && row > 0.35 && row < 0.72 ? word * stroke * 0.7 : 0
    const k = (0.86 + 0.14 * fibre) * (1 - 0.25 * step(0.08, 0, edge)) * (1 - 0.35 * step(0.03, 0, Math.abs(u - 0.5)))
    return [fibre * 0.3, [0.85 * k * (1 - ink), 0.78 * k * (1 - ink), 0.62 * k * (1 - ink * 0.9)], 0.95, 0]
  }

  const color = new Uint8Array(W * H * 4)
  const normal = new Uint8Array(W * H * 4)
  const rough = new Uint8Array(W * H * 4)
  const height = new Float32Array(CELL * CELL)
  SHEET.forEach((id, n) => {
    const x0 = (n % 3) * CELL
    const y0 = Math.floor(n / 3) * CELL
    for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {
      const [h, c, r, m] = paint(id, x / (CELL - 1), y / (CELL - 1))
      height[y * CELL + x] = h
      const o = ((y0 + y) * W + x0 + x) * 4
      for (let k = 0; k < 3; k++) color[o + k] = Math.round(255 * clamp(c[k], 0, 1))
      color[o + 3] = 255
      rough[o + 1] = Math.round(255 * r)
      rough[o + 2] = Math.round(255 * m)
      rough[o + 3] = 255
    }
    const deep = id === 'paper' ? 0.6 : 1.5
    for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {
      const get = (a: number, b: number): number => height[clamp(b, 0, CELL - 1) * CELL + clamp(a, 0, CELL - 1)]
      const dx = (get(x - 1, y) - get(x + 1, y)) * deep
      const dy = (get(x, y - 1) - get(x, y + 1)) * deep
      const k = 1 / Math.hypot(dx, dy, 1)
      const o = ((y0 + y) * W + x0 + x) * 4
      normal[o] = Math.round(127.5 + 127.5 * dx * k)
      normal[o + 1] = Math.round(127.5 + 127.5 * dy * k)
      normal[o + 2] = Math.round(127.5 + 127.5 * k)
      normal[o + 3] = 255
    }
  })
  const picture = (data: Uint8Array<ArrayBuffer>, srgb: boolean): THREE.DataTexture => {
    const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat)
    if (srgb) t.colorSpace = THREE.SRGBColorSpace
    t.magFilter = THREE.LinearFilter
    t.minFilter = THREE.LinearMipmapLinearFilter
    t.generateMipmaps = true
    t.anisotropy = 4
    t.needsUpdate = true
    return t
  }
  const map = picture(color, true)
  const normalMap = picture(normal, false)
  const rm = picture(rough, false)
  const material = new THREE.MeshStandardMaterial({ name: 'npc-trade', map, normalMap, roughnessMap: rm, metalnessMap: rm, roughness: 1, metalness: 1, side: THREE.DoubleSide })
  return { material, dispose() { for (const x of [map, normalMap, rm, material]) x.dispose() } }
}
