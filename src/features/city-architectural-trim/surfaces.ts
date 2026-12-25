// The trim's own surfaces: colour, relief and roughness of one seamless square each, worked out from one height. The same
// for the same kind and size. Pure but for the textures at the end.
import * as THREE from 'three'
import { Noise, smooth } from '../../bases/city-details/theme-kits/noise.ts'
import { SURFACES } from './looks.ts'

export type SurfaceKind = 'iron' | 'scorched' | 'ice' | 'frosted-timber' | 'sandstone' | 'cedar' | 'limestone'

export interface Pixels {
  color: Uint8Array<ArrayBuffer>
  normal: Uint8Array<ArrayBuffer>
  /** green: roughness, blue: metalness, as three.js reads them */
  surface: Uint8Array<ArrayBuffer>
}

/** At one spot: height (about 0..1), how light the tone is, how much of the hollow's dirt, and roughness on top. */
type Grain = (n: Noise, u: number, v: number) => readonly [height: number, tone: number, dirt: number, rough: number]

/** Boards with their growth lines along U. */
const timber: Grain = (n, u, v) => {
  const warp = (n.fbm(u, v, 3, 9, 3, 3) - 0.5) * 0.09
  const ring = 0.5 + 0.5 * Math.sin((v + warp) * Math.PI * 2 * 14)
  const fibre = n.at(u, v, 9, 128, 7)
  const split = smooth(0.8, 0.92, n.at(u, v + warp * 0.4, 4, 48, 11))
  return [0.35 + ring * 0.3 + fibre * 0.35 - split * 0.7, 0.25 + ring * 0.4 + fibre * 0.35, split, fibre * 0.16 - ring * 0.12]
}

const GRAINS: Readonly<Record<SurfaceKind, Grain>> = {
  // hammer blows, overlapping, with rust in the deep ones
  iron: (n, u, v) => {
    const blow = n.at(u, v, 11, 11, 3) * 0.6 + n.at(u, v, 19, 19, 5) * 0.4
    const fine = n.at(u, v, 96, 96, 9)
    const rust = smooth(0.55, 0.78, n.fbm(u, v, 5, 5, 4, 13))
    return [blow + fine * 0.1, blow * 0.9 + fine * 0.2, rust * 0.75, rust * 0.35 + fine * 0.14 - blow * 0.16]
  },
  // dressed stone flaked by heat, black where the soot lies
  scorched: (n, u, v) => {
    const flake = smooth(0.42, 0.58, n.fbm(u, v, 12, 12, 3, 3))
    const grit = n.at(u, v, 110, 110, 5)
    const soot = smooth(0.45, 0.8, n.fbm(u, v, 4, 4, 4, 17))
    const crack = 1 - smooth(0, 0.012, Math.abs(n.fbm(u, v, 6, 6, 3, 23) - 0.5))
    return [flake * 0.16 + grit * 0.16 - crack * 0.2, 0.3 + flake * 0.35 + grit * 0.35, Math.min(1, soot * 0.55 + crack * 0.7), grit * 0.1]
  },
  // slow swells, frost in clouds, a few cracks inside
  ice: (n, u, v) => {
    const swell = n.fbm(u, v, 4, 4, 2, 3)
    const frost = smooth(0.45, 0.72, n.fbm(u, v, 9, 9, 4, 7))
    const crack = 1 - smooth(0, 0.02, Math.abs(n.fbm(u, v, 4, 4, 3, 19) - 0.5))
    return [swell * 0.9 + frost * n.at(u, v, 110, 110, 11) * 0.22, 0.35 + frost * 0.6, crack * 0.5, frost * 0.5]
  },
  'frosted-timber': (n, u, v) => {
    const [h, tone, split, rough] = timber(n, u, v)
    const frost = smooth(0.5, 0.8, n.fbm(u, v, 8, 8, 4, 29) * 0.7 + (1 - h) * 0.4)
    return [h + frost * 0.12, tone, Math.min(1, frost * 0.8 + split * 0.3), rough + frost * 0.1]
  },
  // blown sand laid in fine beds, a few pits
  sandstone: (n, u, v) => {
    const wave = (n.fbm(u, v, 3, 3, 3, 3) - 0.5) * 0.1
    const bed = n.at(u, v + wave, 3, 52, 5)
    const cloud = n.fbm(u, v, 5, 5, 3, 15)
    const grit = n.at(u, v, 128, 128, 7)
    const pit = smooth(0.84, 0.95, n.at(u, v, 72, 72, 9))
    return [bed * 0.22 + grit * 0.2 - pit * 0.3, bed * 0.35 + cloud * 0.45 + grit * 0.25, pit * 0.6, grit * 0.12 - bed * 0.06]
  },
  cedar: timber,
  // smooth, with shells and a little lichen
  limestone: (n, u, v) => {
    const cloud = n.fbm(u, v, 4, 4, 4, 3)
    const grit = n.at(u, v, 100, 100, 5)
    const shell = smooth(0.78, 0.92, n.at(u, v, 30, 44, 9))
    return [cloud * 0.4 + grit * 0.18 - shell * 0.28, cloud * 0.8 + grit * 0.25, shell * 0.5 + smooth(0.62, 0.8, cloud) * 0.35, grit * 0.14]
  },
}

const byte = (k: number): number => Math.round(255 * Math.min(1, Math.max(0, k)))
const rgb = (hex: number): readonly number[] => [(hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255]
/** How far one unit of height tilts the surface, against the size of the square. */
const DEPTH = 0.022

/** `size`: pixels a side, a power of two. `rest` is awaited every few milliseconds, so the loading page goes on moving. */
export async function paintPixels(kind: SurfaceKind, size: number, rest: () => Promise<void> = async () => {}): Promise<Pixels> {
  const look = SURFACES[kind]
  const noise = new Noise(911 + kind.length * 37 + kind.charCodeAt(0))
  const grain = GRAINS[kind]
  const [light, dark] = look.tones.map(rgb)
  const hollow = rgb(look.hollow)
  const n = size * size
  const color = new Uint8Array(n * 4)
  const normal = new Uint8Array(n * 4)
  const surface = new Uint8Array(n * 4)
  const height = new Float32Array(n)
  let since = performance.now()
  for (let y = 0; y < size; y++) {
    if (performance.now() - since > 6) {
      await rest()
      since = performance.now()
    }
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      const [h, tone, dirt, rough] = grain(noise, (x + 0.5) / size, (y + 0.5) / size)
      height[i] = h
      const t = Math.min(1, Math.max(0, tone))
      for (let c = 0; c < 3; c++) color[i * 4 + c] = byte((dark[c] + (light[c] - dark[c]) * t) * (1 - dirt) + hollow[c] * dirt)
      // (never quite a mirror: a far, thin piece would glitter)
      surface[i * 4 + 1] = byte(Math.max(0.16, look.rough + rough))
      surface[i * 4 + 2] = byte(look.metal * (1 - dirt * 0.8))
      color[i * 4 + 3] = surface[i * 4 + 3] = 255
    }
  }
  const k = (look.relief * DEPTH * size) / 2
  const m = size - 1
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (height[y * size + ((x - 1) & m)] - height[y * size + ((x + 1) & m)]) * k
    const dy = (height[((y - 1) & m) * size + x] - height[((y + 1) & m) * size + x]) * k
    const s = 0.5 / Math.sqrt(1 + dx * dx + dy * dy)
    const i = (y * size + x) * 4
    normal[i] = byte(0.5 + dx * s)
    normal[i + 1] = byte(0.5 + dy * s)
    normal[i + 2] = byte(0.5 + s)
    normal[i + 3] = 255
  }
  return { color, normal, surface }
}

/** A material of its own for one surface; `dispose` frees its three pictures with it. */
export function surfaceMaterial(kind: SurfaceKind, p: Pixels, size: number): { material: THREE.MeshStandardMaterial; dispose: () => void } {
  const picture = (data: Uint8Array<ArrayBuffer>, color = false): THREE.DataTexture => {
    const t = new THREE.DataTexture(data, size, size)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.magFilter = THREE.LinearFilter
    t.minFilter = THREE.LinearMipmapLinearFilter
    t.generateMipmaps = true
    t.anisotropy = 4
    if (color) t.colorSpace = THREE.SRGBColorSpace
    t.needsUpdate = true
    return t
  }
  const map = picture(p.color, true)
  const normalMap = picture(p.normal)
  const surface = picture(p.surface)
  const material = new THREE.MeshStandardMaterial({
    name: `city-trim-${kind}`, map, normalMap, roughnessMap: surface, metalnessMap: surface, roughness: 1, metalness: 1, vertexColors: true,
  })
  return {
    material,
    dispose: () => {
      for (const t of [map, normalMap, surface]) t.dispose()
      material.dispose()
    },
  }
}
