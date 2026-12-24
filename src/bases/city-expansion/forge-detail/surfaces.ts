// The forge's materials. Every surface is painted here from noise as colour, normal and roughness maps that tile: no
// files, no canvas (it runs in node too), and one faction always paints the same. The pictures are shared by every forge
// of a faction; the materials belong to one forge, because its own fire lights them.
import * as THREE from 'three'
import { FACTION_COLORS, clamp, makeRng, type FactionId } from '../../core/index.ts'

export type SurfaceId = 'flags' | 'masonry' | 'timber' | 'iron' | 'steel' | 'leather' | 'shingle' | 'cloth' | 'water'
export const SURFACE_IDS: readonly SurfaceId[] = ['flags', 'masonry', 'timber', 'iron', 'steel', 'leather', 'shingle', 'cloth', 'water']

/** Metres one repeat covers (a cloth covers itself once). */
export const TILE: Readonly<Record<SurfaceId, number>> = { flags: 3.2, masonry: 1.9, timber: 1.2, iron: 0.6, steel: 0.45, leather: 0.5, shingle: 2.4, cloth: 1, water: 0.9 }

export type Rgb = readonly [number, number, number]
interface Texel { h: number; r: number; g: number; b: number; rough: number }
type Paint = (u: number, v: number, o: Texel) => void

const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
const fract = (v: number): number => v - Math.floor(v)
const chance = (n: number): number => fract(Math.sin(n * 91.713 + 4.1) * 43758.5453)
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
export const rgb = (hex: number): Rgb => [(hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255]
const put = (o: Texel, c: Rgb, k: number): void => {
  o.r = c[0] * k
  o.g = c[1] * k
  o.b = c[2] * k
}

/** Value noise that repeats every `cu` by `cv` cells over 0..1. */
type Noise = (u: number, v: number, cu: number, cv: number, octaves?: number) => number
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
      const sx = smooth(0, 1, x - x0)
      const sy = smooth(0, 1, y - y0)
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

/** What each faction builds with, as seen on screen. */
interface Look { flag: Rgb; joint: Rgb; stone: Rgb; mortar: Rgb; timber: Rgb; shingle: Rgb; cloth: Rgb; sign: Rgb; moss: number; courses: number }
const LOOKS: Readonly<Record<FactionId, Look>> = {
  stone: { flag: [0.44, 0.44, 0.4], joint: [0.23, 0.22, 0.16], stone: [0.5, 0.5, 0.46], mortar: [0.3, 0.29, 0.24], timber: [0.38, 0.27, 0.17], shingle: [0.3, 0.33, 0.33], cloth: [0.15, 0.32, 0.15], sign: [0.8, 0.76, 0.56], moss: 0.8, courses: 5 },
  flame: { flag: [0.27, 0.25, 0.25], joint: [0.12, 0.1, 0.09], stone: [0.27, 0.255, 0.26], mortar: [0.15, 0.125, 0.115], timber: [0.27, 0.175, 0.12], shingle: [0.42, 0.18, 0.13], cloth: [0.48, 0.1, 0.09], sign: [0.92, 0.64, 0.32], moss: 0, courses: 6 },
  gale: { flag: [0.6, 0.57, 0.48], joint: [0.4, 0.37, 0.28], stone: [0.74, 0.71, 0.62], mortar: [0.54, 0.51, 0.43], timber: [0.54, 0.42, 0.28], shingle: [0.5, 0.41, 0.27], cloth: [0.66, 0.69, 0.69], sign: [0.2, 0.31, 0.42], moss: 0.15, courses: 5 },
  tide: { flag: [0.56, 0.6, 0.61], joint: [0.3, 0.36, 0.37], stone: [0.66, 0.7, 0.71], mortar: [0.42, 0.48, 0.5], timber: [0.41, 0.33, 0.25], shingle: [0.22, 0.32, 0.4], cloth: [0.1, 0.3, 0.52], sign: [0.82, 0.9, 0.92], moss: 0.2, courses: 5 },
}

/** Rows of blocks: how far inside a block a point is (0 at its edge), and the block's own number. */
function coursed(u: number, v: number, across: number, rows: number, wob: number): readonly [inside: number, own: number] {
  const row = Math.floor(fract(v) * rows)
  const n = across + (chance(row + 3) > 0.6 ? 1 : 0)
  const x = fract(u + chance(row) * 0.8) * n
  const y = fract(v) * rows
  const inX = Math.min(fract(x), 1 - fract(x)) / n
  const inY = Math.min(fract(y), 1 - fract(y)) / rows
  return [Math.min(inX, inY) + wob, chance(Math.floor(x) + row * 17)]
}

/** The forge's sign: hammer and flame over the faction's band. 0..1 inside, on a square from -1 to 1, y up. */
function sign(x: number, y: number): number {
  const e = 0.03
  const bar = (cx: number, cy: number, hx: number, hy: number): number => smooth(e, -e, Math.max(Math.abs(x - cx) - hx, Math.abs(y - cy) - hy))
  const hammer = Math.max(bar(0, -0.12, 0.055, 0.5), bar(0.03, 0.3, 0.34, 0.13) * smooth(-0.42, -0.2, x - (y - 0.3) * 0.6))
  const ring = smooth(0.07, 0.04, Math.abs(Math.hypot(x, y) - 0.86))
  return Math.max(hammer, ring)
}

function painter(id: SurfaceId, faction: FactionId, noise: Noise): Paint {
  const L = LOOKS[faction]
  const accent = rgb(FACTION_COLORS[faction].dark)
  switch (id) {
    case 'flags': return (u, v, o) => {
      const wob = (noise(u, v, 14, 14, 2) - 0.5) * 0.016
      const [inside, own] = coursed(u, v, 3, 4, wob)
      const face = smooth(0.004, 0.018, inside)
      const grain = noise(u, v, 36, 36, 4)
      const worn = noise(u, v, 5, 5, 3)
      const chip = smooth(0.3, 0.18, noise(u + 0.3, v, 30, 30, 2))
      const crack = smooth(0.01, 0, Math.abs(noise(u, v, 7, 7, 4) - 0.5)) * smooth(0.58, 0.7, noise(u + 0.6, v, 3, 3, 2)) * face
      o.h = face * (0.7 + own * 0.12) + grain * 0.16 * face - chip * 0.1 - crack * 0.3
      // soot and scale trodden into it, moss where nobody walks
      const soot = smooth(0.5, 0.8, noise(u + 0.2, v + 0.6, 4, 4, 4))
      let c = mix(L.joint, L.flag, face)
      c = mix(c, [0.2, 0.215, 0.12], (1 - face) * L.moss * 0.7 * smooth(0.45, 0.75, worn))
      c = mix(c, [0.12, 0.11, 0.105], soot * 0.45)
      put(o, c, (0.76 + own * 0.24 + (grain - 0.5) * 0.4) * (1 - crack * 0.5) * (1 - chip * 0.15))
      o.rough = lerp(0.97, 0.7 + worn * 0.16, face)
    }
    case 'masonry': return (u, v, o) => {
      const wob = (noise(u, v, 12, 12, 2) - 0.5) * 0.02
      const [inside, own] = coursed(u, v, 3, L.courses, wob)
      const face = smooth(0.002, 0.015, inside)
      const grain = noise(u, v, 32, 32, 4)
      const pits = smooth(0.24, 0.12, noise(u + 0.4, v, 58, 58, 2))
      const rock = noise(u + own * 0.37, v + own * 0.61, 13, 13, 3)
      const damp = noise(u, v, 3, 6, 4)
      o.h = face * (0.62 + own * 0.26) + (grain - 0.5) * 0.26 * face - pits * 0.05 + (rock - 0.5) * 0.5 * face
      let c = mix(L.mortar, mix(L.stone, [L.stone[0] * 0.86, L.stone[1] * 0.8, L.stone[2] * 0.72], chance(own * 77)), face)
      c = mix(c, [0.27, 0.285, 0.19], L.moss * 0.55 * smooth(0.55, 0.78, damp) * (1 - face * 0.65))
      put(o, c, (0.76 + own * 0.2 + (grain - 0.5) * 0.34 + (rock - 0.5) * 0.3) * (1 - pits * 0.12))
      o.rough = lerp(0.96, faction === 'flame' ? 0.72 : 0.84, face) + (grain - 0.5) * 0.14
    }
    case 'timber': return (u, v, o) => {
      // the grain runs along u: long fibres, knots, checks where it has dried, adze marks across
      const bow = (noise(u, v, 2, 3, 2) - 0.5) * 0.14
      const rings = noise(u, v + bow, 2, 24, 3)
      const fibre = noise(u, v + bow, 6, 104, 2)
      const knot = smooth(0.07, 0.02, Math.hypot((fract(u - 0.37) - 0.5) * 0.7, fract(v - 0.68) - 0.5 + Math.sin(u * 6.28) * 0.012))
      const check = smooth(0.035, 0, Math.abs(noise(u + 0.2, v, 3, 30) - 0.5)) * smooth(0.55, 0.75, noise(u, v, 4, 5))
      const adze = noise(u, v, 9, 3)
      o.h = rings * 0.16 + fibre * 0.55 - check * 0.75 - knot * 0.2 + adze * 0.3
      const c = mix(L.timber, [L.timber[0] * 0.4, L.timber[1] * 0.35, L.timber[2] * 0.3], clamp(knot * 0.85 + check * 0.75, 0, 1))
      put(o, c, 0.72 + rings * 0.22 + (fibre - 0.5) * 0.6 + (adze - 0.5) * 0.15)
      o.rough = 0.8 + (fibre - 0.5) * 0.25 + check * 0.12
    }
    case 'iron': return (u, v, o) => {
      // black from the fire: hammer facets, scale that has flaked off in places, rust in the low spots
      const facet = noise(u, v, 11, 11)
      const scale = noise(u, v, 30, 30, 3)
      const flake = smooth(0.52, 0.6, noise(u + 0.3, v, 8, 8, 4))
      const rust = smooth(0.6, 0.82, noise(u + 0.6, v, 5, 5, 4))
      o.h = facet * 0.5 + scale * 0.12 - flake * 0.07
      put(o, mix(mix([0.21, 0.205, 0.21], [0.34, 0.34, 0.36], flake), [0.33, 0.16, 0.08], rust * 0.6), 0.82 + facet * 0.36)
      o.rough = 0.46 + scale * 0.2 - flake * 0.1 + rust * 0.35
    }
    case 'steel': return (u, v, o) => {
      // ground bright along u, with the watery bands of folded steel; brass and gold are this under a tint
      const brush = noise(u, v, 3, 150, 2)
      const fold = noise(u + noise(u, v, 4, 4, 2) * 0.16, v, 5, 20, 3)
      const band = 0.5 + 0.5 * Math.sin(fold * 34)
      const scratch = smooth(0.012, 0, Math.abs(noise(u, v, 5, 21, 2) - 0.5)) * smooth(0.6, 0.7, noise(u, v + 0.4, 6, 6))
      o.h = brush * 0.2 - scratch * 0.3 + band * 0.05
      put(o, [0.74, 0.745, 0.76], 0.86 + band * 0.13 + (brush - 0.5) * 0.12)
      o.rough = 0.24 + (brush - 0.5) * 0.12 + (1 - band) * 0.08 + scratch * 0.2
    }
    case 'leather': return (u, v, o) => {
      // hide with its cells and creases, darker where hands go
      const cells = noise(u, v, 44, 44, 2)
      const crease = smooth(0.05, 0, Math.abs(noise(u, v, 10, 10, 3) - 0.5))
      const cloud = noise(u, v, 4, 4, 4)
      o.h = cells * 0.5 - crease * 0.55
      put(o, mix([0.4, 0.25, 0.145], [0.2, 0.115, 0.07], smooth(0.35, 0.75, cloud)), 0.84 + (cells - 0.5) * 0.4 - crease * 0.25)
      o.rough = 0.62 + (cells - 0.5) * 0.3 + crease * 0.2
    }
    case 'shingle': return (u, v, o) => {
      // one row a course (v runs up the roof): slates or shakes side by side, each with its own tone and lower edge
      const n = 12
      const row = Math.floor(fract(v) * 5)
      const x = fract(u + chance(row + 9) * 0.5) * n
      const own = chance(Math.floor(x) + row * 31)
      const side = Math.min(fract(x), 1 - fract(x))
      const grain = noise(u, v, faction === 'gale' ? 120 : 40, faction === 'gale' ? 8 : 40, 3)
      const face = smooth(0.02, 0.09, side)
      const lichen = smooth(0.62, 0.76, noise(u + 0.1, v, 9, 9, 4)) * (0.25 + L.moss * 0.6)
      o.h = face * (0.6 + own * 0.3) + grain * 0.22
      put(o, mix(mix([L.shingle[0] * 0.35, L.shingle[1] * 0.35, L.shingle[2] * 0.35], L.shingle, face), [0.4, 0.42, 0.3], lichen), 0.68 + own * 0.42 + (grain - 0.5) * 0.4)
      o.rough = 0.78 + (grain - 0.5) * 0.2 - own * 0.1
    }
    case 'cloth': return (u, v, o) => {
      const weave = Math.sin((u * 150 + v * 300) * Math.PI) * 0.5 + 0.5
      const worn = noise(u, v, 5, 10, 4)
      const inU = Math.min(u, 1 - u)
      const border = smooth(0.12, 0.11, inU) * smooth(0.055, 0.065, inU)
      const mark = sign((u - 0.5) * 2.7, (v - 0.62) * 5.4)
      let c = mix(L.cloth, accent, 0.25)
      c = mix(c, L.sign, clamp(Math.max(mark, border * 0.8), 0, 1) * (0.76 + worn * 0.24))
      c = mix(c, [0.16, 0.14, 0.12], smooth(0.2, 0, v) * worn * 0.8)
      o.h = weave * 0.4 + noise(u, v, 120, 240) * 0.3 + mark * 0.1
      put(o, c, 0.74 + worn * 0.34)
      o.rough = 0.9
    }
    case 'water': return (u, v, o) => {
      o.h = noise(u, v, 5, 5, 3)
      const scum = smooth(0.62, 0.8, noise(u + 0.5, v, 6, 6, 3))
      put(o, mix([0.055, 0.075, 0.08], [0.2, 0.2, 0.18], scum * 0.5), 1)
      o.rough = 0.05 + scum * 0.35
    }
  }
}

/** How deep each surface's relief reads. */
const RELIEF: Readonly<Record<SurfaceId, number>> = { flags: 4, masonry: 4.6, timber: 2.2, iron: 1.7, steel: 0.7, leather: 1.6, shingle: 4, cloth: 1.1, water: 1.4 }

export interface SurfaceMaps { map: THREE.DataTexture; normalMap: THREE.DataTexture; roughnessMap: THREE.DataTexture }

const toByte = (v: number): number => Math.round(clamp(v, 0, 1) * 255)

/** Painted in the colours as seen, which is what an sRGB texture holds. */
export function paintSurface(id: SurfaceId, faction: FactionId, size: number): SurfaceMaps {
  const w = size
  const h = id === 'cloth' ? size * 2 : size
  const paint = painter(id, faction, makeNoise(977 + SURFACE_IDS.indexOf(id) * 101 + faction.length * 13))
  const height = new Float32Array(w * h)
  const color = new Uint8Array(w * h * 4)
  const rough = new Uint8Array(w * h * 4)
  const normal = new Uint8Array(w * h * 4)
  const o: Texel = { h: 0, r: 0, g: 0, b: 0, rough: 1 }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      paint((x + 0.5) / w, (y + 0.5) / h, o)
      const i = (y * w + x) * 4
      height[y * w + x] = o.h
      color[i] = toByte(o.r)
      color[i + 1] = toByte(o.g)
      color[i + 2] = toByte(o.b)
      // (three.js reads roughness from green and metalness from blue)
      rough[i] = rough[i + 2] = color[i + 3] = rough[i + 3] = 255
      rough[i + 1] = toByte(o.rough)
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

type Pictures = Readonly<Record<SurfaceId, SurfaceMaps>>
const shared = new Map<string, { pictures: Pictures; users: number }>()

/** Sets of pictures alive now (for checks). */
export const pictureSets = (): number => shared.size

function takePictures(faction: FactionId, size: number): { pictures: Pictures; release: () => void } {
  const key = `${faction} ${size}`
  let s = shared.get(key)
  if (!s) {
    const pictures = {} as Record<SurfaceId, SurfaceMaps>
    // (only the two that fill the screen are worth the larger size)
    for (const id of SURFACE_IDS) pictures[id] = paintSurface(id, faction, id === 'flags' || id === 'masonry' ? size : id === 'water' || id === 'leather' ? size / 4 < 64 ? 64 : 128 : Math.min(256, size))
    shared.set(key, (s = { pictures, users: 0 }))
  }
  const mine = s
  mine.users++
  return {
    pictures: mine.pictures,
    release() {
      if (--mine.users > 0) return
      shared.delete(key)
      for (const m of Object.values(mine.pictures)) for (const t of [m.map, m.normalMap, m.roughnessMap]) t.dispose()
    },
  }
}

export interface Surfaces {
  materials: Readonly<Record<SurfaceId, THREE.MeshStandardMaterial>>
  /** Steel that can be hot: the work on the anvil, and the piece on the plinth. `emissive` is set each frame. */
  work: THREE.MeshStandardMaterial
  shown: THREE.MeshStandardMaterial
  coal: THREE.MeshStandardMaterial
  /** Gems, runes and lamp glass: they glow and light nothing. */
  glow: THREE.MeshBasicMaterial
  /** Where the fire is in the world, and how strong it is just now. */
  fire: { value: THREE.Vector4 }
  clock: { value: number }
  release(): void
}

/** A hot iron's colour (linear), 0 black to 1 yellow-white, by how much it shines. */
export function heatColor(heat: number, out: THREE.Color): THREE.Color {
  const h = clamp(heat, 0, 1)
  const k = h * h
  return out.setRGB(2.5 * k, 0.8 * k * h, 0.11 * k * k * h)
}

export function takeSurfaces(faction: FactionId, size: number): Surfaces {
  const { pictures, release } = takePictures(faction, size)
  const fire = { value: new THREE.Vector4(0, 1, 0, 0) }
  const clock = { value: 0 }
  const make = (id: SurfaceId, name: string): THREE.MeshStandardMaterial => {
    const m = new THREE.MeshStandardMaterial({ ...pictures[id], vertexColors: true, roughness: 1, metalness: id === 'iron' ? 0.7 : id === 'steel' ? 1 : 0, name: `forge-${name}` })
    lightByFire(m, fire, id === 'cloth' ? clock : null)
    return m
  }
  const materials = {} as Record<SurfaceId, THREE.MeshStandardMaterial>
  for (const id of SURFACE_IDS) materials[id] = make(id, id)
  materials.cloth.side = THREE.DoubleSide
  // (its ripples run: a picture of its own over the same bytes)
  const ripples = pictures.water.normalMap.clone()
  materials.water.normalMap = ripples
  const work = make('iron', 'work')
  const shown = make('steel', 'shown')
  const coal = new THREE.MeshStandardMaterial({ ...pictures.iron, color: 0x5a5452, roughness: 1, metalness: 0, name: 'forge-coal' })
  emberCoal(coal, clock)
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(FACTION_COLORS[faction].accent).multiplyScalar(1.5), name: 'forge-glow' })
  let held = true
  return {
    materials, work, shown, coal, glow, fire, clock,
    release() {
      if (!held) return
      held = false
      ripples.dispose()
      for (const m of [...Object.values(materials), work, shown, coal, glow]) m.dispose()
      release()
    },
  }
}

/** The hearth lights what stands round it. A real light would make every material of the base compile again. */
function lightByFire(m: THREE.MeshStandardMaterial, fire: { value: THREE.Vector4 }, cloth: { value: number } | null): void {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uForgeFire = fire
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uForgeFire;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  if (uForgeFire.w > 0.0) {
    vec3 fTo = (viewMatrix * vec4(uForgeFire.xyz, 1.0)).xyz + vViewPosition;
    float fFar = length(fTo);
    if (fFar < 9.0) {
      IncidentLight fLight;
      fLight.direction = fTo / max(fFar, 0.001);
      float fEnd = 1.0 - fFar / 9.0;
      fLight.color = vec3(1.0, 0.36, 0.1) * uForgeFire.w * fEnd * fEnd / (0.35 + fFar * fFar);
      fLight.visible = true;
      RE_Direct(fLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
    }
  }`)
    if (!cloth) return
    sh.uniforms.uForgeClock = cloth
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uForgeClock;')
      .replace('#include <begin_vertex>', `vec3 transformed = vec3(position);
  {
    // it hangs still at its rod and moves more the further down
    float cFree = clamp(1.0 - uv.y, 0.0, 1.0);
    float cAt = uForgeClock * 1.6 + position.x * 1.1 + position.z * 0.7;
    transformed += normal * (sin(cAt - uv.y * 5.0) * 0.6 + sin(cAt * 0.41 + uv.x * 2.0) * 0.4) * cFree * cFree * 0.13;
  }`)
  }
  m.customProgramCacheKey = () => (cloth ? 'eb-forge-cloth' : 'eb-forge-lit')
}

/** Coals: black where they have ashed over, alive in the cracks, breathing with the bellows (`instanceColor.r` is each one's heat). */
function emberCoal(m: THREE.MeshStandardMaterial, clock: { value: number }): void {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uForgeClock = clock
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vCoal;\nattribute float aHeat;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vCoal = vec4((instanceMatrix * vec4(position, 1.0)).xyz, aHeat);')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uForgeClock;
varying vec4 vCoal;
float cHash(vec3 p) { return fract(sin(dot(p, vec3(41.3, 289.1, 127.7))) * 43758.5); }
float cNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(cHash(i), cHash(i + vec3(1,0,0)), f.x), mix(cHash(i + vec3(0,1,0)), cHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(cHash(i + vec3(0,0,1)), cHash(i + vec3(1,0,1)), f.x), mix(cHash(i + vec3(0,1,1)), cHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  {
    float cBreath = 0.86 + 0.14 * sin(uForgeClock * 2.3 + vCoal.x * 5.0 + vCoal.z * 3.0);
    float cAsh = cNoise(vCoal.xyz * 19.0) * 0.6 + cNoise(vCoal.xyz * 47.0 + uForgeClock * 0.12) * 0.4;
    float cHot = clamp(vCoal.w * cBreath * 1.55 - cAsh * 0.95, 0.0, 1.0);
    totalEmissiveRadiance += vec3(3.2, 0.92 * cHot, 0.2 * cHot * cHot) * cHot * cHot;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.32, 0.3, 0.29), smoothstep(0.55, 0.8, cAsh) * vCoal.w * 0.5);
  }`)
  }
  m.customProgramCacheKey = () => 'eb-forge-coal'
}
