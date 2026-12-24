// The materials the wall builders do not bring: open ground, ice and lava. One set per fortress, freed with it.
import * as THREE from 'three'
import { makeRng, type FactionId } from '../../../core/index.ts'

export interface Surfaces {
  ground: THREE.MeshStandardMaterial
  /** Flagstones. */
  paving: THREE.MeshStandardMaterial
  ice: THREE.MeshStandardMaterial
  lava: THREE.MeshBasicMaterial
  /** Lava creeps. */
  update(time: number): void
  dispose(): void
}

const SIZE = 256

function picture(paint: (u: number, v: number) => readonly [number, number, number]): THREE.DataTexture {
  const data = new Uint8Array(SIZE * SIZE * 4)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const [r, g, b] = paint(x / SIZE, y / SIZE)
      const i = (y * SIZE + x) * 4
      data[i] = Math.max(0, Math.min(255, r * 255))
      data[i + 1] = Math.max(0, Math.min(255, g * 255))
      data[i + 2] = Math.max(0, Math.min(255, b * 255))
      data[i + 3] = 255
    }
  }
  const t = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.colorSpace = THREE.SRGBColorSpace
  t.needsUpdate = true
  return t
}

/** Noise that meets itself at the picture's edges. */
function noise(seed: number, cells: number): (u: number, v: number) => number {
  const rnd = makeRng(seed)
  const grid = Float32Array.from({ length: cells * cells }, () => rnd())
  const soft = (t: number): number => t * t * (3 - 2 * t)
  return (u, v) => {
    const x = u * cells
    const y = v * cells
    const x0 = Math.floor(x) % cells
    const y0 = Math.floor(y) % cells
    const at = (i: number, j: number): number => grid[((y0 + j) % cells) * cells + ((x0 + i) % cells)]
    const [fx, fy] = [soft(x - Math.floor(x)), soft(y - Math.floor(y))]
    return (at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy
  }
}

/** How far the nearest and the second nearest of some scattered points are: where they are alike, a crack runs. */
function cracks(seed: number, count: number): (u: number, v: number) => number {
  const rnd = makeRng(seed)
  const pts = Array.from({ length: count }, () => [rnd(), rnd()] as const)
  const wrap = (d: number): number => Math.min(Math.abs(d), 1 - Math.abs(d))
  return (u, v) => {
    let a = 9
    let b = 9
    for (const [x, y] of pts) {
      const d = Math.hypot(wrap(u - x), wrap(v - y))
      if (d < a) [a, b] = [d, a]
      else if (d < b) b = d
    }
    return b - a
  }
}

const GROUND: Readonly<Record<FactionId, { rough: number; fleck: number }>> = {
  stone: { rough: 0.98, fleck: 0.3 },
  flame: { rough: 0.9, fleck: 0.34 },
  gale: { rough: 0.96, fleck: 0.2 },
  tide: { rough: 0.7, fleck: 0.12 },
}

export function makeSurfaces(faction: FactionId): Surfaces {
  const [broad, mid, fine] = [noise(11, 6), noise(12, 21), noise(13, 64)]
  const { rough, fleck } = GROUND[faction]
  const soil = picture((u, v) => {
    const k = 1 - fleck + fleck * (0.3 * broad(u, v) + 0.35 * mid(u, v) + 0.5 * fine(u, v))
    return [k, k, k]
  })
  // Flagstones in courses of uneven length: the joints are dark, no slab is quite the tone of the next.
  const COURSES = 8
  const tones = makeRng(71)
  const slabs = Array.from({ length: COURSES }, () => {
    const cut = [0, 0.27, 0.49, 0.76].map((v) => v + (tones() - 0.5) * 0.09)
    return { shift: tones(), cut, tone: cut.map(() => 0.8 + tones() * 0.2) }
  })
  const flags = picture((u, v) => {
    const row = Math.floor(v * COURSES) % COURSES
    const { shift, cut, tone } = slabs[row]
    const x = (((u + shift + (fine(u, v) - 0.5) * 0.008 - cut[0]) % 1) + 1) % 1
    let i = 0
    while (i < 3 && x >= cut[i + 1] - cut[0]) i++
    const from = cut[i] - cut[0]
    const to = i < 3 ? cut[i + 1] - cut[0] : 1
    const down = v * COURSES - row
    const edge = Math.min(x - from, to - x, down / COURSES, (1 - down) / COURSES) * SIZE
    const k = tone[i] * (0.8 + 0.12 * fine(u, v) + 0.12 * mid(u, v)) * (edge < 1 ? 0.52 : edge < 2 ? 0.86 : 1)
    return [k, k, k]
  })
  const split = cracks(31, 26)
  const frozen = picture((u, v) => {
    const line = Math.max(0, 1 - split(u + (mid(u, v) - 0.5) * 0.02, v) * 60)
    const k = 0.72 + 0.2 * broad(u, v) + 0.06 * fine(u, v) + line * 0.3
    return [k * 0.94, k * 0.98, k]
  })
  const plate = cracks(47, 34)
  const molten = picture((u, v) => {
    const wob = (mid(u, v) - 0.5) * 0.05
    const heat = Math.max(0, 1 - plate(u + wob, v - wob) * 17) ** 1.6 + 0.12 * broad(u, v)
    return [0.1 + heat * 1.25, 0.03 + heat * heat * 0.62, 0.02 + heat ** 4 * 0.3]
  })
  const ground = new THREE.MeshStandardMaterial({ name: 'fortress-ground', map: soil, vertexColors: true, roughness: rough })
  const paving = new THREE.MeshStandardMaterial({ name: 'fortress-paving', map: flags, vertexColors: true, roughness: 0.88 })
  const ice = new THREE.MeshStandardMaterial({
    name: 'fortress-ice', map: frozen, vertexColors: true, color: 0xc4e8f6, roughness: 0.14, emissive: 0x2a6c8c, emissiveIntensity: 0.16,
  })
  const lava = new THREE.MeshBasicMaterial({ name: 'fortress-lava', map: molten, vertexColors: true })
  lava.color.setRGB(1.7, 1.5, 1.3)
  return {
    ground, paving, ice, lava,
    update: (time) => {
      molten.offset.set(time * 0.006, time * 0.011)
    },
    dispose: () => {
      for (const t of [soil, flags, frozen, molten]) t.dispose()
      for (const m of [ground, paving, ice, lava]) m.dispose()
    },
  }
}
