// What an elemental blow leaves to be seen (three.js). Two things:
//   StatusSurface     the struck body itself for a moment: scorched and glowing, rimed, dusted. Only the numbers of its own
//                     physically based materials change (colour, roughness, emissive), so no shader is ever built anew.
//   ElementalHitVfx   what flies off it, four meshes whatever the number of blows: lit rock chips, lit ice splinters, soft
//                     cards (sparks, embers, water, dust, glints) and ribbons of wind. Cards and ribbons move on the graphics
//                     card from the numbers they were born with, so a frame costs nothing for them.
import * as THREE from 'three'
import { WATER_LIGHT } from '../../../game/water-visuals.ts'
import { clamp, makeRng, type FactionId, type Rng } from '../../core/index.ts'

export type VfxTier = 'low' | 'medium' | 'high'

const ease = (u: number): number => {
  const v = clamp(u, 0, 1)
  return v * v * (3 - 2 * v)
}

// ---- the body's surface ------------------------------------------------------------------------------------------------

export interface SurfaceLook {
  /** light it gives off, linear */
  r: number
  g: number
  b: number
  /** how far its colour goes toward `tint` */
  tint: number
  /** its roughness, times this */
  rough: number
}
const makeSurface = (): SurfaceLook => ({ r: 0, g: 0, b: 0, tint: 0, rough: 1 })

export const STATUS: Readonly<Record<FactionId, { life: number; tint: readonly [number, number, number] }>> = {
  flame: { life: 1.5, tint: [0.2, 0.13, 0.1] },
  tide: { life: 1.7, tint: [0.72, 0.95, 1.2] },
  stone: { life: 1.1, tint: [0.66, 0.56, 0.42] },
  gale: { life: 0.35, tint: [1, 1, 1] },
}

/** The surface `t` s after a blow of `k` (0..1 of the hardest). Nothing at 0 and from `STATUS.life` on. */
export function statusAt(faction: FactionId, t: number, k: number, out: SurfaceLook): SurfaceLook {
  const life = STATUS[faction].life
  out.r = out.g = out.b = out.tint = 0
  out.rough = 1
  if (!(t > 0) || t >= life) return out
  const rise = ease(t / 0.05)
  const m = 0.45 + 0.55 * clamp(k, 0, 1)
  if (faction === 'flame') {
    // glows hot, then only the scorch is left, and that goes too
    const heat = rise * m * Math.pow(Math.max(0, 1 - t / (life * 0.62)), 1.6) * (0.86 + 0.14 * Math.sin(t * 41) * Math.sin(t * 27))
    out.r = 0.15 * heat
    out.g = 0.03 * heat * (0.4 + 0.6 * heat)
    out.b = 0.004 * heat
    out.tint = 0.7 * m * rise * (1 - ease((t - life * 0.45) / (life * 0.55)))
  } else if (faction === 'tide') {
    // rime closes over it, glitters, and melts
    const rime = ease(t / 0.12) * m * (1 - ease((t - life * 0.4) / (life * 0.6)))
    const glitter = rime * (0.75 + 0.25 * Math.sin(t * 19 + Math.sin(t * 7) * 2))
    out.r = 0.02 * glitter
    out.g = 0.055 * glitter
    out.b = 0.08 * glitter
    out.tint = 0.7 * rime
    out.rough = 1 - 0.6 * rime
  } else if (faction === 'stone') {
    const dust = rise * m * (1 - ease((t - life * 0.35) / (life * 0.65)))
    out.tint = 0.5 * dust
    out.rough = 1 + 0.4 * dust
  } else {
    // the wind only catches the light on it
    const gleam = rise * m * (1 - ease(t / life))
    out.r = 0.025 * gleam
    out.g = 0.032 * gleam
    out.b = 0.035 * gleam
  }
  return out
}

interface Skin {
  mat: THREE.MeshStandardMaterial
  color: THREE.Color
  emissive: THREE.Color
  glow: number
  rough: number
  // what was written over them, to see whether somebody else has written since
  putColor: THREE.Color
  putEmissive: THREE.Color
  putGlow: number
  putRough: number
}

/** One body's status. `undo` gives the materials back as they were found; whatever their owner has written meanwhile stays. */
export class StatusSurface {
  private readonly look = makeSurface()
  private readonly skins: Skin[] = []
  private faction: FactionId = 'stone'
  private k = 0
  private t = Infinity
  private on = false

  constructor(private readonly root: THREE.Object3D) {}

  get active(): boolean {
    return this.t < STATUS[this.faction].life
  }

  /** What it shows, and how much of its time is left (1..0). */
  get shows(): FactionId {
    return this.faction
  }
  get left(): number {
    return clamp(1 - this.t / STATUS[this.faction].life, 0, 1)
  }

  start(faction: FactionId, k: number): void {
    this.undo()
    // (the same element again on a surface that still shows it: it stays at its height, it does not blink)
    const again = this.active && this.faction === faction
    this.k = again ? Math.max(k, this.k * 0.9) : k
    this.faction = faction
    this.t = again ? Math.min(this.t, 0.12) : 0
    // (gathered anew, for a body may have changed its clothes)
    this.skins.length = 0
    const seen = new Set<THREE.Material>()
    this.root.traverse((o) => {
      const m = (o as THREE.Mesh).material
      if (!m) return
      for (const mat of Array.isArray(m) ? m : [m]) {
        if (seen.has(mat) || !(mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) continue
        seen.add(mat)
        const c = (): THREE.Color => new THREE.Color()
        this.skins.push({ mat: mat as THREE.MeshStandardMaterial, color: c(), emissive: c(), glow: 0, rough: 0, putColor: c(), putEmissive: c(), putGlow: 0, putRough: 0 })
      }
    })
  }

  undo(): void {
    if (!this.on) return
    this.on = false
    for (const s of this.skins) {
      if (s.mat.color.equals(s.putColor)) s.mat.color.copy(s.color)
      if (s.mat.roughness === s.putRough) s.mat.roughness = s.rough
      if (s.mat.emissive.equals(s.putEmissive) && s.mat.emissiveIntensity === s.putGlow) {
        s.mat.emissive.copy(s.emissive)
        s.mat.emissiveIntensity = s.glow
      }
    }
  }

  /** After `undo`, once the body's owner is done with it. */
  apply(dt: number): void {
    this.t += dt
    if (!this.active) return
    const l = statusAt(this.faction, this.t, this.k, this.look)
    const [r, g, b] = STATUS[this.faction].tint
    for (const s of this.skins) {
      const m = s.mat
      s.color.copy(m.color)
      s.emissive.copy(m.emissive)
      s.glow = m.emissiveIntensity
      s.rough = m.roughness
      m.color.setRGB(s.color.r + (r * s.color.r - s.color.r) * l.tint, s.color.g + (g * s.color.g - s.color.g) * l.tint, s.color.b + (b * s.color.b - s.color.b) * l.tint)
      m.roughness = Math.min(1, s.rough * l.rough)
      // (whatever strength it glowed at is worked into the colour, so a material with its glow turned down shows this too)
      m.emissive.setRGB(s.emissive.r * s.glow + l.r, s.emissive.g * s.glow + l.g, s.emissive.b * s.glow + l.b)
      m.emissiveIntensity = 1
      s.putColor.copy(m.color)
      s.putRough = m.roughness
      s.putEmissive.copy(m.emissive)
      s.putGlow = 1
    }
    this.on = true
  }
}

// ---- what flies off it -------------------------------------------------------------------------------------------------

export const VFX = {
  /** share of each burst, and the most of each kind alive at once */
  share: { low: 0.4, medium: 0.7, high: 1 },
  cards: { low: 160, medium: 360, high: 640 },
  ribbons: { low: 12, medium: 24, high: 40 },
  chips: { low: 24, medium: 48, high: 80 },
  gravity: 9.8,
} as const

/** soft-edged streak, round glow, drop of water, puff, twinkling star */
const SPARK = 0, GLOW = 1, DROP = 2, PUFF = 3, GLINT = 4

const quad = (): THREE.InstancedBufferGeometry => {
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  return g
}
const strip = (n: number): THREE.InstancedBufferGeometry => {
  const at: number[] = [], index: number[] = []
  for (let i = 0; i <= n; i++) {
    at.push(i / n, -1, 0, i / n, 1, 0)
    if (i < n) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3)
  }
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(at), 3))
  g.setIndex(index)
  return g
}

/** Covers what is behind it by its alpha and adds its light on top (premultiplied), so it reads by day and by night. */
const OVER = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const

function cardMaterial(time: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    ...OVER,
    name: 'eb-hit-cards',
    uniforms: { uTime: time, uSunCol: WATER_LIGHT.uSunCol, uSkyCol: WATER_LIGHT.uSkyCol },
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute vec4 a0; // place, birth
      attribute vec4 a1; // speed, life
      attribute vec4 a2; // size, how far it stretches along its way (s), what it is, chance
      attribute vec4 a3; // colour, drag
      attribute vec2 a4; // fall, the ground under it
      varying vec2 vAt;
      varying vec4 vLook; // u of its life, kind, chance, near fade
      varying vec3 vCol;
      varying float vHigh; // above the ground
      void main() {
        float t = uTime - a0.w, u = t / a1.w;
        vAt = position.xy;
        vCol = a3.rgb;
        vLook = vec4(u, a2.z, a2.w, 1.0);
        vHigh = 0.0;
        if (u <= 0.0 || u >= 1.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
        float k = exp(-a3.w * t);
        vec3 p = a0.xyz + a1.xyz * (a3.w > 0.001 ? (1.0 - k) / a3.w : t);
        p.y = max(p.y - 0.5 * a4.x * t * t, a4.y + 0.03);
        vec3 v = a1.xyz * k - vec3(0.0, a4.x * t, 0.0);
        float size = a2.x;
        if (a2.z > 2.5 && a2.z < 3.5) size *= 0.45 + 0.9 * sqrt(u);
        else if (a2.z < 2.5) size *= 1.0 - 0.6 * u;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        vec3 way = (viewMatrix * vec4(v, 0.0)).xyz;
        float sp = length(way.xy);
        vec2 along = sp > 0.01 ? way.xy / sp : vec2(0.0, 1.0);
        float turn = a2.w * 6.283 + (a2.w - 0.5) * 2.0 * t;
        if (a2.y <= 0.0) along = vec2(sin(turn), cos(turn));
        vec2 off = along * position.y * (size + sp * a2.y) + vec2(along.y, -along.x) * position.x * size;
        vHigh = p.y + dot(off, viewMatrix[1].xy) - a4.y;
        mv.xy += off;
        vLook.w = smoothstep(0.35, 1.1, -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunCol, uSkyCol;
      varying vec2 vAt;
      varying vec4 vLook;
      varying vec3 vCol;
      varying float vHigh;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        float u = vLook.x, kind = vLook.y;
        // (multisampling reads past the edge of a sliver)
        vec2 q = clamp(vAt, -1.0, 1.0);
        float d = length(q);
        float a, over;
        vec3 c = vCol;
        vec3 lit = uSkyCol * 0.55 + uSunCol * 0.5;
        if (kind < 0.5) {
          a = pow(max(0.0, 1.0 - abs(q.x)), 1.5) * smoothstep(1.0, 0.3, abs(q.y)) * (1.0 - u * u);
          c *= 1.0 + 1.2 * pow(max(0.0, 1.0 - abs(q.x)), 4.0) * (1.0 - u);
          over = 0.25;
        } else if (kind < 1.5) {
          a = pow(max(0.0, 1.0 - d), 2.0) * (1.0 - u) * (1.0 - u);
          over = 0.0;
        } else if (kind < 2.5) {
          a = smoothstep(1.0, 0.7, d) * (1.0 - u * u) * 0.75;
          c = c * lit + uSunCol * 0.8 * smoothstep(0.45, 0.1, length(q - vec2(-0.3, 0.35)));
          over = 1.0;
        } else if (kind < 3.5) {
          float n = noise(q * 2.1 + vLook.z * 40.0) * 0.6 + noise(q * 4.7 - vLook.z * 23.0) * 0.4;
          a = smoothstep(1.0, 0.15, d + (n - 0.5) * 0.7) * smoothstep(1.0, 0.8, d) * smoothstep(0.0, 0.08, u) * pow(1.0 - u, 1.4) * 0.42;
          c *= lit * (0.75 + 0.35 * q.y * 0.5 + 0.3 * (n - 0.5));
          over = 1.0;
        } else {
          float star = max(0.0, 1.0 - abs(q.x) * 9.0) * (1.0 - abs(q.y)) + max(0.0, 1.0 - abs(q.y) * 9.0) * (1.0 - abs(q.x));
          float blink = 0.5 + 0.5 * sin(u * 16.0 + vLook.z * 30.0);
          a = clamp(star + pow(max(0.0, 1.0 - d), 5.0), 0.0, 1.0) * sin(u * 3.1416) * blink;
          over = 0.0;
        }
        // soft where it meets the ground
        if (kind > 0.5 && kind < 1.5 || kind > 2.5 && kind < 3.5) a *= smoothstep(-0.02, 0.24, vHigh);
        a = clamp(a, 0.0, 1.0) * vLook.w;
        if (a < 0.004) discard;
        gl_FragColor = vec4(c * a, a * over);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}

function windMaterial(time: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    ...OVER,
    name: 'eb-hit-wind',
    uniforms: { uTime: time, uSunCol: WATER_LIGHT.uSunCol, uSkyCol: WATER_LIGHT.uSkyCol },
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute vec4 a0; // middle, birth
      attribute vec4 a1; // the way the blow goes (x, z), how far it is carried (m/s), life
      attribute vec4 a2; // radius, where it begins, how far round it reaches, turns (rad/s)
      attribute vec2 a3; // length along the way, width
      varying vec3 vLook; // along, across, u of its life
      vec3 at(float s, float t, float u) {
        vec3 along = vec3(a1.x, 0.0, a1.y), side = vec3(a1.y, 0.0, -a1.x);
        float a = a2.y + a2.w * t + s * a2.z;
        float r = a2.x * (0.55 + 0.6 * s) * (0.7 + 0.8 * sqrt(u));
        return a0.xyz + along * (a1.z * t * (1.0 - 0.45 * u) - a3.x * s) + (side * cos(a) + vec3(0.0, 1.0, 0.0) * sin(a)) * r;
      }
      void main() {
        float t = uTime - a0.w, u = t / a1.w;
        vLook = vec3(position.x, position.y, u);
        if (u <= 0.0 || u >= 1.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
        vec4 p = viewMatrix * vec4(at(position.x, t, u), 1.0);
        vec4 q = viewMatrix * vec4(at(position.x + 0.02, t, u), 1.0);
        vec3 out1 = cross(normalize(q.xyz - p.xyz), normalize(-p.xyz));
        float m = length(out1);
        if (m > 0.001) p.xyz += out1 / m * position.y * a3.y * sin(3.1416 * clamp(position.x, 0.02, 0.98));
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunCol, uSkyCol;
      varying vec3 vLook;
      void main() {
        float s = clamp(vLook.x, 0.0, 1.0), v = clamp(vLook.y, -1.0, 1.0), u = vLook.z;
        // torn into strands, brightest along one edge, let go from the tail
        float strand = 0.6 + 0.4 * sin(v * 7.0 + s * 5.0);
        float a = (1.0 - v * v) * strand * sin(3.1416 * s) * smoothstep(0.0, 0.12, u) * (1.0 - u) * smoothstep(1.05, 0.7, s + u * 0.55) * 0.75;
        a = clamp(a, 0.0, 1.0);
        if (a < 0.004) discard;
        vec3 c = vec3(0.86, 0.95, 0.98) * (uSkyCol * 0.6 + uSunCol * 0.55) + 0.25 * pow(max(0.0, 1.0 - abs(v - 0.4)), 6.0);
        gl_FragColor = vec4(c * a, a * 0.7);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}

/** Instances written once at birth, in a ring: the oldest gives way. */
class Ring {
  readonly mesh: THREE.Mesh
  private readonly parts: THREE.InstancedBufferAttribute[]
  private next = 0
  private room: number
  /** nothing of it shows after this */
  until = 0

  constructor(private readonly geo: THREE.InstancedBufferGeometry, mat: THREE.Material, private readonly max: number, sizes: readonly number[]) {
    this.room = max
    this.parts = sizes.map((n, i) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n)
      a.setUsage(THREE.DynamicDrawUsage)
      geo.setAttribute(`a${i}`, a)
      return a
    })
    geo.instanceCount = 0
    this.mesh = new THREE.Mesh(geo, mat)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 6
  }

  limit(room: number): void {
    this.room = Math.min(this.max, room)
    this.next = 0
    this.clear()
  }

  /** The index to write, then `set` each part. */
  put(ends: number, ...values: readonly (readonly number[])[]): void {
    const i = this.next
    this.next = (i + 1) % this.room
    this.until = Math.max(this.until, ends)
    this.geo.instanceCount = this.room
    this.parts.forEach((a, n) => {
      ;(a.array as Float32Array).set(values[n], i * a.itemSize)
      a.addUpdateRange(i * a.itemSize, a.itemSize)
      a.needsUpdate = true
    })
  }

  /** (the renderer empties the ranges as it uploads; a page that is not drawn must not pile them up) */
  tidy(time: number): void {
    if (time > this.until) this.geo.instanceCount = 0
    for (const a of this.parts) {
      if (a.updateRanges.length <= this.room) continue
      a.clearUpdateRanges()
      a.addUpdateRange(0, a.array.length)
    }
  }

  clear(): void {
    // (birth far off: what is left in the buffer is over)
    for (let i = 0; i < this.max; i++) (this.parts[0].array as Float32Array)[i * 4 + 3] = -1e6
    // (as a range: births written before the next upload must not narrow it)
    this.parts[0].clearUpdateRanges()
    this.parts[0].addUpdateRange(0, this.parts[0].array.length)
    this.parts[0].needsUpdate = true
    this.until = 0
    this.geo.instanceCount = 0
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.geo.dispose()
    ;(this.mesh.material as THREE.Material).dispose()
  }
}

/** A lump with flat faces: no two corners the same distance out. */
function chipShape(long: number, seed: number): THREE.BufferGeometry {
  const g = long > 1 ? new THREE.OctahedronGeometry(1, 0) : new THREE.IcosahedronGeometry(1, 0)
  const p = g.getAttribute('position')
  const out = new Map<string, number>()
  const rnd = makeRng(seed)
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(2)).join()
    const k = out.get(key) ?? 0.7 + rnd() * 0.5
    out.set(key, k)
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * long, p.getZ(i) * k)
  }
  g.computeVertexNormals()
  return g
}

const spot = new THREE.Vector3()
const turned = new THREE.Quaternion()
const angles = new THREE.Euler()
const sized = new THREE.Vector3()
const matrix = new THREE.Matrix4()
const tinted = new THREE.Color()

/** Lit pieces that fly, bounce, lie and shrink away. */
class Chips {
  readonly mesh: THREE.InstancedMesh
  live = 0
  private room: number
  // place, speed, turn, spin (3 each), size, age, life, ground
  private readonly at: Float32Array
  private static readonly N = 16

  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, max: number) {
    this.mesh = new THREE.InstancedMesh(geo, mat, max)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.setColorAt(0, tinted.set(1, 1, 1))
    this.mesh.frustumCulled = false
    this.mesh.count = 0
    this.at = new Float32Array(max * Chips.N)
    this.room = max
  }

  limit(room: number): void {
    this.room = room
    this.live = Math.min(this.live, room)
  }

  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, floor: number, shade: number, rnd: Rng): void {
    // (full: one that is flying already gives way)
    const i = this.live < this.room ? this.live++ : Math.floor(rnd() * this.room)
    this.at.set([x, y, z, vx, vy, vz, rnd() * 6, rnd() * 6, rnd() * 6, (rnd() - 0.5) * 22, (rnd() - 0.5) * 22, (rnd() - 0.5) * 22, size, 0, life, floor], i * Chips.N)
    this.mesh.setColorAt(i, tinted.setRGB(shade, shade, shade))
    this.mesh.instanceColor!.needsUpdate = true
  }

  step(dt: number): void {
    if (!this.live && !this.mesh.count) return
    const N = Chips.N, a = this.at
    for (let i = 0; i < this.live; i++) {
      let o = i * N
      a[o + 13] += dt
      if (a[o + 13] >= a[o + 14]) {
        // the last one takes its place
        const last = --this.live
        if (i < last) {
          a.copyWithin(o, last * N, (last + 1) * N)
          this.mesh.getColorAt(last, tinted)
          this.mesh.setColorAt(i, tinted)
          this.mesh.instanceColor!.needsUpdate = true
        }
        i--
        continue
      }
      a[o + 4] -= VFX.gravity * dt
      for (let c = 0; c < 3; c++) {
        a[o + c] += a[o + 3 + c] * dt
        a[o + 6 + c] += a[o + 9 + c] * dt
      }
      const low = a[o + 15] + a[o + 12] * 0.5
      if (a[o + 1] < low) {
        a[o + 1] = low
        const hop = a[o + 4] < -1 ? -0.32 * a[o + 4] : 0
        a[o + 4] = hop
        const keep = hop ? 0.55 : Math.exp(-14 * dt)
        a[o + 3] *= keep
        a[o + 5] *= keep
        for (let c = 9; c < 12; c++) a[o + c] *= hop ? 0.5 : keep
      }
      o = i * N
      const gone = 1 - ease((a[o + 13] / a[o + 14] - 0.72) / 0.28)
      spot.set(a[o], a[o + 1], a[o + 2])
      turned.setFromEuler(angles.set(a[o + 6], a[o + 7], a[o + 8]))
      this.mesh.setMatrixAt(i, matrix.compose(spot, turned, sized.setScalar(a[o + 12] * gone)))
    }
    this.mesh.count = this.live
    this.mesh.instanceMatrix.needsUpdate = true
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    ;(this.mesh.material as THREE.Material).dispose()
    this.mesh.dispose()
  }
}

export interface Burst {
  faction: FactionId
  x: number
  y: number
  z: number
  /** the way the blow goes (length 1) */
  dirX: number
  dirZ: number
  /** 0..1 of the hardest */
  k: number
  /** the ground there */
  floor: number
}

export class ElementalHitVfx {
  /** in the scene from the start, so the usual warm-up compiles it; no draw call while nothing flies */
  readonly group = new THREE.Group()
  private readonly time = { value: 0 }
  private readonly cards: Ring
  private readonly wind: Ring
  private readonly rock: Chips
  private readonly ice: Chips
  private readonly rnd = makeRng(52)
  private share: number = VFX.share.high
  /** the ground under what is being thrown now */
  private floor = 0

  constructor(scene: THREE.Object3D, tier: VfxTier = 'high') {
    this.group.name = 'elemental-hit-vfx'
    this.cards = new Ring(quad(), cardMaterial(this.time), VFX.cards.high, [4, 4, 4, 4, 2])
    this.wind = new Ring(strip(22), windMaterial(this.time), VFX.ribbons.high, [4, 4, 4, 2])
    this.rock = new Chips(chipShape(1, 5), new THREE.MeshStandardMaterial({ color: 0x857b6c, roughness: 0.94, metalness: 0 }), VFX.chips.high)
    this.ice = new Chips(chipShape(2.4, 9), new THREE.MeshStandardMaterial({ color: 0xbfe6f5, roughness: 0.14, metalness: 0, transparent: true, opacity: 0.82, emissive: 0x16303c }), VFX.chips.high)
    this.group.add(this.rock.mesh, this.ice.mesh, this.cards.mesh, this.wind.mesh)
    scene.add(this.group)
    this.setTier(tier)
  }

  setTier(tier: VfxTier): void {
    this.share = VFX.share[tier]
    this.cards.limit(VFX.cards[tier])
    this.wind.limit(VFX.ribbons[tier])
    this.rock.limit(VFX.chips[tier])
    this.ice.limit(VFX.chips[tier])
  }

  update(dt: number): void {
    this.time.value += dt
    // (kept small, for a phone's shaders count in halves; nothing is flying then)
    if (this.time.value > 600 && this.time.value > Math.max(this.cards.until, this.wind.until)) {
      this.time.value = 0
      this.cards.clear()
      this.wind.clear()
    }
    this.cards.tidy(this.time.value)
    this.wind.tidy(this.time.value)
    this.rock.step(dt)
    this.ice.step(dt)
  }

  clear(): void {
    this.cards.clear()
    this.wind.clear()
    this.rock.live = this.ice.live = 0
  }

  dispose(): void {
    this.cards.dispose()
    this.wind.dispose()
    this.rock.dispose()
    this.ice.dispose()
    this.group.removeFromParent()
  }

  info(): { chips: number; ice: number; cards: boolean; ribbons: boolean } {
    return { chips: this.rock.live, ice: this.ice.live, cards: this.cards.until > this.time.value, ribbons: this.wind.until > this.time.value }
  }

  /** What the blow itself throws off. */
  burst(b: Burst): void {
    const { x, y, z, dirX: dx, dirZ: dz, floor, k } = b
    this.floor = floor
    const R = this.rnd
    const j = (m: number): number => (R() - 0.5) * 2 * m
    const n = (least: number, most: number): number => Math.max(1, Math.round((least + (most - least) * k) * this.share))
    const hard = 0.75 + 0.6 * k
    if (b.faction === 'flame') {
      this.card(GLOW, x, y, z, dx * 0.6, 0.2, dz * 0.6, { life: 0.16, size: 0.42 + 0.4 * k, rgb: [2, 0.8, 0.22] })
      for (let i = n(12, 34); i--; ) {
        // back at whoever struck, in a fan, some along with the blow
        const back = R() < 0.7 ? -1 : 0.8
        const s = (2 + R() * 4.5) * hard
        this.card(SPARK, x, y, z, (dx * back + j(0.8)) * s, (0.1 + R() * 0.9) * s, (dz * back + j(0.8)) * s, { life: 0.22 + R() * 0.38, size: 0.011 + R() * 0.012, stretch: 0.03, rgb: [2.4, 1 + R() * 0.7, 0.28], drag: 2.2, fall: 9, floor })
      }
      for (let i = n(4, 12); i--; )
        this.card(GLOW, x + j(0.22), y + j(0.4), z + j(0.22), dx * 0.5 + j(0.4), 0.5 + R() * 0.8, dz * 0.5 + j(0.4), { life: 0.6 + R() * 0.7, size: 0.022 + R() * 0.022, rgb: [2, 0.55, 0.1], drag: 1, wait: R() * 0.25 })
      for (let i = n(1, 4); i--; ) this.card(PUFF, x + j(0.1), y + 0.1, z + j(0.1), dx * 0.9 + j(0.3), 0.7 + R() * 0.4, dz * 0.9 + j(0.3), { life: 0.7 + R() * 0.4, size: 0.28 + 0.16 * k, rgb: [0.16, 0.145, 0.135], drag: 1.6, wait: 0.05 })
    } else if (b.faction === 'tide') {
      for (let i = n(12, 34); i--; ) {
        const s = (1.4 + R() * 3) * hard
        this.card(DROP, x, y, z, (dx * (R() < 0.45 ? -0.7 : 0.9) + j(0.75)) * s, (0.15 + R()) * s, (dz * (R() < 0.45 ? -0.7 : 0.9) + j(0.75)) * s, { life: 0.35 + R() * 0.4, size: 0.014 + R() * 0.022, stretch: 0.012, rgb: [0.62, 0.86, 0.98], drag: 0.6, fall: 9.8, floor })
      }
      for (let i = n(2, 7); i--; ) this.card(PUFF, x, y, z, dx * 1.3 + j(0.9), 0.3 + j(0.6), dz * 1.3 + j(0.9), { life: 0.4 + R() * 0.3, size: 0.26 + 0.2 * k, rgb: [0.86, 0.95, 1], drag: 2.5 })
      for (let i = n(2, 9); i--; ) {
        const s = (1.2 + R() * 2.2) * hard
        this.ice.add(x + j(0.12), y + j(0.2), z + j(0.12), (dx * 0.5 + j(0.9)) * s, (0.4 + R()) * s, (dz * 0.5 + j(0.9)) * s, 0.018 + R() * 0.03, 0.7 + R() * 0.6, floor, 0.85 + R() * 0.3, R)
      }
    } else if (b.faction === 'stone') {
      for (let i = n(6, 20); i--; ) {
        const s = (1.3 + R() * 2.8) * hard
        const back = R() < 0.6 ? -0.8 : 0.7
        this.rock.add(x + j(0.12), y + j(0.15), z + j(0.12), (dx * back + j(0.8)) * s, (0.35 + R() * 0.9) * s, (dz * back + j(0.8)) * s, 0.02 + R() * R() * (0.05 + 0.05 * k), 0.9 + R() * 0.9, floor, 0.7 + R() * 0.55, R)
      }
      for (let i = n(3, 8); i--; ) this.card(PUFF, x, y, z, -dx * 0.8 + j(1.1), 0.2 + j(0.5), -dz * 0.8 + j(1.1), { life: 0.5 + R() * 0.45, size: 0.3 + 0.24 * k, rgb: [0.62, 0.53, 0.41], drag: 3 })
      if (k > 0.25) this.dust(x, z, floor, n(4, 9), 2.2 * hard, [0.58, 0.5, 0.39])
    } else {
      for (let i = n(3, 7); i--; )
        this.ribbon(x, y, z, dx, dz, { carry: 3.2 + R() * 2.4, life: 0.38 + R() * 0.2, radius: 0.3 + R() * 0.25 + 0.2 * k, from: R() * 6.28, arc: 3.6 + R() * 1.6, spin: 9 + R() * 5, length: 0.35 + R() * 0.4, width: 0.03 + R() * 0.035 })
      // the push: long and nearly straight, past the body and away with it
      for (let i = n(2, 6); i--; )
        this.ribbon(x + j(0.15), y + j(0.45), z + j(0.15), dx, dz, { carry: (4.5 + R() * 3) * hard, life: 0.42 + R() * 0.25, radius: 0.16 + R() * 0.3, from: R() * 6.28, arc: 0.8, spin: 1.2, length: 1.1 + R() * 0.9, width: 0.02 + R() * 0.02, wait: R() * 0.08 })
      for (let i = n(1, 4); i--; ) this.card(PUFF, x, y, z, dx * 2.5 + j(0.8), 0.3 + j(0.4), dz * 2.5 + j(0.8), { life: 0.35 + R() * 0.25, size: 0.26 + 0.16 * k, rgb: [0.92, 0.96, 0.98], drag: 2 })
    }
  }

  /** What a body off its feet knocks up as it comes down; the element shows in it. */
  land(b: Burst): void {
    const at = { ...b, y: b.floor + 0.12 }
    const n = Math.max(3, Math.round((5 + 7 * b.k) * this.share))
    this.floor = b.floor
    this.dust(b.x, b.z, b.floor, n, 2.4, b.faction === 'tide' ? [0.8, 0.88, 0.93] : [0.6, 0.53, 0.43])
    if (b.faction !== 'gale') this.burst({ ...at, k: b.k * 0.35 })
  }

  /** The surface still at work: an ember off a scorched body, a glint on a rimed one. Call it every frame while the
   *  status shows; `left`: how much of its time is still to go (1..0). */
  linger(faction: FactionId, x: number, y: number, z: number, height: number, k: number, left: number, dt: number): void {
    if (faction !== 'flame' && faction !== 'tide') return
    const R = this.rnd
    if (R() > dt * (8 + 18 * k) * this.share * left) return
    const a = R() * 6.28, r = 0.2 + R() * 0.12
    const px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r, py = y + height * (0.3 + R() * 0.6)
    this.floor = y
    if (faction === 'tide') this.card(GLINT, px, py, pz, 0, -0.04, 0, { life: 0.3 + R() * 0.3, size: 0.05 + R() * 0.05, rgb: [0.9, 1.5, 1.8] })
    else this.card(GLOW, px, py, pz, (R() - 0.5) * 0.3, 0.45 + R() * 0.6, (R() - 0.5) * 0.3, { life: 0.5 + R() * 0.5, size: 0.018 + R() * 0.016, rgb: [1.9, 0.5, 0.09], drag: 0.6 })
  }

  private dust(x: number, z: number, floor: number, n: number, out: number, rgb: readonly [number, number, number]): void {
    for (let i = 0; i < n; i++) {
      const a = ((i + this.rnd() * 0.7) / n) * Math.PI * 2, s = out * (0.6 + this.rnd() * 0.5)
      this.card(PUFF, x, floor + 0.16, z, Math.sin(a) * s, 0.25, Math.cos(a) * s, { life: 0.55 + this.rnd() * 0.4, size: 0.34, rgb, drag: 3.2, floor })
    }
  }

  private card(kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, o: { life: number; size: number; rgb: readonly [number, number, number]; stretch?: number; drag?: number; fall?: number; floor?: number; wait?: number }): void {
    const born = this.time.value + (o.wait ?? 0)
    this.cards.put(born + o.life, [x, y, z, born], [vx, vy, vz, o.life], [o.size, o.stretch ?? 0, kind, this.rnd()], [...o.rgb, o.drag ?? 0], [o.fall ?? 0, o.floor ?? this.floor])
  }

  private ribbon(x: number, y: number, z: number, dx: number, dz: number, o: { carry: number; life: number; radius: number; from: number; arc: number; spin: number; length: number; width: number; wait?: number }): void {
    const born = this.time.value + (o.wait ?? 0)
    this.wind.put(born + o.life, [x, y, z, born], [dx, dz, o.carry, o.life], [o.radius, o.from, o.arc, o.spin], [o.length, o.width])
  }
}
