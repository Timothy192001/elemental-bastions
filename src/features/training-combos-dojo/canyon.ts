// The trials' ground: the bed of a dry river on the floor of a canyon, as Trial 2's field is. Cracked earth that rises
// into banks round the ring, stacks of banded sandstone and the canyon's wall behind them. Shapes and colours only, made
// once from seeded numbers: two draw calls, and nothing moves.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { clamp } from '../../bases/core/index.ts'

/** The level the ring stands on (m), and metres of ground a repeat of the cracked earth covers. */
export const FLOOR = -0.16
const TILE = 4.4
const GROUND = { x: 34, z0: -24, z1: 22, cell: 0.75 } as const

const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/** A seeded lattice noise, 0..1. */
function noise(x: number, z: number, seed: number): number {
  const at = (i: number, j: number): number => {
    const s = Math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453
    return s - Math.floor(s)
  }
  const i = Math.floor(x)
  const j = Math.floor(z)
  const u = smooth(0, 1, x - i)
  const v = smooth(0, 1, z - j)
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v
}

/** Stacks and boulders: where, how thick and tall (m). The ones by the ring stand inside the sun's shadow box. */
export const ROCKS = [
  { x: -5.9, z: -4.3, r: 0.62, h: 0.95 }, { x: -6.7, z: -3.3, r: 0.36, h: 0.42 }, { x: 6.1, z: -4.6, r: 0.75, h: 1.35 }, { x: 5.4, z: -5.4, r: 0.4, h: 0.5 },
  { x: -9.6, z: -8.2, r: 1.35, h: 4.6 }, { x: 10.4, z: -9.4, r: 1.6, h: 5.6 }, { x: 3.4, z: -11.6, r: 1.05, h: 3.1 }, { x: -15.5, z: -10.5, r: 2, h: 6.4 }, { x: 18, z: -8.5, r: 1.7, h: 4.2 },
  { x: -3.6, z: -12.6, r: 0.8, h: 1.3 }, { x: 12.9, z: -7.4, r: 0.6, h: 0.8 }, { x: -11.8, z: -6.4, r: 0.7, h: 0.9 },
] as const

/** Metres outside the ring's own rectangle. */
const beyond = (x: number, z: number): number => Math.hypot(Math.max(0, Math.abs(x) - 4.4), Math.max(0, Math.abs(z) - 3.4))

/** How high the ground lies: level under the ring and before the camera, in banks behind and beside them. */
export function groundAt(x: number, z: number): number {
  const out = smooth(0.9, 9, beyond(x, z)) * smooth(4, -2, z)
  const swell = (noise(x * 0.17, z * 0.17, 3) - 0.38) * 2.1 + (noise(x * 0.46, z * 0.46, 8) - 0.5) * 0.5
  const foot = smooth(-13, -20, z) * 2.6 // (fallen rock at the foot of the wall)
  // small unevenness from the ring's edge on, so the sun finds something to light
  const rough = (noise(x * 1.1, z * 1.1, 5) - 0.5) * 0.14 * smooth(0.2, 1.4, beyond(x, z))
  return FLOOR + swell * out + foot + rough
}

/** How much light from all round reaches the ground: 1 in the open, less at the foot of the ring and of every rock. */
export function openAt(x: number, z: number): number {
  let k = 1 - 0.5 * (1 - smooth(0, 0.9, beyond(x, z)))
  for (const o of ROCKS) k = Math.min(k, 1 - 0.6 * (1 - smooth(o.r * 0.85, o.r * 0.85 + 0.35 + o.h * 0.22, Math.hypot(x - o.x, z - o.z))))
  return k
}

export function groundShape(): THREE.BufferGeometry {
  const { x: X, z0, z1, cell } = GROUND
  const nx = Math.round((2 * X) / cell)
  const nz = Math.round((z1 - z0) / cell)
  const g = new THREE.PlaneGeometry(2 * X, z1 - z0, nx, nz).rotateX(-Math.PI / 2).translate(0, 0, (z0 + z1) / 2)
  const p = g.attributes.position
  const uv = g.attributes.uv
  const colours = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i)
    const z = p.getZ(i)
    p.setY(i, groundAt(x, z))
    uv.setXY(i, x / TILE, z / TILE)
    // pale silt in the hollows, redder earth on the banks; no two stretches alike
    const bank = clamp((p.getY(i) - FLOOR) * 0.9, 0, 1)
    const tone = 0.7 * openAt(x, z) * (0.78 + 0.44 * noise(x * 0.12, z * 0.12, 11)) * (0.88 + 0.24 * noise(x * 0.6, z * 0.6, 17))
    colours[i * 3] = tone * (0.98 + 0.06 * bank)
    colours[i * 3 + 1] = tone * (0.9 - 0.1 * bank)
    colours[i * 3 + 2] = tone * (0.76 - 0.2 * bank)
  }
  g.setAttribute('color', new THREE.BufferAttribute(colours, 3))
  g.computeVertexNormals()
  return g
}

/** One stack: harder beds stand out, softer ones are worn back, and it is no more round than it is square. */
function stack(o: (typeof ROCKS)[number], seed: number): THREE.BufferGeometry {
  const tall = o.h > 2
  const g = new THREE.CylinderGeometry(1, 1, 1, tall ? 26 : 18, tall ? 30 : 10)
  const p = g.attributes.position
  const open = new Float32Array(p.count)
  const y0 = groundAt(o.x, o.z) - 0.35
  const h = o.h + 0.35
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i)
    const z = p.getZ(i)
    const u = p.getY(i) + 0.5
    const a = Math.atan2(z, x)
    const cx = Math.cos(a)
    const cz = Math.sin(a)
    const beds = smooth(0.3, 0.7, noise(u * h * 1.5 + 3, seed, seed)) * 0.17 + noise(u * h * 5, seed + 4, seed) * 0.07
    const face = 0.74 + 0.42 * noise(cx * 1.3 + 5, cz * 1.3 + 5 + u * 0.7, seed) + 0.16 * noise(cx * 4 + 9, cz * 4 + u * h * 0.9, seed)
    const foot = 0.45 * (1 - smooth(0, 0.2, u))
    const cap = 1 - 0.55 * smooth(tall ? 0.94 : 0.7, 1, u) ** 2
    const r = o.r * (0.78 - (tall ? 0.16 : 0.05) * u + beds + foot) * face * cap * Math.min(1, Math.hypot(x, z))
    const y = u * h * (0.9 + 0.14 * noise(cx * 1.3 + 9, cz * 1.3 + 9, seed))
    p.setXYZ(i, o.x + cx * r, y0 + y, o.z + cz * r)
    open[i] = (0.4 + 0.6 * smooth(0.2, 1.1, y)) * (0.74 + 1.5 * beds)
  }
  g.setAttribute('aOpen', new THREE.BufferAttribute(open, 1))
  return g
}

/** The canyon's wall in an arc behind the ring: a slope of fallen rock, a cliff, a ledge, a second cliff. */
function wall(): THREE.BufferGeometry {
  const n = 170
  const rows = 34
  const g = new THREE.PlaneGeometry(1, 1, n, rows)
  const p = g.attributes.position
  const open = new Float32Array(p.count)
  for (let i = 0; i < p.count; i++) {
    const s = 1 - Math.floor(i / (n + 1)) / rows
    const a = ((i % (n + 1)) / n - 0.5) * 2.7
    // buttresses and side canyons; the rim in flat tables
    const fold = Math.abs(Math.sin(a * 6.1 + 0.7)) * 2.4 + Math.abs(Math.sin(a * 14.3 + 2)) * 1 + noise(a * 19 + 40, s * 2.5, 23) * 0.9
    const table = 6.6 + 3 * smooth(0.42, 0.5, noise(a * 2.6 + 7, 0, 31)) + 2.2 * smooth(0.55, 0.62, noise(a * 5.2 + 13, 0, 37))
    const u = Math.min(1, s / 0.97)
    const y = u * table
    const beds = smooth(0.3, 0.7, noise(y * 1.1, 2, 41)) * 0.55 + noise(y * 3.6, 7, 43) * 0.22
    const back = -3 * (1 - smooth(0, 0.2, s)) + 1.7 * smooth(0.5, 0.54, s) + 7 * smooth(0.97, 1, s) + 0.6 * u
    const r = 22 - fold + back - beds
    p.setXYZ(i, Math.sin(a) * r * 1.25, FLOOR + 0.6 + y, 2 - Math.cos(a) * r)
    open[i] = (0.45 + 0.55 * smooth(0.02, 0.25, s)) * (0.64 + 0.36 * smooth(0.4, 2.8, fold)) * (0.78 + 0.4 * beds)
  }
  g.setAttribute('aOpen', new THREE.BufferAttribute(open, 1))
  return g
}

export function rockShape(): THREE.BufferGeometry {
  const parts = [...ROCKS.map((o, i) => stack(o, i + 1)), wall()].map((g) => g.deleteAttribute('uv'))
  const all = mergeGeometries(parts)
  for (const g of parts) g.dispose()
  all.computeVertexNormals()
  return all
}

// Sandstone in level beds, some dark, some pale, and the rock's own grain from the three sides it is seen from.
const ROCK = /* glsl */ `
#include <map_fragment>
{
  vec3 drW = pow(abs(vDrN), vec3(4.0));
  drW /= drW.x + drW.y + drW.z;
  #define DR_AT(k) (texture2D(map, vDrP.zy * (k)).rgb * drW.x + texture2D(map, vDrP.xz * (k)).rgb * drW.y + texture2D(map, vDrP.xy * (k)).rgb * drW.z)
  vec3 drC = DR_AT(0.23) * 0.65 + DR_AT(0.061) * 0.35;
  float drL = dot(drC, vec3(0.3, 0.59, 0.11));
  float drY = vDrP.y + (drL - 0.3) * 0.5;
  float drBed = 0.8 + 0.2 * sin(drY * 2.3 + 0.8 * sin(drY * 0.9)) + 0.12 * sin(drY * 8.7) * smoothstep(-0.4, 0.6, sin(drY * 0.7));
  vec3 drHue = mix(vec3(0.60, 0.33, 0.18), vec3(0.76, 0.53, 0.33), smoothstep(0.72, 1.05, drBed));
  diffuseColor.rgb = drHue * drBed * (0.3 + 2.1 * drL) * vOpen;
  dgGrain = drL * 0.09;
}`

const texel = (r: number, g: number, b: number): THREE.DataTexture => {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.needsUpdate = true
  return t
}

export class Canyon {
  readonly group = new THREE.Group()
  /** the scans are there, or are not to be had: the ground is plain earth then */
  readonly ready: Promise<void>
  private readonly ground: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  private readonly rocks: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  private readonly relief: { value: THREE.Texture } = { value: texel(128, 128, 200) }
  private gone = false

  /** `load`: the picture at an address, or null; `fine`: how sharp it stays at a low angle. */
  constructor(fine: number, load: (url: string) => Promise<THREE.Texture | null> = picture) {
    const earth = new THREE.MeshStandardMaterial({ name: 'dojo-ground', vertexColors: true, roughness: 0.94, map: texel(150, 122, 92) })
    earth.map!.colorSpace = THREE.SRGBColorSpace
    // the scan keeps two parts of its tilt and, in the third, how high it is: the cracks are dark and deep
    earth.onBeforeCompile = (s) => {
      s.uniforms.tRelief = this.relief
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D tRelief;')
        .replace('#include <map_fragment>', '#include <map_fragment>\nvec3 dgN = texture2D(tRelief, vMapUv).xyz;\ndiffuseColor.rgb *= 0.34 + 0.8 * smoothstep(0.12, 0.72, dgN.z);')
        .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + mat3(viewMatrix) * vec3((dgN.x - 0.5) * 2.1, 0.0, (0.5 - dgN.y) * 2.1));')
    }
    earth.customProgramCacheKey = () => 'dojo-ground'
    this.ground = new THREE.Mesh(groundShape(), earth)
    this.ground.receiveShadow = true
    const rock = new THREE.MeshStandardMaterial({ name: 'dojo-rock', roughness: 0.93, map: texel(118, 118, 118) })
    rock.map!.colorSpace = THREE.SRGBColorSpace
    rock.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aOpen;\nvarying vec3 vDrP;\nvarying vec3 vDrN;\nvarying float vOpen;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDrP = position;\nvDrN = normal;\nvOpen = aOpen;')
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vDrP;\nvarying vec3 vDrN;\nvarying float vOpen;\nfloat dgGrain;')
        .replace('#include <map_fragment>', ROCK)
        // (the grain tilts the light: how fast it changes across the picture)
        .replace('#include <normal_fragment_maps>', `{
  vec3 drX = dFdx(vViewPosition), drYv = dFdy(vViewPosition);
  vec3 drA = cross(drYv, normal), drB = cross(normal, drX);
  float drD = dot(drX, drA);
  normal = normalize(abs(drD) * normal - sign(drD) * (dFdx(dgGrain) * drA + dFdy(dgGrain) * drB) * 1.6);
}`)
    }
    rock.customProgramCacheKey = () => 'dojo-rock'
    this.rocks = new THREE.Mesh(rockShape(), rock)
    this.rocks.castShadow = this.rocks.receiveShadow = true
    this.group.name = 'dojo-canyon'
    this.group.add(this.ground, this.rocks)
    const put = (t: THREE.Texture | null, into: (t: THREE.Texture) => void): void => {
      if (!t) return
      if (this.gone) return t.dispose()
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.anisotropy = fine
      into(t)
    }
    this.ready = Promise.all([
      load('./textures/mud_cracked_dry_03_col.jpg').then((t) => put(t, (map) => {
        map.colorSpace = THREE.SRGBColorSpace
        earth.map!.dispose()
        earth.map = map
      })),
      load('./textures/rock_face_col.jpg').then((t) => put(t, (map) => {
        map.colorSpace = THREE.SRGBColorSpace
        rock.map!.dispose()
        rock.map = map
      })),
      load('./textures/mud_cracked_dry_03_nh.jpg').then((t) => put(t, (map) => {
        this.relief.value.dispose()
        this.relief.value = map
      })),
    ]).then(() => {})
  }

  dispose(): void {
    this.gone = true
    for (const m of [this.ground, this.rocks]) m.material.map!.dispose()
    this.relief.value.dispose()
    for (const m of [this.ground, this.rocks]) {
      m.geometry.dispose()
      m.material.dispose()
    }
  }
}

/** Never fails: a phone without a line trains on plain earth. */
const picture = (url: string): Promise<THREE.Texture | null> => new THREE.TextureLoader().loadAsync(url).catch(() => null)
