// What holds the city's fire: braziers, wall torches, lantern posts and lit windows, one mesh per kind and faction.
// Every part says what it is made of in its vertices, so a whole fitting is one draw however many stand about.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { makeRng, type FactionId } from '../../core/index.ts'
import type { LampKind } from './ignite.ts'

/** What a part is made of. `glow` above 0: it glows as its fire does; below 0: as a lit window does. */
interface Stuff {
  color: number
  metal: number
  rough: number
  /** How strong and how fine the grain is. */
  bump: number
  glow?: number
}

interface FactionFittings {
  metal: Stuff
  trim: Stuff
  stone: Stuff
  /** Sides of the lamp house, and the shape of window tops. */
  sides: number
  arch: 'flat' | 'round' | 'point'
  /** Fire's colours, edge to heart, and the lamplight behind windows (linear, may pass 1). */
  flame: readonly [readonly number[], readonly number[], readonly number[]]
  light: number
  window: number
}

export const FITTINGS: Readonly<Record<FactionId, FactionFittings>> = {
  stone: {
    metal: { color: 0x6e4c2a, metal: 0.9, rough: 0.46, bump: 0.6 },
    trim: { color: 0xa87a3c, metal: 1, rough: 0.34, bump: 0.35 },
    stone: { color: 0x7e6a50, metal: 0, rough: 0.92, bump: 1.3 },
    sides: 4, arch: 'flat',
    flame: [[1.0, 0.16, 0.02], [2.6, 0.82, 0.12], [4.2, 2.5, 0.85]], light: 0xffa24a, window: 0xffa850,
  },
  flame: {
    metal: { color: 0x2b2725, metal: 0.85, rough: 0.55, bump: 0.9 },
    trim: { color: 0x7a2c1a, metal: 0.8, rough: 0.42, bump: 0.5 },
    stone: { color: 0x37312f, metal: 0, rough: 0.8, bump: 1.4 },
    sides: 6, arch: 'point',
    flame: [[1.1, 0.06, 0.01], [2.8, 0.42, 0.05], [4.4, 1.7, 0.4]], light: 0xff8a48, window: 0xff7434,
  },
  gale: {
    metal: { color: 0x9a9484, metal: 0.95, rough: 0.36, bump: 0.35 },
    trim: { color: 0xcdb987, metal: 1, rough: 0.28, bump: 0.25 },
    stone: { color: 0x9c968a, metal: 0, rough: 0.82, bump: 0.9 },
    sides: 8, arch: 'round',
    flame: [[0.9, 0.3, 0.08], [2.1, 1.25, 0.5], [3.4, 2.9, 1.9]], light: 0xffd9a0, window: 0xffd094,
  },
  tide: {
    metal: { color: 0x74838e, metal: 0.95, rough: 0.34, bump: 0.4 },
    trim: { color: 0xb4c6d0, metal: 1, rough: 0.24, bump: 0.25 },
    stone: { color: 0x84939c, metal: 0, rough: 0.7, bump: 0.9 },
    sides: 6, arch: 'round',
    flame: [[0.03, 0.32, 0.9], [0.24, 1.35, 2.1], [1.7, 3.2, 3.6]], light: 0x86dcf4, window: 0xffc486,
  },
}

const WOOD: Stuff = { color: 0x4a3322, metal: 0, rough: 0.85, bump: 0.9 }
const PITCH: Stuff = { color: 0x1a1512, metal: 0, rough: 0.7, bump: 1.4 }
const COAL: Stuff = { color: 0x120e0c, metal: 0, rough: 0.95, bump: 1.6, glow: 1 }
const PANE: Stuff = { color: 0x2c2a26, metal: 0, rough: 0.16, bump: 0.15, glow: 0.62 }
const GLASS: Stuff = { color: 0x0f1418, metal: 0, rough: 0.1, bump: 0.12, glow: -1 }

/** Where the fire sits (y up, z out from the wall or toward the path), and how big it is, metres. */
export interface FirePoint {
  y: number
  z: number
  size: number
}

export const FIRE_POINT: Readonly<Record<LampKind, FirePoint>> = {
  brazier: { y: 1.2, z: 0, size: 0.95 },
  torch: { y: 0.42, z: 0.36, size: 0.56 },
  lantern: { y: 2.62, z: 0.52, size: 0.16 },
  window: { y: 0, z: 0.1, size: 0 },
}

type V3 = [number, number, number]

/** Too slim for its worn edges to be seen. */
const thin = (w: number, h: number, d: number): boolean => Math.min(w, h, d) < 0.06

/** Collects parts, then hands out one geometry. */
class Maker {
  private readonly parts: THREE.BufferGeometry[] = []
  private readonly m = new THREE.Matrix4()

  put(geo: THREE.BufferGeometry, stuff: Stuff, at: V3 = [0, 0, 0], turn: V3 = [0, 0, 0]): this {
    const g = geo.index ? geo.toNonIndexed() : geo
    if (g !== geo) geo.dispose()
    g.applyMatrix4(this.m.makeRotationFromEuler(new THREE.Euler(...turn)).setPosition(...at))
    const n = g.getAttribute('position').count
    const c = new THREE.Color(stuff.color)
    const color = new Float32Array(n * 3)
    const surf = new Float32Array(n * 4)
    for (let i = 0; i < n; i++) {
      color.set([c.r, c.g, c.b], i * 3)
      surf.set([stuff.metal, stuff.rough, stuff.glow ?? 0, stuff.bump], i * 4)
    }
    g.setAttribute('color', new THREE.BufferAttribute(color, 3))
    g.setAttribute('aSurf', new THREE.BufferAttribute(surf, 4))
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'color', 'aSurf'].includes(name)) g.deleteAttribute(name)
    this.parts.push(g)
    return this
  }

  box(w: number, h: number, d: number, stuff: Stuff, at: V3, turn?: V3): this {
    return this.put(thin(w, h, d) ? new THREE.BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, 1, Math.min(w, h, d) * 0.16), stuff, at, turn)
  }

  /** Turned on a lathe: [radius, height] from the bottom up. */
  turned(profile: readonly (readonly [number, number])[], sides: number, stuff: Stuff, at: V3 = [0, 0, 0], turn?: V3): this {
    const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), sides, sides <= 8 ? Math.PI / sides : 0)
    if (sides > 8) return this.put(g, stuff, at, turn)
    // few sides are cut faces, not a curve
    const flat = g.toNonIndexed()
    g.dispose()
    flat.computeVertexNormals()
    return this.put(flat, stuff, at, turn)
  }

  rod(points: readonly V3[], radius: number, stuff: Stuff, sides = 5, steps = 6): this {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)))
    return this.put(new THREE.TubeGeometry(curve, steps, radius, sides), stuff)
  }

  ring(radius: number, thick: number, stuff: Stuff, y: number, z = 0): this {
    return this.put(new THREE.TorusGeometry(radius, thick, 4, radius > 0.2 ? 18 : 12), stuff, [0, y, z], [Math.PI / 2, 0, 0])
  }

  done(): THREE.BufferGeometry {
    const g = mergeGeometries(this.parts)
    for (const p of this.parts) p.dispose()
    this.parts.length = 0
    g.computeBoundingSphere()
    return g
  }
}

/** A heap of coals or stones, `r` across. */
function coals(k: Maker, r: number, y: number, z: number, count: number, size: number, stuff: Stuff): void {
  const rnd = makeRng(count * 7 + 3)
  for (let i = 0; i < count; i++) {
    const a = i * 2.4
    const d = Math.sqrt(i / count) * r
    const g = new THREE.IcosahedronGeometry(size * (0.75 + rnd() * 0.6), 0)
    g.scale(1, 0.75, 1.15)
    k.put(g, stuff, [Math.sin(a) * d, y + (1 - d / r) * size * 1.1, z + Math.cos(a) * d], [rnd() * 3, rnd() * 3, 0])
  }
}

function brazier(f: FactionId, s: FactionFittings): THREE.BufferGeometry {
  const k = new Maker()
  const bowlY = 0.86
  if (f === 'stone') {
    k.box(0.84, 0.14, 0.84, s.stone, [0, 0.07, 0]).box(0.66, 0.12, 0.66, s.stone, [0, 0.2, 0])
    k.turned([[0.4, 0.26], [0.33, 0.34], [0.29, 0.7], [0.38, 0.8], [0.4, 0.88], [0, 0.88]], 4, s.stone)
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2
      k.box(0.2, 0.26, 0.04, s.trim, [Math.sin(a) * 0.235, 0.52, Math.cos(a) * 0.235], [0, a, 0])
    }
  } else if (f === 'flame') {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2
      const p = (r: number, y: number): V3 => [Math.sin(a) * r, y, Math.cos(a) * r]
      k.rod([p(0.46, 0.02), p(0.33, 0.14), p(0.15, 0.5), p(0.3, 0.88), p(0.46, 1.16)], 0.026, s.metal, 6, 9)
      k.put(new THREE.SphereGeometry(0.05, 8, 6), s.metal, p(0.46, 0.04))
    }
    k.ring(0.17, 0.02, s.trim, 0.5).ring(0.31, 0.018, s.metal, 0.2)
  } else if (f === 'gale') {
    k.turned([[0.36, 0], [0.36, 0.06], [0.28, 0.12], [0.24, 0.16], [0.14, 0.24], [0.11, 0.5], [0.13, 0.72], [0.22, 0.86], [0, 0.88]], 16, s.stone)
    k.ring(0.13, 0.022, s.trim, 0.32).ring(0.14, 0.02, s.trim, 0.7)
    // fins like feathers swept round the bowl
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      const p = (r: number, y: number, on: number): V3 => [Math.sin(a + on) * r, y, Math.cos(a + on) * r]
      k.rod([p(0.2, 0.82, 0), p(0.42, 0.98, 0.15), p(0.48, 1.16, 0.36), p(0.43, 1.32, 0.56)], 0.015, s.trim, 4, 6)
    }
  } else {
    k.turned([[0.4, 0], [0.4, 0.1], [0.3, 0.18], [0.22, 0.3], [0.19, 0.62], [0.27, 0.8], [0.3, 0.88], [0, 0.88]], 6, s.stone)
    k.ring(0.235, 0.02, s.trim, 0.3).ring(0.22, 0.02, s.trim, 0.66)
  }
  // a hammered bowl with a rolled rim, thick enough to see
  k.turned([[0.06, 0], [0.24, 0.05], [0.38, 0.17], [0.43, 0.3], [0.46, 0.31], [0.46, 0.27], [0.4, 0.28], [0.35, 0.17], [0.2, 0.09], [0, 0.08]], 20, s.metal, [0, bowlY, 0])
  k.ring(0.45, 0.024, s.trim, bowlY + 0.3)
  coals(k, 0.32, bowlY + 0.22, 0, 20, 0.09, COAL)
  return k.done()
}

function torch(f: FactionId, s: FactionFittings): THREE.BufferGeometry {
  const k = new Maker()
  k.box(0.2, 0.44, 0.045, s.metal, [0, 0, 0.022]).box(0.13, 0.34, 0.03, s.trim, [0, 0, 0.05])
  for (const y of [-0.17, 0.17]) k.put(new THREE.SphereGeometry(0.022, 6, 4), s.metal, [0, y, 0.055])
  k.rod([[0, -0.12, 0.05], [0, -0.2, 0.18], [0, -0.13, 0.27], [0, 0.0, 0.3]], 0.02, s.metal, 5, 7)
  k.rod([[0, 0.08, 0.05], [0, 0.1, 0.16], [0, 0.1, 0.24]], 0.016, s.metal, 4, 3)
  // it leans out from the wall
  const lean: V3 = [0.16, 0, 0]
  k.turned([[0, -0.3], [0.026, -0.29], [0.034, 0], [0.042, 0.22], [0, 0.23]], 9, WOOD, [0, 0.02, 0.29], lean)
  k.turned([[0.04, 0], [0.066, 0.03], [0.07, 0.1], [0.058, 0.17], [0, 0.19]], 10, PITCH, [0, 0.19, 0.318], lean)
  k.ring(0.06, 0.012, s.trim, 0.1, 0.302)
  // the cage round its head
  const bars = f === 'flame' ? 6 : 4
  for (let i = 0; i < bars; i++) {
    const a = ((i + 0.5) / bars) * Math.PI * 2
    const p = (r: number, y: number): V3 => [Math.sin(a) * r, y, 0.32 + Math.cos(a) * r]
    k.rod([p(0.05, 0.13), p(0.1, 0.22), p(0.1, 0.34), p(f === 'flame' ? 0.14 : 0.115, 0.42)], 0.009, s.metal, 4, 4)
  }
  k.ring(0.102, 0.009, s.metal, 0.32, 0.32)
  coals(k, 0.05, 0.37, 0.33, 6, 0.034, COAL)
  return k.done()
}

function lantern(f: FactionId, s: FactionFittings): THREE.BufferGeometry {
  const k = new Maker()
  const metalPost = f === 'flame' || f === 'gale'
  const post = metalPost ? s.metal : s.stone
  const sides = metalPost ? 12 : f === 'stone' ? 4 : 6
  const thick = metalPost ? 0.055 : f === 'stone' ? 0.15 : 0.12
  k.turned([[0.25, 0], [0.25, 0.1], [0.19, 0.16], [0.17, 0.34], [thick, 0.44], [thick * 0.8, 2.9], [0, 2.94]], sides, metalPost ? s.metal : s.stone)
  k.ring(thick * 1.25, 0.018, s.trim, 0.46).ring(thick * 1.05, 0.016, s.trim, 2.5)
  k.turned([[thick, 0], [thick * 1.35, 0.05], [thick * 0.7, 0.12], [thick * 0.8, 0.17], [0, 0.26]], 10, s.trim, [0, 2.9, 0])
  // the arm, with a scroll under it
  k.rod([[0, 2.76, 0], [0, 3.04, 0.2], [0, 3.1, 0.42], [0, 3.0, 0.52]], 0.024, s.metal, 5, 9)
  k.rod([[0, 2.5, thick * 0.7], [0, 2.66, 0.2], [0, 2.86, 0.26], [0, 2.92, 0.17], [0, 2.82, 0.15]], 0.014, s.metal, 4, 9)
  k.rod([[0, 3.01, 0.52], [0, 2.95, 0.52], [0, 2.9, 0.52]], 0.01, s.metal, 4, 1)
  // the lamp house
  const n = s.sides
  const r = 0.17
  const [y0, y1] = [2.42, 2.76]
  const z = FIRE_POINT.lantern.z
  k.turned([[0, -0.07], [r * 0.5, -0.05], [r * 1.12, -0.02], [r * 1.12, 0.02], [0, 0.03]], n, s.metal, [0, y0, z])
  k.turned([[r * 1.3, 0], [r * 1.26, 0.03], [r * 0.7, 0.1], [r * 0.3, 0.13], [0.03, 0.17], [0, 0.2]], n, post === s.stone ? s.trim : s.metal, [0, y1, z])
  k.turned([[r * 0.8, 0.02], [r * 0.93, y1 - y0]], n, PANE, [0, y0, z])
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * Math.PI * 2
    const p = (d: number, y: number): V3 => [Math.sin(a) * d, y, z + Math.cos(a) * d]
    k.rod([p(r * 0.84, y0), p(r * 0.98, y1)], 0.012, s.metal, 4, 1)
  }
  k.ring(r * 0.92, 0.008, s.metal, (y0 + y1) / 2 + 0.05, z)
  return k.done()
}

/** The outline of a window opening, wall to wall `w`, top included in `h`, its middle at 0. */
function opening(arch: FactionFittings['arch'], w: number, h: number): THREE.Shape {
  const [a, b] = [w / 2, h / 2]
  const s = new THREE.Shape().moveTo(-a, -b).lineTo(a, -b)
  if (arch === 'flat') return s.lineTo(a, b).lineTo(-a, b).closePath() as THREE.Shape
  s.lineTo(a, b - a)
  if (arch === 'round') s.absarc(0, b - a, a, 0, Math.PI, false)
  else s.quadraticCurveTo(a * 0.85, b - a * 0.35, 0, b).quadraticCurveTo(-a * 0.85, b - a * 0.35, -a, b - a)
  return s.closePath() as THREE.Shape
}

function window(s: FactionFittings): THREE.BufferGeometry {
  const k = new Maker()
  const [w, h] = [0.92, 1.6]
  const frame = opening(s.arch, w + 0.32, h + 0.32)
  frame.holes.push(opening(s.arch, w, h))
  k.put(new THREE.ExtrudeGeometry(frame, { depth: 0.13, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1, curveSegments: 6 }), s.stone, [0, 0, -0.02])
  const sash = opening(s.arch, w, h)
  sash.holes.push(opening(s.arch, w - 0.11, h - 0.11))
  k.put(new THREE.ExtrudeGeometry(sash, { depth: 0.05, bevelEnabled: false, curveSegments: 6 }), WOOD, [0, 0, 0.02])
  k.put(new THREE.ShapeGeometry(opening(s.arch, w - 0.08, h - 0.08), 6), GLASS, [0, 0, 0.03])
  k.box(w + 0.46, 0.1, 0.26, s.stone, [0, -h / 2 - 0.12, 0.09])
  k.box(0.05, h - 0.06, 0.045, WOOD, [0, 0, 0.055])
  for (const y of [-0.36, 0.06, s.arch === 'flat' ? 0.45 : 0.36]) k.box(w - 0.04, 0.034, 0.04, WOOD, [0, y, 0.05])
  return k.done()
}

export function buildFitting(kind: LampKind, faction: FactionId): THREE.BufferGeometry {
  const s = FITTINGS[faction]
  if (kind === 'brazier') return brazier(faction, s)
  if (kind === 'torch') return torch(faction, s)
  if (kind === 'lantern') return lantern(faction, s)
  return window(s)
}

/** A colour of light, pulled to full strength, linear. */
const lightColor = (hex: number, power: number): THREE.Color => new THREE.Color(hex).multiplyScalar(power)

/**
 * One material for every fitting of a faction. Per vertex: colour and `aSurf` (metal, rough, glow, grain); per
 * instance: `aLit` (how it burns now) and `aSeed`. Grain, dents and soot come from the noise picture, laid on from
 * three sides, so nothing needs uvs and no two lamps are weathered alike.
 */
function makeMaterial(faction: FactionId, noise: THREE.Texture): THREE.MeshStandardMaterial {
  const s = FITTINGS[faction]
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 1, roughness: 1 })
  const [, mid] = s.flame
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uNoise = { value: noise }
    sh.uniforms.uFire = { value: new THREE.Color(mid[0], mid[1], mid[2]) }
    sh.uniforms.uRoom = { value: lightColor(s.window, 0.85) }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', 'attribute vec4 aSurf;\nattribute float aLit;\nattribute float aSeed;\nvarying vec4 vSurf;\nvarying vec3 vAt;\nvarying vec3 vFace;\nvarying float vLit;\nvarying float vSeed;\n#include <common>')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = aSurf;\nvAt = position;\nvFace = normal;\nvLit = aLit;\nvSeed = aSeed;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `uniform sampler2D uNoise;
uniform vec3 uFire;
uniform vec3 uRoom;
varying vec4 vSurf;
varying vec3 vAt;
varying vec3 vFace;
varying float vLit;
varying float vSeed;
vec4 cityGrain(float scale) {
  vec3 w = pow(abs(normalize(vFace)), vec3(4.0));
  w /= w.x + w.y + w.z;
  vec3 p = vAt * scale + vSeed * 3.7;
  return texture2D(uNoise, p.zy) * w.x + texture2D(uNoise, p.xz) * w.y + texture2D(uNoise, p.xy) * w.z;
}
#include <common>`)
      .replace('#include <color_fragment>', `#include <color_fragment>
vec4 grain = cityGrain(1.1);
vec4 fine = cityGrain(3.4);
float rubbed = smoothstep(0.35, 0.8, grain.r);
diffuseColor.rgb *= mix(0.42, 1.3, grain.r * 0.55 + fine.a * 0.45);
// stone: damp and soot in patches
diffuseColor.rgb *= 1.0 - (1.0 - vSurf.x) * 0.35 * smoothstep(0.45, 0.85, grain.g) * step(abs(vSurf.z), 0.0);
// metal: dull patina in the hollows, bare where hands and weather rub it
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.5, 0.56, 0.52), vSurf.x * (1.0 - rubbed) * 0.7);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vSurf.y + (0.5 - grain.r) * 0.34 * vSurf.w, 0.06, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.x * mix(0.72, 1.0, rubbed);')
      .replace('#include <normal_fragment_maps>', `float dents = (fine.a * 0.6 + fine.b * 0.22 + grain.a * 0.5) * 0.011 * vSurf.w;
vec3 sx = dFdx(-vViewPosition);
vec3 sy = dFdy(-vViewPosition);
vec3 r1 = cross(sy, normal);
vec3 r2 = cross(normal, sx);
float det = dot(sx, r1);
vec3 slope = sign(det) * (dFdx(dents) * r1 + dFdy(dents) * r2);
normal = normalize(abs(det) * normal - slope + normal * 1e-9);`)
      .replace('#include <emissivemap_fragment>', `float fire = max(vSurf.z, 0.0);
float room = max(-vSurf.z, 0.0);
// coals glow in the cracks between them; a room is brightest low down, by its lamp, behind uneven glass
float seams = mix(1.0, smoothstep(0.7, 0.25, fine.a) * 1.7 + 0.12, step(0.9, fire));
float lampAt = length((vAt.xy - vec2(sin(vSeed * 40.0) * 0.22, -0.3)) * vec2(1.0, 0.62));
float inside = mix(1.5, 0.42, smoothstep(0.0, 0.85, lampAt)) * mix(0.8, 1.15, grain.g);
totalEmissiveRadiance += (uFire * fire * seams * 0.75 + uRoom * room * inside) * vLit;`)
  }
  mat.customProgramCacheKey = () => 'eb-city-lamp'
  return mat
}

interface Shelf {
  material: THREE.MeshStandardMaterial
  geometries: Map<LampKind, THREE.BufferGeometry>
  holders: number
}

const shelves = new Map<FactionId, Shelf>()

/** A faction's shared shapes and material; each `holdFittings` needs its `dropFittings`. */
export function holdFittings(faction: FactionId, noise: THREE.Texture): { material: THREE.MeshStandardMaterial; geometry: (kind: LampKind) => THREE.BufferGeometry } {
  let shelf = shelves.get(faction)
  if (!shelf) shelves.set(faction, (shelf = { material: makeMaterial(faction, noise), geometries: new Map(), holders: 0 }))
  const own = shelf
  own.holders++
  return {
    material: own.material,
    geometry: (kind) => {
      let g = own.geometries.get(kind)
      if (!g) own.geometries.set(kind, (g = buildFitting(kind, faction)))
      return g
    },
  }
}

export function dropFittings(faction: FactionId): void {
  const shelf = shelves.get(faction)
  if (!shelf || --shelf.holders > 0) return
  shelf.material.dispose()
  for (const g of shelf.geometries.values()) g.dispose()
  shelves.delete(faction)
}

export const shelvesHeld = (): number => shelves.size
