// Carves one square of a faction's wall: coursed blocks of differing length with recessed mortar, chipped edges, beds,
// pits and stains. Tiles without a seam, the same for the same faction and size. Pure but for the textures at the end.
import * as THREE from 'three'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { Noise, smooth } from '../../bases/city-details/theme-kits/noise.ts'
import { TILE, WALL_LOOKS, type WallLook } from './looks.ts'

export interface Course {
  from: number
  to: number
  /** Where its upright joints stand, metres, rising; the last block runs on over the tile's edge. */
  cuts: number[]
}

/** The courses of one tile, from the foot up. No upright joint stands over the one below it. */
export function layCourses(look: WallLook, seed: number): Course[] {
  const rnd = makeRng(seed)
  const high = Array.from({ length: look.courses }, () => 1 + (rnd() - 0.5) * 2 * look.uneven)
  const sum = high.reduce((a, b) => a + b)
  const out: Course[] = []
  let y = 0
  for (const h of high) {
    const n = look.blocks[0] + Math.floor(rnd() * (look.blocks[1] - look.blocks[0] + 1))
    const below = out.at(-1)?.cuts ?? []
    const first = out[0]?.cuts ?? []
    // the last course lies under the first one of the next tile
    const near = out.length === look.courses - 1 ? [...below, ...first] : below
    let best: number[] = []
    let gap = -1
    for (let t = 0; t < 40; t++) {
      const shift = rnd()
      const cuts = Array.from({ length: n }, (_, i) => (((i + shift + (rnd() - 0.5) * 0.5) / n) % 1) * TILE).sort((a, b) => a - b)
      let least = TILE
      for (const a of cuts) for (const b of near) {
        const d = Math.abs(a - b)
        least = Math.min(least, d, TILE - d)
      }
      if (least > gap) [best, gap] = [cuts, least]
    }
    out.push({ from: y, to: (y += (h / sum) * TILE), cuts: best })
  }
  out[out.length - 1].to = TILE
  return out
}

export interface Pixels {
  color: Uint8Array<ArrayBuffer>
  /** red: heat in the joints; green: roughness; blue: large stains, read again by the weather */
  surface: Uint8Array<ArrayBuffer>
  normal: Uint8Array<ArrayBuffer>
}

type Rgb = readonly [number, number, number]
const rgb = (hex: number): Rgb => [(hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255]
const byte = (k: number): number => Math.round(255 * Math.min(1, Math.max(0, k)))
const mix = (a: number, b: number, k: number): number => a + (b - a) * k

/** `n`: pixels a side, a power of two. `rest` is awaited every few milliseconds, so the loading page goes on moving. */
export async function carvePixels(faction: FactionId, n: number, rest: () => Promise<void> = async () => {}): Promise<Pixels> {
  const look = WALL_LOOKS[faction]
  const seed = 4001 + faction.charCodeAt(0) * 53
  const courses = layCourses(look, seed)
  const noise = new Noise(seed)
  const [a, b] = look.stone.map(rgb)
  const odd = rgb(look.odd)
  const mortar = rgb(look.mortar)
  const worn = rgb(look.worn)
  const color = new Uint8Array(n * n * 4)
  const surface = new Uint8Array(n * n * 4)
  const normal = new Uint8Array(n * n * 4)
  const height = new Float32Array(n * n)
  // (a joint never thinner than the picture can show)
  const joint = Math.max(look.joint, (0.75 * TILE) / n)
  let since = performance.now()
  let j = 0
  for (let y = 0; y < n; y++) {
    if (performance.now() - since > 6) {
      await rest()
      since = performance.now()
    }
    const v = (y + 0.5) / n
    const my = v * TILE
    while (my >= courses[j].to) j++
    const { from, to, cuts } = courses[j]
    const rise = Math.min(my - from, to - my)
    let c = 0
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n
      const mx = u * TILE
      while (c < cuts.length && cuts[c] <= mx) c++
      const left = c ? cuts[c - 1] : cuts[cuts.length - 1] - TILE
      const right = c < cuts.length ? cuts[c] : cuts[0] + TILE
      const block = c % cuts.length
      const run = Math.min(mx - left, right - mx)
      const cloud = noise.fbm(u, v, 3, 3, 4, 3)
      const lump = noise.fbm(u, v, 14, 14, 3, 11) - 0.5
      const grain = noise.at(u, v, 128, 128, 5) - 0.5
      const speck = noise.at(u, v, 256, 256, 7) - 0.5
      const bed = noise.at(u + lump * 0.01, v + lump * 0.012, 5, 90, 9) - 0.5
      // corners a little round, edges chipped where the noise is strong
      const chip = Math.max(0, noise.at(u, v, 34, 34, 13) - 0.62) * 0.09 * look.ragged
      const corner = (run + rise) * 0.707 - 0.012
      const edge = Math.min(run, rise, corner) - joint - chip + (lump * 0.03 + grain * 0.008) * look.ragged
      const face = smooth(-0.006, 0.012, edge)
      const rim = face * (1 - smooth(0.012, 0.05, edge))
      const pit = look.pits * smooth(0.72, 0.9, noise.at(u, v, 150, 150, 17)) * face
      const tone = noise.cell(block, j, 21)
      const other = noise.cell(block, j, 23) > 0.8 ? 0.75 : 0
      const k = (n * y + x) * 4
      const light = 1 + (noise.cell(block, j, 25) - 0.5) * 0.16 + (cloud - 0.5) * 0.3 + lump * 0.22 + grain * 0.1 + speck * 0.1 + bed * 0.26 * look.beds - pit * 0.4
      const wear = Math.min(0.75, rim * (0.3 + Math.max(0, lump) * 1.8))
      const bedding = 1 + (cloud - 0.5) * 0.3 + grain * 0.24 + speck * 0.16
      // the shade in the joint's upper corner is the relief's; this is the dirt that gathers beside the block
      const crease = 1 - 0.3 * face * (1 - smooth(0, 0.02, edge))
      for (let i = 0; i < 3; i++) {
        const base = mix(mix(a[i], b[i], tone), odd[i], other)
        color[k + i] = byte(mix(mortar[i] * bedding, mix(base, worn[i], wear) * light * crease, face))
      }
      const heat = look.heat > 0 ? (1 - smooth(-0.004, 0.006, edge)) * smooth(1 - look.heat * 1.7, 1 - look.heat * 0.6, noise.fbm(u, v, 6, 6, 3, 31) * 1.25) : 0
      surface[k] = byte(heat)
      surface[k + 1] = byte(look.rough + (1 - face) * 0.12 + grain * 0.12 + lump * 0.24 - wear * 0.14 + pit * 0.1)
      surface[k + 2] = byte((cloud - 0.5) * 1.7 + 0.5)
      color[k + 3] = surface[k + 3] = 255
      // metres: blocks stand 1.5 cm proud, each leaning its own way a little
      const lean = ((noise.cell(block, j, 27) - 0.5) * ((mx - left) / (right - left) - 0.5) + (noise.cell(block, j, 29) - 0.5) * ((my - from) / (to - from) - 0.5)) * 0.02
      height[n * y + x] = face * (0.015 + lean + lump * 0.016 + bed * 0.006 * look.beds) - rim * 0.003 - pit * 0.007 + grain * 0.0024 + speck * 0.001
    }
  }
  const step = (2 * TILE) / n
  const m = n - 1
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = (height[y * n + ((x - 1) & m)] - height[y * n + ((x + 1) & m)]) / step
    const dy = (height[((y - 1) & m) * n + x] - height[((y + 1) & m) * n + x]) / step
    const s = 0.5 / Math.sqrt(1 + dx * dx + dy * dy)
    const k = (n * y + x) * 4
    normal[k] = byte(0.5 + dx * s)
    normal[k + 1] = byte(0.5 + dy * s)
    normal[k + 2] = byte(0.5 + s)
    normal[k + 3] = 255
  }
  return { color, surface, normal }
}

export class WallTiles {
  private readonly base: readonly THREE.DataTexture[]
  private readonly scaled = new Map<number, { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture }>()

  constructor(p: Pixels, n: number) {
    this.base = [p.color, p.normal, p.surface].map((data, i) => {
      const t = new THREE.DataTexture(data, n, n)
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.magFilter = THREE.LinearFilter
      t.minFilter = THREE.LinearMipmapLinearFilter
      t.generateMipmaps = true
      t.anisotropy = 4
      if (!i) t.colorSpace = THREE.SRGBColorSpace
      t.needsUpdate = true
      return t
    })
  }

  /** The maps for a mesh whose UVs count `metres` a unit. The pictures are uploaded once, however many scales there are. */
  at(metres: number) {
    let set = this.scaled.get(metres)
    if (!set) {
      const [map, normalMap, roughnessMap] = this.base.map((t) => {
        const c = t.clone()
        c.repeat.setScalar(metres / TILE)
        return c
      })
      this.scaled.set(metres, (set = { map, normalMap, roughnessMap }))
    }
    return set
  }

  dispose(): void {
    for (const s of this.scaled.values()) for (const t of Object.values(s)) t.dispose()
    for (const t of this.base) t.dispose()
    this.scaled.clear()
  }
}

export async function carveWall(faction: FactionId, n: number): Promise<WallTiles> {
  return new WallTiles(await carvePixels(faction, n, () => new Promise((go) => setTimeout(go, 0))), n)
}
