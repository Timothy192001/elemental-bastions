// The barracks' materials. Stone is the game's own scans (public/textures, CC0), tinted to the faction; wood, tiles, plaster,
// iron and hide are painted here as colour, normal and roughness maps that tile. One set is shared by every barracks of a
// faction, however many a city has.
import * as THREE from 'three'
import { FACTION_COLORS, clamp, type FactionId } from '../../core/index.ts'
import { BASE_THEMES } from '../../layout/index.ts'
import { fract, makeNoise, mixRgb, smooth, type Noise, type Rgb } from './paint.ts'

export type PaintedId = 'timber' | 'roof' | 'plaster' | 'iron' | 'straw' | 'hide'
export type ScanId = 'wall' | 'floor' | 'cut'
export type SurfaceId = PaintedId | ScanId
export const PAINTED: readonly PaintedId[] = ['timber', 'roof', 'plaster', 'iron', 'straw', 'hide']
export const SCANS: readonly ScanId[] = ['wall', 'floor', 'cut']

/** Metres one repeat covers. */
export const TILE: Readonly<Record<SurfaceId, number>> = { timber: 1.1, roof: 1.44, plaster: 2.6, iron: 0.7, straw: 0.6, hide: 0.9, wall: 2.6, floor: 3.4, cut: 1.7 }

interface Texel { h: number; r: number; g: number; b: number; rough: number }
type Paint = (u: number, v: number, o: Texel) => void
const put = (o: Texel, c: Rgb, k: number): void => {
  o.r = c[0] * k
  o.g = c[1] * k
  o.b = c[2] * k
}

interface Look { timber: Rgb; roof: Rgb; roof2: Rgb; plaster: Rgb; iron: Rgb; hide: Rgb; scans: Readonly<Record<ScanId, readonly [file: string, r: number, g: number, b: number, rough: number]>> }
const LOOKS: Readonly<Record<FactionId, Look>> = {
  // dressed grey stone, oak, slate with moss on it
  stone: {
    timber: [0.42, 0.3, 0.19], roof: [0.3, 0.33, 0.32], roof2: [0.36, 0.4, 0.3], plaster: [0.66, 0.6, 0.49], iron: [0.3, 0.3, 0.31], hide: [0.46, 0.33, 0.21],
    scans: { wall: ['japanese_stone_wall', 1.35, 1.32, 1.18, 0.9], floor: ['rock_tile_floor', 0.62, 0.61, 0.53, 0.92], cut: ['rock_boulder_dry', 0.62, 0.62, 0.56, 0.88] },
  },
  // black basalt, charred beams, tiles the colour of dried blood
  flame: {
    timber: [0.27, 0.17, 0.12], roof: [0.34, 0.12, 0.1], roof2: [0.22, 0.09, 0.09], plaster: [0.4, 0.31, 0.27], iron: [0.2, 0.19, 0.2], hide: [0.34, 0.17, 0.12],
    scans: { wall: ['japanese_stone_wall', 0.5, 0.45, 0.46, 0.8], floor: ['monastery_stone_floor', 0.85, 0.74, 0.74, 0.82], cut: ['rock_boulder_dry', 0.2, 0.185, 0.19, 0.76] },
  },
  // sun-bleached render, pale ash, weathered blue-grey shingles
  gale: {
    timber: [0.62, 0.5, 0.35], roof: [0.44, 0.5, 0.55], roof2: [0.54, 0.58, 0.58], plaster: [0.85, 0.81, 0.71], iron: [0.46, 0.47, 0.49], hide: [0.62, 0.5, 0.35],
    scans: { wall: ['rock_tile_floor', 1.45, 1.36, 1.15, 0.9], floor: ['rock_tile_floor', 1.02, 0.95, 0.78, 0.93], cut: ['rock_boulder_dry', 1.08, 1.02, 0.9, 0.86] },
  },
  // white stone with the damp still in it, sea-dark tiles
  tide: {
    timber: [0.43, 0.36, 0.29], roof: [0.12, 0.27, 0.38], roof2: [0.17, 0.36, 0.44], plaster: [0.79, 0.83, 0.84], iron: [0.34, 0.38, 0.41], hide: [0.3, 0.36, 0.4],
    scans: { wall: ['rock_tile_floor', 1.35, 1.55, 1.72, 0.66], floor: ['rock_tile_floor', 0.66, 0.77, 0.86, 0.6], cut: ['rock_boulder_dry', 0.92, 1.05, 1.16, 0.62] },
  },
}
/** Scans whose normal map keeps the height in blue (LICENSE.txt). */
const TILT_ONLY = new Set(['rock_tile_floor', 'monastery_stone_floor'])

function painter(id: PaintedId, faction: FactionId, noise: Noise): Paint {
  const L = LOOKS[faction]
  switch (id) {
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
    case 'roof': return (u, v, o) => {
      // one course high: six tiles side by side, each its own firing, moss where the wet stays
      const n = 6
      const x = u * n
      const k = Math.floor(x)
      const own = fract(Math.sin((k + 1) * 78.23) * 437.58)
      const side = Math.min(fract(x), 1 - fract(x))
      const joint = smooth(0.015, 0.06, side)
      const grain = noise(u, v, 24, 24, 4)
      const chip = smooth(0.62, 0.74, noise(u + 0.4, v, 14, 14, 3))
      const wet = smooth(0.5, 0.75, noise(u + 0.2, v + 0.3, 4, 3, 4))
      o.h = joint * (0.6 + Math.sin(Math.PI * fract(x)) * 0.3) + grain * 0.18 - chip * 0.08
      let c = mixRgb(L.roof, L.roof2, own * 0.8 + wet * 0.2)
      if (faction === 'stone' || faction === 'tide') c = mixRgb(c, [0.2, 0.26, 0.12], wet * (1 - joint * 0.6) * 0.5)
      put(o, c, (0.72 + own * 0.34 + (grain - 0.5) * 0.4) * (0.45 + joint * 0.55))
      o.rough = (faction === 'tide' ? 0.5 : 0.74) + (grain - 0.5) * 0.25 + wet * 0.12
    }
    case 'plaster': return (u, v, o) => {
      // trowelled by hand, rubbed thin in places, with a few hair cracks
      const trowel = noise(u, v, 7, 9, 3)
      const sand = noise(u, v, 150, 150, 2)
      const stain = smooth(0.5, 0.85, noise(u + 0.3, v, 5, 3, 4))
      const crack = smooth(0.008, 0, Math.abs(noise(u, v + 0.2, 6, 6, 4) - 0.5)) * smooth(0.58, 0.7, noise(u + 0.6, v, 3, 3, 2))
      o.h = trowel * 0.7 + sand * 0.12 - crack * 0.25
      put(o, mixRgb(L.plaster, [L.plaster[0] * 0.6, L.plaster[1] * 0.54, L.plaster[2] * 0.46], stain * 0.55), (0.84 + trowel * 0.16 + (sand - 0.5) * 0.12) * (1 - crack * 0.45))
      o.rough = 0.92
    }
    case 'hide': return (u, v, o) => {
      // tanned hide and heavy sacking alike: pores, creases, darker where hands have been
      const pores = noise(u, v, 80, 80, 2)
      const crease = smooth(0.05, 0, Math.abs(noise(u, v, 8, 8, 3) - 0.5))
      const worn = noise(u, v, 4, 4, 3)
      o.h = pores * 0.3 - crease * 0.35 + worn * 0.2
      put(o, L.hide, 0.7 + worn * 0.4 + (pores - 0.5) * 0.3 - crease * 0.18)
      o.rough = 0.74 + pores * 0.12
    }
  }
}

/** Slope of the normal map: how deep the surface's relief reads. */
const RELIEF: Readonly<Record<PaintedId, number>> = { timber: 2, roof: 3.4, plaster: 3, iron: 1.4, straw: 3.5, hide: 1.6 }

const toByte = (v: number): number => Math.round(clamp(v, 0, 1) * 255)
/** The maps are painted in the colours as seen, which is what an sRGB texture holds. */
export function paintSurface(id: PaintedId, faction: FactionId, seed: number, size: number): SurfaceMaps {
  const w = size
  const h = size
  const paint = painter(id, faction, makeNoise(seed * 7 + PAINTED.indexOf(id) * 101))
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

export interface SurfaceMaps { map: THREE.DataTexture; normalMap: THREE.DataTexture; roughnessMap: THREE.DataTexture }

export interface Surfaces {
  materials: Readonly<Record<SurfaceId, THREE.MeshStandardMaterial>>
  /** Weapons and armour: one material for steel, ash, leather and glass alike (`aPlate`: metal, roughness, glow). */
  arms: THREE.MeshStandardMaterial
  /** Lamp glass and coals: glows, lights nothing. */
  glow: THREE.MeshBasicMaterial
  /** Resolves once the scans are in; false when one did not come (the stone is then a plain colour). */
  scans: Promise<boolean>
}

interface Shared { surfaces: Surfaces; users: number; drop: () => void }
const shared = new Map<string, Shared>()

/** One set of materials for every barracks of a faction; give it back with `release`. */
export function takeSurfaces(faction: FactionId, size: number): { surfaces: Surfaces; release: () => void } {
  const key = `${faction} ${size}`
  let s = shared.get(key)
  if (!s) shared.set(key, (s = { ...makeSurfaces(faction, size), users: 0 }))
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
      mine.drop()
    },
  }
}

/** Material sets alive now (for checks). */
export const surfaceSets = (): number => shared.size

const freeMaps = (m: THREE.MeshStandardMaterial): void => {
  for (const t of new Set([m.map, m.normalMap, m.roughnessMap])) t?.dispose()
}

function makeSurfaces(faction: FactionId, size: number): { surfaces: Surfaces; drop: () => void } {
  const materials = {} as Record<SurfaceId, THREE.MeshStandardMaterial>
  const L = LOOKS[faction]
  for (const id of PAINTED) {
    const maps = paintSurface(id, faction, 1, id === 'timber' || id === 'roof' ? size : Math.min(256, size))
    materials[id] = new THREE.MeshStandardMaterial({ ...maps, vertexColors: true, roughness: 1, metalness: id === 'iron' ? 0.85 : 0, name: `garrison-${id}` })
  }
  let gone = false
  const jobs: Promise<boolean>[] = []
  for (const id of SCANS) {
    const [file, r, g, b, rough] = L.scans[id]
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: 0, name: `garrison-${id}`, map: flat(128, 128, 128, true), normalMap: flat(128, 128, 255) })
    m.color.setRGB(r, g, b)
    m.normalScale.setScalar(1.2)
    if (TILT_ONLY.has(file)) wholeNormal(m)
    materials[id] = m
    if (typeof document === 'undefined') continue
    const get = (name: string, srgb: boolean, put: (t: THREE.Texture) => void): Promise<boolean> =>
      new THREE.TextureLoader().loadAsync(`./textures/${name}.jpg`).then((t) => {
        if (gone) {
          t.dispose()
          return false
        }
        t.wrapS = t.wrapT = THREE.RepeatWrapping
        t.anisotropy = 4
        if (srgb) t.colorSpace = THREE.SRGBColorSpace
        put(t)
        return true
      }, () => false)
    jobs.push(
      get(`${file}_col`, true, (t) => {
        m.map?.dispose()
        m.map = t
      }),
      get(`${file}_${TILT_ONLY.has(file) ? 'nh' : 'nor'}`, false, (t) => {
        m.normalMap?.dispose()
        m.normalMap = t
      }),
    )
  }
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(BASE_THEMES[faction].palette.glow).lerp(new THREE.Color(0xffb45e), 0.62).multiplyScalar(1.5), name: 'garrison-glow' })
  // (the hammered iron's relief, its colour left to each piece)
  const arms = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, normalMap: materials.iron.normalMap, normalScale: new THREE.Vector2(0.35, 0.35), name: 'garrison-arms' })
  plated(arms, faction)
  const surfaces: Surfaces = { materials, arms, glow, scans: Promise.all(jobs).then((all) => all.every(Boolean)) }
  return {
    surfaces,
    drop() {
      gone = true
      for (const m of Object.values(materials)) {
        freeMaps(m)
        m.dispose()
      }
      arms.dispose()
      glow.dispose()
    },
  }
}

function flat(r: number, g: number, b: number, srgb = false): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1)
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.needsUpdate = true
  return t
}

/** The third part of a normal whose file keeps something else there. */
function wholeNormal(m: THREE.Material): void {
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps
      .replace('mapN.xy *= normalScale;', 'mapN.z = sqrt(max(0.05, 1.0 - dot(mapN.xy, mapN.xy)));\n\tmapN.xy *= normalScale;'))
  }
  m.customProgramCacheKey = () => 'garrison-scan'
}

/**
 * What the eye finds up close, from where on the piece it is (x: the colour's strength, y: the roughness'): fibre along ash
 * and planks, weave and stitching in cloth, creases in leather, and wear on steel. Fades out before it could shimmer.
 */
const GRAIN = /* glsl */ `
varying vec3 vPiece;
float garrisonHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float garrisonNoise(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(garrisonHash(i), garrisonHash(i + vec3(1, 0, 0)), f.x), mix(garrisonHash(i + vec3(0, 1, 0)), garrisonHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(garrisonHash(i + vec3(0, 0, 1)), garrisonHash(i + vec3(1, 0, 1)), f.x), mix(garrisonHash(i + vec3(0, 1, 1)), garrisonHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
vec2 garrisonGrain(vec3 p, vec3 plate) {
  float px = length(fwidth(p));
  float fine = 1.0 - smoothstep(0.002, 0.012, px);
  float broad = garrisonNoise(p * 9.0 + 7.0);
  if (plate.z > 0.5) return vec2(1.0);
  if (plate.x > 0.5) {
    float worn = garrisonNoise(p * vec3(60.0, 22.0, 60.0));
    return vec2(0.78 + 0.3 * broad + (worn - 0.5) * 0.24 * fine, 0.8 + 0.42 * broad + (worn - 0.5) * 0.5 * fine);
  }
  if (plate.y > 0.88) {
    // quilted: stitched down in channels, with the weave between
    float seam = abs(fract(atan(p.x, p.z) * 4.14) - 0.5) * 2.0;
    float weave = sin(p.x * 900.0) * sin(p.y * 900.0) * (1.0 - smoothstep(0.0007, 0.002, px));
    return vec2((0.8 + 0.28 * broad) * (1.0 - 0.5 * smoothstep(0.86, 0.97, seam) * fine) + weave * 0.07, 1.0);
  }
  if (plate.y > 0.68) {
    float fibre = garrisonNoise(p * vec3(210.0, 5.0, 210.0));
    float ring = garrisonNoise(p * vec3(42.0, 1.6, 42.0) + 3.0);
    return vec2((0.66 + 0.5 * ring) * (1.0 - (0.36 * fibre) * fine) * (0.86 + 0.28 * broad), 0.92 + 0.2 * fibre);
  }
  float crease = garrisonNoise(p * 70.0) * 0.6 + garrisonNoise(p * 170.0) * 0.4;
  return vec2((0.72 + 0.5 * broad) * (0.84 + 0.32 * crease * fine), 0.82 + 0.4 * crease);
}
`

/** Metal, roughness and glow from each corner of the piece (`aPlate`). */
export const plateShader = (sh: { vertexShader: string; fragmentShader: string; uniforms: Record<string, { value: unknown }> }, faction: FactionId): void => {
  sh.uniforms.uPlateGlow = { value: new THREE.Color(FACTION_COLORS[faction].accent) }
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec3 aPlate;\nvarying vec3 vPlate;\nvarying vec3 vPiece;')
    .replace('#include <uv_vertex>', '#include <uv_vertex>\n\tvPlate = aPlate;\n\tvPiece = position;')
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', `#include <common>\nvarying vec3 vPlate;\nuniform vec3 uPlateGlow;\n${GRAIN}`)
    .replace('#include <color_fragment>', '#include <color_fragment>\n\tvec2 pieceGrain = garrisonGrain(vPiece, vPlate);\n\tdiffuseColor.rgb *= pieceGrain.x;')
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * clamp(vPlate.y * pieceGrain.y, 0.04, 1.0);')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * clamp(vPlate.x, 0.0, 1.0);')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += uPlateGlow * vPlate.z * 1.7;')
}

function plated(m: THREE.Material, faction: FactionId): void {
  m.onBeforeCompile = (sh) => plateShader(sh, faction)
  m.customProgramCacheKey = () => 'garrison-arms'
}
