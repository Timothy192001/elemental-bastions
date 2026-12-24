// The faction's sign in metal and in cloth: the medallion on the monument, and the streak banners that fly in the
// courtyard. Both are painted here (no files, no canvas), as colour, normal and roughness.
import * as THREE from 'three'
import { FACTION_COLORS, type FactionId } from '../../core/index.ts'
import { WIND_CLOCK } from '../../../game/wind.ts'
import { makeNoise, mixRgb, rgb, sigil, smooth, type Rgb } from './paint.ts'
import type { BannerTrim, CityLevel } from './rules.ts'

interface Painted { map: THREE.DataTexture; normalMap: THREE.DataTexture; roughnessMap: THREE.DataTexture }

/** `paint` fills [height, r, g, b, roughness, alpha]; the colours are as seen. */
function painted(w: number, h: number, relief: number, paint: (u: number, v: number, o: number[]) => void): Painted {
  const height = new Float32Array(w * h)
  const color = new Uint8Array(w * h * 4)
  const rough = new Uint8Array(w * h * 4)
  const normal = new Uint8Array(w * h * 4)
  const byte = (v: number): number => Math.round(Math.min(1, Math.max(0, v)) * 255)
  const o = [0, 0, 0, 0, 1, 1]
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    o[5] = 1
    paint((x + 0.5) / w, (y + 0.5) / h, o)
    const i = y * w + x
    height[i] = o[0]
    color.set([byte(o[1]), byte(o[2]), byte(o[3]), byte(o[5])], i * 4)
    rough.set([255, byte(o[4]), 255, 255], i * 4)
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const at = (a: number, b: number): number => height[Math.min(h - 1, Math.max(0, b)) * w + Math.min(w - 1, Math.max(0, a))]
    const nx = (at(x - 1, y) - at(x + 1, y)) * relief
    const ny = (at(x, y - 1) - at(x, y + 1)) * relief
    const l = 1 / Math.hypot(nx, ny, 1)
    normal.set([byte(nx * l * 0.5 + 0.5), byte(ny * l * 0.5 + 0.5), byte(l * 0.5 + 0.5), 255], (y * w + x) * 4)
  }
  const make = (data: Uint8Array<ArrayBuffer>, srgb = false): THREE.DataTexture => {
    const t = new THREE.DataTexture(data, w, h)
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

const freeMaps = (m: THREE.MeshStandardMaterial): void => {
  for (const t of [m.map, m.normalMap, m.roughnessMap]) t?.dispose()
  m.dispose()
}

/** The monument's medallion: iron, then bronze, then gold, struck deep; from level 4 its hollows glow. */
export function crestMaterial(faction: FactionId, level: CityLevel, size: number): { material: THREE.MeshStandardMaterial; dispose: () => void } {
  const metal: Rgb = level === 1 ? [0.44, 0.42, 0.4] : level < 4 ? [0.72, 0.5, 0.28] : [0.95, 0.74, 0.36]
  const noise = makeNoise(31)
  const maps = painted(size, size, size / 40, (u, v, o) => {
    const x = u * 2.1 - 1.05
    const y = v * 2.1 - 1.05
    const s = sigil(faction, x, y)
    const wear = noise(u, v, 9, 9, 4)
    const hammer = noise(u, v, 26, 26, 2)
    const old = smooth(0.45, 0.75, noise(u + 0.4, v, 5, 5, 4)) * (1 - s) * (level === 5 ? 0.35 : 0.8)
    o[0] = s * 1 + hammer * 0.1 + wear * 0.06
    // verdigris and soot gather in the low ground
    const c = mixRgb([metal[0] * (0.34 + s * 0.66), metal[1] * (0.34 + s * 0.66), metal[2] * (0.34 + s * 0.66)], level === 1 ? [0.3, 0.17, 0.1] : [0.17, 0.27, 0.22], old * 0.6)
    const k = 0.8 + wear * 0.3
    o[1] = c[0] * k
    o[2] = c[1] * k
    o[3] = c[2] * k
    o[4] = 0.28 + (1 - s) * 0.34 + old * 0.2 + (wear - 0.5) * 0.2
  })
  const material = new THREE.MeshStandardMaterial({ ...maps, metalness: level === 1 ? 0.8 : 0.92, roughness: 1, normalScale: new THREE.Vector2(1.2, 1.2), name: 'quarters-crest' })
  return { material, dispose: () => freeMaps(material) }
}

/** Streak banners: dyed cloth with the crest, five marks for every win counted, a cut hem. */
export function bannerMaterial(faction: FactionId, trim: BannerTrim, size: number): { material: THREE.MeshStandardMaterial; dispose: () => void } {
  const { main, dark, accent } = FACTION_COLORS[faction]
  // (Gale's own colours are pale: its banners are sky blue so that the sign shows)
  const field = mixRgb(rgb(faction === 'gale' ? 0x4f7690 : main), [0.16, 0.11, 0.08], 0.38)
  const deep = mixRgb(rgb(faction === 'gale' ? 0x2c4658 : dark), [0.08, 0.06, 0.05], 0.3)
  const sign: Rgb = trim === 2 ? [0.9, 0.68, 0.3] : trim === 1 ? [0.84, 0.76, 0.56] : mixRgb(rgb(accent), [0.86, 0.8, 0.66], 0.72)
  const noise = makeNoise(57)
  const tall = 2.24
  const w = size
  const h = size * 2
  const maps = painted(w, h, w / 170, (u, v, o) => {
    const down = (1 - v) * tall
    const side = Math.min(u, 1 - u)
    const threads = w / 3
    const weave = 0.5 + 0.5 * Math.sin(u * threads * Math.PI) * Math.sin(v * threads * tall * Math.PI)
    const wash = noise(u, v, 4, 8, 4)
    let c = mixRgb(field, deep, smooth(0.1, 0.075, side) * 0.9 + smooth(1.72, 1.78, down) * 0.7)
    const s = Math.max(
      sigil(faction, (u - 0.5) * 2.75, (0.82 - down) * 2.75),
      // a rule above and below the sign, and three lozenges under it
      smooth(0.012, 0.008, Math.abs(side - 0.075)) * smooth(1.76, 1.74, down) * smooth(0.06, 0.08, down),
      smooth(0.012, 0.008, Math.abs(down - 1.75)) * smooth(0.06, 0.075, side),
      ...[-1, 0, 1].map((i) => smooth(0.052, 0.044, Math.abs(u - 0.5 - i * 0.2) + Math.abs(down - 1.48) * 0.8)),
    )
    c = mixRgb(c, sign, s * 0.94)
    const k = (0.72 + wash * 0.42) * (0.88 + weave * 0.16) * (1 - smooth(1.9, 2.24, down) * 0.2)
    o[0] = weave * 0.35 + s * 0.8 + wash * 0.3
    o[1] = c[0] * k
    o[2] = c[1] * k
    o[3] = c[2] * k
    o[4] = 0.92 - s * (trim === 2 ? 0.4 : 0.1)
    // the hem is cut to a swallow's tail
    o[5] = down < tall - 0.2 + Math.abs(u - 0.5) * 0.4 ? 1 : 0
  })
  const material = new THREE.MeshStandardMaterial({ ...maps, roughness: 1, metalness: 0, side: THREE.DoubleSide, alphaTest: 0.5, name: 'quarters-banner' })
  flies(material)
  return { material, dispose: () => freeMaps(material) }
}

/** The cloth moves more the further it hangs from its bar; every banner in its own time. The clock is the grass's own. */
function flies(m: THREE.Material): void {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWindClock = WIND_CLOCK
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWindClock;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        float bDown = 1.0 - uv.y;
        float bOwn = instanceMatrix[3][2] * 1.7 + instanceMatrix[3][0];
        float bA = bDown * 4.2 - uWindClock * 2.6 + bOwn + uv.x * 1.6;
        float bB = bDown * 2.1 - uWindClock * 1.3 + bOwn * 0.6;
        objectNormal = normalize(objectNormal + vec3(-0.12 * cos(bA) * bDown, 0.24 * cos(bA) * bDown + 0.1 * cos(bB) * bDown, 0.0));`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed.z += (sin(bA) * 0.075 + sin(bB) * 0.1 + 0.03) * bDown;
        transformed.x += sin(bB + 1.0) * 0.035 * bDown;`)
  }
  m.customProgramCacheKey = () => 'quarters-banner'
}

/** A banner's cloth from its bar down, with the folds it hangs in. */
export function bannerCloth(width: number, drop: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(width, drop, 12, 16).translate(0, -drop / 2, 0)
  const pos = g.getAttribute('position')
  const uv = g.getAttribute('uv')
  for (let i = 0; i < pos.count; i++) {
    const down = 1 - uv.getY(i)
    pos.setZ(i, (Math.sin(uv.getX(i) * 14 + down) * 0.024 + Math.sin(uv.getX(i) * 6.2 + 1) * 0.022) * down ** 0.6)
  }
  g.computeVertexNormals()
  return g
}
