// The waving banners: one instanced mesh for a view's walls, one for the plaza. The cloth moves in the vertex shader of a
// standard material, so the city's sun, night, shadows and fog hold for it.
import * as THREE from 'three'
import { emblemShapes, hemAt, shapesField, type ShapesField } from './emblem.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { CLOTH, WIND } from './looks.ts'
import type { Hang } from './places.ts'

/** The picture: cloth on the left, the plain metal of bar and pole down the right. */
export const PICTURE = { width: 128, height: 256, cloth: 112 } as const

const mix = (a: number, b: number, k: number): number => a + (b - a) * k
const step = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** The pattern over the hem, 0..1: courses of stone, tongues of fire, rolling waves, slanting gusts. `d`: 0 top .. 1 hem. */
function pattern(faction: FactionId, u: number, d: number): number {
  if (d < 0.62) return 0
  const line = (v: number, wide: number): number => 1 - step(wide * 0.6, wide, Math.abs(v))
  if (faction === 'stone') {
    const row = (d - 0.66) / 0.075
    const at = u * 3 + (Math.floor(row) % 2) * 0.5
    return row < 0 || row > 3 ? 0 : Math.max(line(Math.min(row % 1, 1 - (row % 1)), 0.1), line(Math.min(at % 1, 1 - (at % 1)), 0.05))
  }
  if (faction === 'flame') return step(0, 0.02, d - (0.86 - 0.17 * Math.abs(Math.sin(u * Math.PI * 3)) ** 0.7))
  if (faction === 'tide') return Math.max(...[0.7, 0.78, 0.86].map((y) => line(d - y - 0.018 * Math.sin(u * Math.PI * 4 + y * 30), 0.014)))
  return Math.max(...[0, 0.09, 0.18].map((k) => line(d - 0.68 - k - 0.07 * u * u, 0.015)))
}

/** One point of the cloth: how much trim and how much thread lie over the field. */
export function clothAt(faction: FactionId, emblem: ShapesField, u: number, d: number): { trim: number; thread: number } {
  const edge = Math.min(u, 1 - u)
  const trim = Math.max(1 - step(0.05, 0.065, edge), 1 - step(0.025, 0.035, d))
  const seam = step(0.08, 0.088, edge) * (1 - step(0.1, 0.108, edge))
  const sign = 1 - step(-0.02, 0.03, emblem((u - 0.5) / 0.33, (0.33 - d) / 0.17))
  const inside = step(0.1, 0.13, edge)
  return { trim, thread: Math.max(sign, seam * 0.8, pattern(faction, u, d) * inside) * (1 - trim) }
}

export function paintCloth(faction: FactionId): THREE.DataTexture {
  const { width: W, height: H, cloth: C } = PICTURE
  const { field, trim, thread } = CLOTH[faction]
  const bytes = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  const [f, t, s] = [field, trim, thread].map(bytes)
  const emblem = shapesField(emblemShapes(faction))
  const px = new Uint8Array(W * H * 4)
  for (let y = 0; y < H; y++) {
    // (a data texture's first row is v = 0: the hem)
    const d = 1 - (y + 0.5) / H
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4
      const k = x < C ? clothAt(faction, emblem, (x + 0.5) / C, d) : { trim: 1, thread: 0 }
      // woven, and a little faded to the hem
      const weave = x < C ? (0.94 + 0.06 * ((x ^ y) & 1)) * (1 - 0.1 * d) : 1
      for (let c = 0; c < 3; c++) px[o + c] = Math.round(mix(mix(f[c], t[c], k.trim), s[c], k.thread * 0.88) * weave)
      px[o + 3] = 255
    }
  }
  const map = new THREE.DataTexture(px, W, H)
  map.colorSpace = THREE.SRGBColorSpace
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.anisotropy = 4
  map.needsUpdate = true
  return map
}

/** How far the cloth stands out from where it hangs (m). `lean` 0.5 or more: never behind it, so never in the wall.
 *  The same sum as `ebOut` below. */
export function clothOut(u: number, d: number, t: number, phase: number, reach: number, lean: number): number {
  const w1 = t * 2.3 - d * 4.2 + u * 1.4 + phase
  const w2 = t * 3.7 - d * 7.5 - u * 2.1 + phase * 1.7
  const gust = 0.75 + 0.25 * Math.sin(t * 0.43 + phase * 0.3)
  return reach * gust * d ** 1.4 * (lean + 0.32 * Math.sin(w1) + 0.18 * Math.sin(w2))
}

const OUT = /* glsl */ `
attribute vec3 aCloth; // across, down, and 0 for bar and pole
uniform float uTime;
uniform vec4 uCloth; // width, length, reach, lean
vec3 ebOut(vec3 c, float phase) { // out, and its slope across and down
  float w1 = uTime * 2.3 - c.y * 4.2 + c.x * 1.4 + phase;
  float w2 = uTime * 3.7 - c.y * 7.5 - c.x * 2.1 + phase * 1.7;
  float k = uCloth.z * (0.75 + 0.25 * sin(uTime * 0.43 + phase * 0.3)) * c.z;
  float e = pow(c.y, 1.4);
  float s = uCloth.w + 0.32 * sin(w1) + 0.18 * sin(w2);
  float c1 = 0.32 * cos(w1), c2 = 0.18 * cos(w2);
  return k * vec3(e * s, e * (c1 * 1.4 - c2 * 2.1), 1.4 * pow(c.y, 0.4) * s - e * (c1 * 4.2 + c2 * 7.5));
}
`

export interface ClothShape {
  width: number
  length: number
  /** metres the hem swings out, and how far it leans (0.5: only outward) */
  reach: number
  lean: number
  /** with a pole down to the ground */
  pole: boolean
}

/** The cloth hanging from the origin, its bar, and its pole. Its face looks along +z. */
export function clothGeometry(faction: FactionId, o: ClothShape, fine: boolean): THREE.BufferGeometry {
  const pos: number[] = []
  const nor: number[] = []
  const uv: number[] = []
  const at: number[] = []
  const index: number[] = []
  const cols = fine ? 6 : 4
  const rows = fine ? 12 : 8
  const share = PICTURE.cloth / PICTURE.width
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const u = i / cols
    const d = (j / rows) * hemAt(faction, 'war', u)
    pos.push((u - 0.5) * o.width, -d * o.length, 0)
    nor.push(0, 0, 1)
    uv.push((0.01 + u * 0.98) * share, 1 - d)
    at.push(u, d, 1)
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = j * (cols + 1) + i
    const b = a + cols + 1
    index.push(a, b, b + 1, a, b + 1, a + 1)
  }
  const add = (g: THREE.BufferGeometry): void => {
    const from = pos.length / 3
    pos.push(...g.getAttribute('position').array)
    nor.push(...g.getAttribute('normal').array)
    const n = g.getAttribute('position').count
    for (let i = 0; i < n; i++) {
      uv.push((share + 1) / 2, 0.5)
      at.push(0, 0, 0)
    }
    for (const i of g.index!.array) index.push(from + i)
    g.dispose()
  }
  add(new THREE.CylinderGeometry(0.035, 0.035, o.width + 0.24, 6).rotateZ(Math.PI / 2))
  if (o.pole) {
    // (it stands behind the cloth's middle)
    add(new THREE.CylinderGeometry(0.045, 0.065, POLE_RISE + o.length * 1.62, 6, 1).translate(0, POLE_RISE - (POLE_RISE + o.length * 1.62) / 2, -0.07))
    add(new THREE.OctahedronGeometry(0.13).setIndex(Array.from({ length: 24 }, (_, i) => i)).translate(0, POLE_RISE + 0.1, -0.07))
  } else for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.07, 0.07, 0.24).translate(s * (o.width / 2 + 0.06), 0, -0.12))
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('aCloth', new THREE.Float32BufferAttribute(at, 3))
  g.setIndex(index)
  return g
}

/** The pole over the bar (m). */
const POLE_RISE = 0.3

export type Banners = THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>

export function makeBanners(name: string, faction: FactionId, map: THREE.Texture, time: THREE.IUniform<number>, o: ClothShape, hangs: readonly Hang[], fine: boolean): Banners {
  const material = new THREE.MeshStandardMaterial({ name, map, roughness: 0.88, side: THREE.DoubleSide })
  const cloth = { value: new THREE.Vector4(o.width, o.length, o.reach * WIND[faction], o.lean) }
  material.onBeforeCompile = (s) => {
    s.uniforms.uTime = time
    s.uniforms.uCloth = cloth
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${OUT}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        vec3 ebO = ebOut(aCloth, instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 1.3);
        if (aCloth.z > 0.5) objectNormal = normalize(vec3(-ebO.y / uCloth.x, ebO.z / uCloth.y, 1.0));`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.z += ebO.x;')
  }
  material.customProgramCacheKey = () => 'eb-city-banner'
  const mesh = new THREE.InstancedMesh(clothGeometry(faction, o, fine), material, hangs.length)
  mesh.name = name
  const m = new THREE.Matrix4()
  hangs.forEach((h, i) => mesh.setMatrixAt(i, m.makeRotationY(h.yaw).setPosition(h.x, h.y, h.z)))
  // (they stand all round the city: one of them is always near the view)
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  return mesh
}
