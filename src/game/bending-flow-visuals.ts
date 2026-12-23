// Trial 2's fire and air: draws every flame and every wind in the bending rules' list (`bending-world.ts`,
// `bending-fireair-world.ts`) and what a blow of theirs leaves in the air for a moment.
//
// Four shapes, each one instanced mesh (a ball, a crescent, a curtain, a tube), all with one shader: 4 draw calls and one
// program for the lot, made in the constructor and in the scene from the start. Each tick they are laid out again from
// the list; only short flares (the arc of a kick, a bolt's last flash) and the shared particles live on by themselves.

import * as THREE from 'three'
import type { BendBodies, BendKit, BendLook } from './bending-look.ts'
import { BEND_KITS, stanceOf } from './bending-moves.ts'
import { SHAPE_N, STREAM_N } from './bending-fireair-world.ts'
import { endShare, riseShare, type BendFx, type BendThing } from './bending-world.ts'
import { blast } from './impact-visuals.ts'
import { surfaceAt } from './terrain.ts'

const TAU = Math.PI * 2
const rand = (r: number): number => (Math.random() * 2 - 1) * r
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)

const VERT = /* glsl */ `
  attribute vec4 aLook; // element (0 fire, 1 air, 2 lightning), strength, seed, shape
  attribute vec4 aForm; // a tube's radius at either end, its twist, how far a thing is spent (0..1)
  varying vec2 vUv;
  varying vec4 vLook;
  varying vec4 vForm;
  varying float vFace;
  uniform float uTime;
  void main() {
    vUv = uv;
    vLook = aLook;
    vForm = aForm;
    vec3 p = position;
    if (aLook.w > 2.5) p.xy *= mix(aForm.x, aForm.y, uv.y) * (1.0 + 0.1 * sin(uv.y * 9.0 - uTime * 14.0 + aLook.z));
    else if (aLook.w > 1.5) {
      p.z += sin(p.x * 5.0 + uTime * 6.0 + aLook.z) * 0.35 * uv.y;
      p.x += sin(uv.y * 5.0 - uTime * 7.0 + aLook.z) * 0.04 * uv.y;
    } else if (aLook.w < 0.5) p *= 1.0 + 0.1 * sin(p.y * 7.0 - uTime * 17.0 + aLook.z) + 0.07 * sin(p.x * 9.0 + uTime * 13.0);
    vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
    vec3 n = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * normal);
    vFace = abs(dot(n, normalize(-mv.xyz)));
    gl_Position = projectionMatrix * mv;
  }`

const FRAG = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying vec4 vLook;
  varying vec4 vForm;
  varying float vFace;
  float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float n(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) { return n(p) * 0.55 + n(p * 2.1 + 3.7) * 0.3 + n(p * 4.3 + 7.1) * 0.15; }
  // white-yellow in the heart, orange, dark red where it goes out
  vec3 fire(float k) {
    vec3 c = mix(vec3(0.55, 0.05, 0.0), vec3(1.0, 0.33, 0.03), smoothstep(0.0, 0.4, k));
    c = mix(c, vec3(1.0, 0.72, 0.16), smoothstep(0.35, 0.7, k));
    return mix(c, vec3(1.0, 0.97, 0.72), smoothstep(0.7, 1.0, k));
  }
  void main() {
    float el = vLook.x, shape = vLook.w, seed = vLook.z, t = uTime;
    float a, k;
    float spent = vForm.w;
    if (el > 1.5) {
      // lightning: a hard white core in a blue-white sheath
      k = pow(vFace, 1.5);
      a = (0.35 + 0.65 * k) * vLook.y;
      gl_FragColor = vec4(mix(vec3(0.35, 0.55, 1.0), vec3(1.0), k) * a * 1.6, a * 0.7);
      return;
    }
    if (shape < 0.5) {
      float f = fbm(vec2(vUv.x * 7.0 + seed, vUv.y * 5.0 - t * 4.0));
      if (el < 0.5) { k = clamp(vFace * vFace * 0.62 + (f - 0.5) * 1.5 + 0.1 - spent * 0.5, 0.0, 1.0); a = smoothstep(0.12, 0.5, vFace + f * 0.5 - spent); }
      else {
        // a ball of wind: bright bands racing round it, nearly nothing in the middle
        float band = smoothstep(0.5, 0.8, fbm(vec2(vUv.x * 5.0 - t * 5.0 + seed, vUv.y * 9.0 + vUv.x * 3.0)));
        k = band;
        a = (band * 0.6 + pow(1.0 - vFace, 2.0) * 0.55) * (1.0 - spent);
      }
    } else if (shape < 1.5) {
      // a crescent: uv.x along it, uv.y from its inner to its outer (cutting) edge
      float tip = smoothstep(0.0, 0.3, vUv.x) * smoothstep(1.0, 0.7, vUv.x);
      float f = fbm(vec2(vUv.x * 7.0 + seed, vUv.y * 2.5 + t * (el < 0.5 ? 6.0 : 9.0)));
      float edge = smoothstep(0.0, 0.85, vUv.y) * (1.0 - smoothstep(0.94, 1.0, vUv.y));
      if (el < 0.5) { k = edge * 0.6 + (f - 0.5) * 1.1 + 0.12 - spent * 0.4; a = smoothstep(0.18, 0.62, edge * tip + f * 0.45 * tip - spent * 0.6); }
      else { k = edge; a = tip * (pow(edge, 3.0) * 0.95 + edge * smoothstep(0.45, 0.75, f) * 0.5) * (1.0 - spent); }
    } else if (shape < 2.5) {
      // the curtain: tongues that rise and break off
      float f = fbm(vec2(vUv.x * 5.0 + seed, vUv.y * 2.2 - t * 2.4));
      float f2 = fbm(vec2(vUv.x * 11.0 - seed, vUv.y * 4.0 - t * 4.2));
      float up = vUv.y * (1.05 + spent * 1.2);
      float body = f * 0.75 + f2 * 0.4 + 0.42 - up;
      float side = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
      a = smoothstep(0.02, 0.3, body * side);
      k = clamp(body * 0.55 + (f2 - 0.5) * 1.1 + 0.12, 0.0, 1.0);
    } else {
      // a tube: streaks along it, wound round by its twist
      float ang = vUv.x * 6.2832 + vUv.y * vForm.z - t * (vForm.z == 0.0 ? 0.0 : 9.0 * sign(vForm.z));
      vec2 c = vec2(cos(ang), sin(ang));
      float run = vUv.y * 3.0 - t * 5.0;
      float f = fbm(c * 1.6 + vec2(seed, run));
      float ends = smoothstep(0.0, 0.06, vUv.y) * (1.0 - smoothstep(0.72, 1.0, vUv.y));
      if (el < 0.5) { k = clamp(f * 1.1 + (1.0 - vUv.y) * 0.35 - spent * 0.4, 0.0, 1.0); a = smoothstep(0.3, 0.62, f + 0.12) * ends * (1.0 - spent); }
      else {
        float line = smoothstep(0.5, 0.74, fbm(c * 2.2 + vec2(run * 0.35, seed)));
        k = line;
        a = (line * 0.75 + (1.0 - vFace) * 0.16) * ends * (1.0 - spent);
      }
    }
    a = clamp(a * vLook.y, 0.0, 1.0);
    if (a < 0.01) discard;
    // laid over what is behind it (so it shows on a sunlit meadow), and glowing on top of that
    if (el < 0.5) gl_FragColor = vec4(fire(k) * a * (0.8 + 0.3 * k), a * 0.88);
    else gl_FragColor = vec4(mix(vec3(0.72, 0.86, 0.9), vec3(1.0), k) * a, a * 0.85);
  }`

const COUNT = [40, 22, 8, 120] as const
const [BALL, CRESCENT, CURTAIN, TUBE] = [0, 1, 2, 3]

/** A flat crescent in the ground plane: its cutting edge ahead (+Z), its tips out to the sides and back. */
function crescentGeo(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 1, 24, 3)
  const p = g.getAttribute('position')
  const uv = g.getAttribute('uv')
  for (let i = 0; i < p.count; i++) {
    const a = (uv.getX(i) - 0.5) * 2.5
    const r = 1 - (1 - uv.getY(i)) * 0.42 * Math.cos(a * 0.62)
    p.setXYZ(i, Math.sin(a) * r, 0, Math.cos(a) * r)
  }
  g.computeVertexNormals()
  return g
}

/** An open tube along +Z, one long and one wide. */
function tubeGeo(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(1, 1, 1, 18, 12, true)
  g.translate(0, 0.5, 0)
  g.rotateX(Math.PI / 2)
  return g
}

class Shape {
  readonly mesh: THREE.InstancedMesh
  private readonly look: THREE.InstancedBufferAttribute
  private readonly form: THREE.InstancedBufferAttribute
  private n = 0
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, private readonly max: number, private readonly kind: number) {
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage)
    this.form = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute('aLook', this.look)
    geo.setAttribute('aForm', this.form)
    this.mesh = new THREE.InstancedMesh(geo, mat, max)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.frustumCulled = false
    this.mesh.count = 0
    this.mesh.renderOrder = 3
  }
  begin(): void {
    this.n = 0
  }
  add(m: THREE.Matrix4, el: number, alpha: number, seed: number, r0 = 1, r1 = 1, twist = 0, spent = 0): void {
    if (this.n >= this.max || alpha <= 0.01) return
    this.mesh.setMatrixAt(this.n, m)
    this.look.setXYZW(this.n, el, alpha, seed, this.kind)
    this.form.setXYZW(this.n, r0, r1, twist, spent)
    this.n++
  }
  end(): void {
    if (this.n > 0 || this.mesh.count > 0) {
      this.mesh.instanceMatrix.needsUpdate = true
      this.look.needsUpdate = this.form.needsUpdate = true
    }
    this.mesh.count = this.n
  }
}

/** Something that shows for a moment and goes by itself. */
interface Flare {
  shape: number
  el: number
  x: number; y: number; z: number
  yaw: number
  roll: number
  /** its size at the start and at the end (m) */
  from: number
  to: number
  t: number
  life: number
  seed: number
  /** which way round it sweeps (0: it only opens) */
  sweep: number
}

/** One flash of lightning between two places, gone again in a moment. */
interface Zap {
  ax: number
  ay: number
  az: number
  bx: number
  by: number
  bz: number
  thick: number
  t: number
  life: number
}
/** The moves made of lightning, not flame. */
const SPARKS = new Set<string>(BEND_KITS.fire.order.filter((id) => stanceOf(id) === 'spark'))

/** The seams of a bolt of lightning, and how far they stray (m). */
const BOLT = { parts: 9, stray: 0.42 }

export class BendFlowVisuals implements BendLook {
  private readonly mat: THREE.ShaderMaterial
  private readonly shapes: Shape[]
  private readonly flares: Flare[] = []
  private readonly zaps: Zap[] = []
  private readonly owed = new Map<number, number>()
  private share = 0.75
  private drawn = 0
  /** the looks' own clock (s) */
  private time = 0
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ')
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()
  private readonly a = new THREE.Vector3()
  private readonly b = new THREE.Vector3()
  private readonly c = new THREE.Vector3()

  constructor(private readonly kit: BendKit) {
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    })
    const curtain = new THREE.PlaneGeometry(2, 1, 20, 8)
    curtain.translate(0, 0.5, 0)
    const geos = [new THREE.SphereGeometry(1, 20, 14), crescentGeo(), curtain, tubeGeo()]
    this.shapes = geos.map((g, i) => new Shape(g, this.mat, COUNT[i], i))
    for (const s of this.shapes) kit.scene.add(s.mesh)
  }

  setTier(tier: 'low' | 'medium' | 'high'): void {
    this.share = tier === 'low' ? 0.4 : tier === 'medium' ? 0.75 : 1
  }

  clear(): void {
    this.flares.length = this.zaps.length = 0
    this.owed.clear()
    for (const s of this.shapes) {
      s.begin()
      s.end()
    }
  }

  async warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
    this.m.makeScale(1e-4, 1e-4, 1e-4)
    for (const s of this.shapes) {
      s.begin()
      s.add(this.m, 0, 1, 0)
      s.end()
    }
    await renderer.compileAsync(scene, camera)
    this.clear()
  }

  info(): Record<string, number> {
    return { flowShapes: this.drawn, flowFlares: this.flares.length }
  }

  private many(n: number): number {
    const k = n * this.share
    return Math.floor(k) + (Math.random() < k % 1 ? 1 : 0)
  }

  // ---- what happened -----------------------------------------------------------------------------------------------

  event(e: BendFx, bodies: BendBodies): void {
    if (e.el !== 'fire' && e.el !== 'air') return
    const hot = e.el === 'fire'
    const el = hot ? 0 : 1
    const g = surfaceAt(e.x, e.z)
    const y = g + e.y
    const sin = Math.sin(e.yaw)
    const cos = Math.cos(e.yaw)
    const { fx, smoke, fire, air } = this.kit
    // (a Ground Pound says by its number which stance it came down in)
    if (hot && (SPARKS.has(e.move) || (e.move === 'ground-pound' && e.n === 1)) && this.spark(e, g, y, sin, cos)) return
    switch (e.type) {
      case 'gather':
        for (const hand of ['handL', 'handR'] as const) {
          if (!bodies.part(e.by, hand, this.a)) continue
          for (let i = this.many(hot ? 7 : 5); i > 0; i--) {
            const x = this.a.x + rand(0.5), h = this.a.y + rand(0.45), z = this.a.z + rand(0.5)
            const v = 2.6
            if (hot) fx.flame(x, h, z, (this.a.x - x) * v, (this.a.y - h) * v + 0.4, (this.a.z - z) * v, 0.4, 5)
            else smoke.mist(x, h, z, (this.a.x - x) * v, (this.a.y - h) * v, (this.a.z - z) * v, 0.45, 9)
          }
        }
        return
      case 'stomp':
      case 'plant':
        this.ground(e.x, g, e.z, hot, 0.5 * e.size)
        return
      case 'swing': {
        if (e.kind === 'arc' && e.n === 9) {
          // drawn in: lines of wind that run toward the caster
          for (let i = this.many(18); i > 0; i--) {
            const d = 2 + Math.random() * 9
            const off = rand(0.3) * d
            air.leaf(e.x + sin * (d - e.size * 0.5) + cos * off, g + 0.4 + Math.random() * 1.6, e.z + cos * (d - e.size * 0.5) - sin * off, -sin * 9, 0.6, -cos * 9)
          }
          for (const k of [0.15, 0.4, 0.7]) air.ripple(e.x + sin * e.size * (k - 0.5), y, e.z + cos * e.size * (k - 0.5), 'gust', 0.8)
          return
        }
        const arc = e.kind === 'arc'
        // (an arc happens in the middle of its reach: the crescent swings round the caster)
        const bx = arc ? e.x - sin * e.size * 0.5 : e.x - sin * 0.8
        const bz = arc ? e.z - cos * e.size * 0.5 : e.z - cos * 0.8
        const reach = arc ? e.size : 1.5 * Math.max(0.8, e.size)
        const way = e.n % 2 ? 1 : -1
        this.flare({ shape: CRESCENT, el, x: bx, y, z: bz, yaw: e.yaw, roll: arc ? way * 0.1 : way * 0.5, from: reach * 0.7, to: reach, life: arc ? 0.34 : 0.26, sweep: way * (arc ? 1.1 : 0.8) })
        for (let i = this.many(arc ? 26 : 14); i > 0; i--) {
          const a = e.yaw + rand(arc ? 0.8 : 0.6)
          const r = reach * (0.75 + Math.random() * 0.3)
          const x = bx + Math.sin(a) * r, z = bz + Math.cos(a) * r
          const tx = Math.cos(a) * way * 4, tz = -Math.sin(a) * way * 4
          if (hot) fx.flame(x, y + rand(0.25), z, tx, 0.7, tz, 0.3 + Math.random() * 0.25, 7)
          else smoke.mist(x, y + rand(0.25), z, tx, 0.4, tz, 0.4, 11)
        }
        if (hot) fire.flash(e.x, y, e.z, 5, 7)
        return
      }
      case 'slam':
        this.ground(e.x, g, e.z, hot, e.size)
        blast(e.el, e.x, g + 0.05, e.z, Math.min(1.7, 0.3 + e.size * 0.26), 0.3)
        return
      case 'launch':
        this.launch(e, g, y, hot, sin, cos)
        return
      case 'hit':
      case 'block':
        this.pop(e.x, y, e.z, hot, 0.6 + e.size * 0.7)
        if (e.type === 'hit' && e.size > 0.8) blast(e.el, e.x, g + 0.05, e.z, 0.35 + 0.25 * e.size, 0.3)
        return
      case 'break':
        this.pop(e.x, y, e.z, hot, e.size)
        if (e.kind === 'bolt' && e.n === SHAPE_N.ball && e.size > 0.5) {
          blast('fire', e.x, g + 0.05, e.z, 0.85)
          fire.scorchAt(e.x, e.z, 1.3)
        }
        return
      case 'rise':
        if (e.kind === 'firewall' && !hot) {
          for (const k of [-0.7, 0, 0.7]) air.burst(e.x + cos * k * e.size, e.z - sin * k * e.size, 2, 5, 4, 5)
        } else if (e.kind === 'firewall') {
          fire.flash(e.x, y + 1, e.z, 9, 12)
          for (const k of [-0.7, 0, 0.7]) fire.scorchAt(e.x + cos * k * e.size, e.z - sin * k * e.size, 0.9)
        } else if (!hot) air.burst(e.x, e.z, 4, 8, 6, 8)
        return
      case 'crumble':
        for (let i = this.many(20); i > 0; i--) {
          const o = rand(e.size)
          if (hot) smoke.smoke(e.x + cos * o, g + 0.5 + Math.random(), e.z - sin * o, rand(0.4), 1.1, rand(0.4), 1.1, 14, 0.3)
          else smoke.mist(e.x + rand(1.2), g + Math.random() * 2.5, e.z + rand(1.2), rand(2), 0.5, rand(2), 0.8, 16)
        }
        return
      default:
    }
  }

  private launch(e: BendFx, g: number, y: number, hot: boolean, sin: number, cos: number): void {
    const { fx, fire, air } = this.kit
    if (e.kind === 'blastwave' || e.kind === 'updraft') {
      blast(e.el, e.x, g + 0.05, e.z, e.size * (e.kind === 'updraft' ? 0.8 : 0.95))
      if (hot) {
        this.pop(e.x, y, e.z, true, 1.8)
        fire.flash(e.x, y, e.z, 14, 14)
        fire.scorchAt(e.x, e.z, 1.8)
      } else {
        air.spiral(e.x, e.z)
        air.burst(e.x, e.z, 5, 14, 12, 14)
      }
      return
    }
    if (e.kind === 'twister') return void blast('air', e.x, g + 0.05, e.z, 1.3)
    if (e.kind === 'stream' && e.n === STREAM_N.lightning) {
      fire.flash(e.x, y, e.z, 20, 18)
      return
    }
    if (hot) {
      fire.flash(e.x, y, e.z, 4 + 5 * e.size, 8)
      for (let i = this.many(10 * e.size + 4); i > 0; i--) fx.jet(e.x, y, e.z, sin * (5 + Math.random() * 6) + rand(1.6), rand(1.4), cos * (5 + Math.random() * 6) + rand(1.6), 0.3, 7)
    } else {
      air.ripple(e.x, y, e.z, 'gust', 0.7 + e.size * 0.5)
      for (let i = this.many(4 + 5 * e.size); i > 0; i--) air.leaf(e.x + rand(0.5), y + rand(0.5), e.z + rand(0.5), sin * 8 + rand(2), 1, cos * 8 + rand(2))
    }
  }

  /** What a move of lightning shows instead of flames; false: the same as fire. */
  private spark(e: BendFx, g: number, y: number, sin: number, cos: number): boolean {
    const { fx, fire } = this.kit
    const burst = (x: number, h: number, z: number, n: number): void => {
      for (let i = this.many(n); i > 0; i--) fx.spark(x, h, z, rand(6), 1 + Math.random() * 4, rand(6), g)
      fire.flash(x, h, z, 14, 14)
    }
    if (e.type === 'launch' && e.kind === 'updraft') {
      // down out of the sky, and out over the ground
      for (let i = 0; i < 3; i++) this.zap(e.x + rand(1.5), g + 13, e.z + rand(1.5), e.x, g, e.z, i ? 0.05 : 0.15, 0.32)
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU + e.yaw
        this.zap(e.x, g + 0.1, e.z, e.x + Math.sin(a) * 1.9, g + 0.1, e.z + Math.cos(a) * 1.9, 0.03, 0.3)
      }
      blast('fire', e.x, g + 0.05, e.z, 0.8, 0.5)
      fire.scorchAt(e.x, e.z, 1.5)
      burst(e.x, g + 0.4, e.z, 34)
      return true
    }
    if (e.type === 'swing') {
      const bx = e.x - sin * e.size * 0.5, bz = e.z - cos * e.size * 0.5
      for (let i = -2; i <= 2; i++) {
        const a = e.yaw + i * 0.5
        this.zap(bx + sin * 0.6, y, bz + cos * 0.6, bx + Math.sin(a) * e.size, y + rand(0.4), bz + Math.cos(a) * e.size, i ? 0.035 : 0.055, 0.26)
      }
      burst(e.x, y, e.z, 20)
      return true
    }
    if (e.type === 'slam') {
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU + e.yaw
        this.zap(e.x + Math.sin(a) * 0.4, g + 0.5, e.z + Math.cos(a) * 0.4, e.x + Math.sin(a) * e.size, g + 0.15, e.z + Math.cos(a) * e.size, 0.045, 0.3)
      }
      burst(e.x, g + 0.5, e.z, 34)
      return true
    }
    if (e.type === 'hit') {
      for (let i = 0; i < 3; i++) this.zap(e.x, y, e.z, e.x + rand(1), y + rand(1), e.z + rand(1), 0.025, 0.2)
      burst(e.x, y, e.z, 12)
      return true
    }
    return false
  }

  private zap(ax: number, ay: number, az: number, bx: number, by: number, bz: number, thick: number, life: number): void {
    if (this.zaps.length > 16) this.zaps.shift()
    this.zaps.push({ ax, ay, az, bx, by, bz, thick, t: 0, life })
  }

  /** The ground answers a landing or a sweep. */
  private ground(x: number, g: number, z: number, hot: boolean, r: number): void {
    const { fx, fire, air } = this.kit
    if (!hot) {
      air.ripple(x, g + 0.25, z, r > 1.5 ? 'slam' : 'gust', Math.min(1.3, 0.35 * r + 0.3))
      air.burst(x, z, 2 + r * 1.4, this.many(4 + 5 * r), this.many(2 + 3 * r), this.many(3 + 4 * r))
      return
    }
    if (r > 1.2) fire.ring(x, z, g, 'ground', r)
    for (let i = this.many(8 + 9 * r); i > 0; i--) {
      const a = Math.random() * TAU
      const v = r * (1.6 + Math.random() * 1.6)
      fx.flame(x + Math.sin(a) * 0.3 * r, g + 0.1, z + Math.cos(a) * 0.3 * r, Math.sin(a) * v, 0.8 + Math.random(), Math.cos(a) * v, 0.45, 8)
    }
    if (r > 1.2) fire.flash(x, g + 0.8, z, 6 + r * 2, 10)
  }

  private pop(x: number, y: number, z: number, hot: boolean, k: number): void {
    const { fx, smoke, fire, air } = this.kit
    const g = surfaceAt(x, z)
    this.flare({ shape: BALL, el: hot ? 0 : 1, x, y, z, yaw: Math.random() * TAU, roll: 0, from: 0.25 * k, to: 0.8 * k, life: 0.2, sweep: 0 })
    for (let i = this.many(9 * k + 3); i > 0; i--) {
      if (hot) {
        fx.flame(x, y, z, rand(3.4), 0.6 + rand(2.4), rand(3.4), 0.42, 9 * Math.min(1.4, k))
        if (i % 2) fx.spark(x, y, z, rand(5), 2 + Math.random() * 3, rand(5), g)
      } else smoke.mist(x, y, z, rand(4), rand(2.4), rand(4), 0.4, 12)
    }
    if (hot) fire.flash(x, y, z, 6 * k, 8)
    else air.ripple(x, y, z, 'gust', 0.6 * k)
  }

  private flare(f: Omit<Flare, 't' | 'seed'>): void {
    if (this.flares.length > 14) this.flares.shift()
    this.flares.push({ ...f, t: 0, seed: Math.random() * 40 })
  }

  // ---- what is there -----------------------------------------------------------------------------------------------

  sync(things: readonly BendThing[], bodies: BendBodies, dt: number, time: number): void {
    this.mat.uniforms.uTime.value = this.time = time % 600
    for (const s of this.shapes) s.begin()
    let live = 0
    for (const t of things) {
      if (t.el !== 'fire' && t.el !== 'air') continue
      live++
      const g = surfaceAt(t.x, t.z)
      const gone = endShare(t)
      if (t.kind === 'bolt') this.bolt(t, g, gone, dt)
      else if (t.kind === 'stream') this.stream(t, g, gone, bodies, dt)
      else if (t.kind === 'firewall') this.wall(t, gone, dt)
      else if (t.kind === 'whirl') this.whirl(t, g, gone, dt)
      else if (t.kind === 'twister') this.twister(t, g, gone, dt)
      else if (t.kind === 'ride') this.ride(t, g, gone, dt)
    }
    for (let i = this.flares.length - 1; i >= 0; i--) {
      const f = this.flares[i]
      f.t += dt
      const u = f.t / f.life
      if (u >= 1) {
        this.flares.splice(i, 1)
        continue
      }
      const size = f.from + (f.to - f.from) * (1 - (1 - u) ** 2)
      const m = this.at(f.x, f.y, f.z, f.yaw + f.sweep * (u - 0.4), 0, f.roll, size, f.shape === CRESCENT ? size : size, size)
      this.shapes[f.shape].add(m, f.el, 1, f.seed, 1, 1, 0, u * u)
    }
    for (let i = this.zaps.length - 1; i >= 0; i--) {
      const z = this.zaps[i]
      z.t += dt
      const u = z.t / z.life
      if (u >= 1) this.zaps.splice(i, 1)
      else this.jag(z.ax, z.ay, z.az, z.bx, z.by, z.bz, z.thick * (1 - u * 0.6), 1 - u * u)
    }
    for (const s of this.shapes) s.end()
    this.drawn = live
    if (this.owed.size > 80) this.owed.clear()
  }

  private at(x: number, y: number, z: number, yaw: number, pitch: number, roll: number, sx: number, sy: number, sz: number): THREE.Matrix4 {
    return this.m.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(pitch, yaw, roll)), this.s.set(sx, sy, sz))
  }

  /** How many particles a thing gives off in this tick at so many a second. */
  private due(t: BendThing, dt: number, rate: number): number {
    const n = (this.owed.get(t.id) ?? 0) + rate * this.share * dt
    this.owed.set(t.id, n % 1)
    return Math.min(24, Math.floor(n))
  }

  private bolt(t: BendThing, g: number, gone: number, dt: number): void {
    if (gone > 0) return // (its last flash is a flare)
    const { fx, smoke, air } = this.kit
    const y = g + t.y
    const hot = t.el === 'fire'
    const sharp = t.move === 'air-blade' || t.move === 'air-crescent' || t.move === 'fire-whip' || t.move === 'fire-arc' || t.move === 'air-volley' || (t.move === 'fire-ball' && t.y < 0.8)
    const seed = t.id * 1.7
    if (sharp) {
      const size = t.r * (hot ? 2.1 : 1.9)
      const back = 0.7 * size
      const roll = t.move === 'fire-ball' ? 0 : t.id % 2 ? 0.7 : -0.7
      this.shapes[CRESCENT].add(this.at(t.x - Math.sin(t.yaw) * back, y, t.z - Math.cos(t.yaw) * back, t.yaw, 0, roll, size, size, size), hot ? 0 : 1, 1, seed)
      if (hot) this.shapes[CRESCENT].add(this.at(t.x - Math.sin(t.yaw) * back * 1.3, y, t.z - Math.cos(t.yaw) * back * 1.3, t.yaw, 0, roll + 0.12, size * 0.92, size, size), 0, 0.7, seed + 9)
    } else if (hot) {
      const r = t.r * 1.15
      this.shapes[BALL].add(this.at(t.x, y, t.z, t.yaw, 0, 0, r, r, r * 1.35), 0, 1, seed)
      this.shapes[BALL].add(this.at(t.x - Math.sin(t.yaw) * r * 0.9, y, t.z - Math.cos(t.yaw) * r * 0.9, t.yaw, 0, 0, r * 0.75, r * 0.75, r * 1.7), 0, 0.6, seed + 5, 1, 1, 0, 0.25)
      this.kit.fire.carry(t as unknown as { light?: number }, t.x, y, t.z)
    } else {
      const r = t.r
      for (let i = 0; i < 2; i++) this.shapes[BALL].add(this.at(t.x, y, t.z, t.yaw + i * 1.3, i * 0.6, 0, r * (1 - i * 0.25), r * (1 - i * 0.25), r * 0.7), 1, 0.9, seed + i * 11)
      this.shapes[TUBE].add(this.at(t.x - Math.sin(t.yaw) * 2.2, y, t.z - Math.cos(t.yaw) * 2.2, t.yaw, 0, 0, 1, 1, 2.2), 1, 0.8, seed, r * 0.35, r, 5)
      air.pocket(t.x, y, t.z, r, 0.8)
    }
    for (let i = this.due(t, dt, hot ? 90 : 34); i > 0; i--) {
      const x = t.x + rand(t.r * 0.7), h = y + rand(t.r * 0.6), z = t.z + rand(t.r * 0.7)
      if (hot) fx.flame(x, h, z, t.vx * 0.18, 0.5 + rand(0.5), t.vz * 0.18, 0.35, 8 + t.r * 8)
      else smoke.mist(x, h, z, t.vx * 0.3, rand(0.4), t.vz * 0.3, 0.35, 10)
    }
  }

  private stream(t: BendThing, g: number, gone: number, bodies: BendBodies, dt: number): void {
    const { fx, smoke, air, fire } = this.kit
    const alpha = 1 - gone
    const from = this.a.set(t.x, g + t.y, t.z)
    if (t.n === STREAM_N.breath) bodies.part(t.by, 'head', from)
    else if (bodies.part(t.by, 'handR', from) && t.n === STREAM_N.wind && bodies.part(t.by, 'handL', this.b)) from.lerp(this.b, 0.5)
    const to = this.b.set(t.x + Math.sin(t.yaw) * t.len, g + t.y, t.z + Math.cos(t.yaw) * t.len)
    if (t.n === STREAM_N.lightning) {
      // a new zigzag every couple of frames, and two forks
      if (gone > 0.6) return
      for (let k = 0; k < 3; k++) {
        const thick = (k ? 0.03 : 0.075) * (t.r > 0.6 ? 1.6 : 1)
        this.c.copy(from)
        const end = k ? 0.55 + 0.3 * k : 1
        for (let i = 1; i <= BOLT.parts; i++) {
          const u = (i / BOLT.parts) * Math.min(1, end)
          const s = BOLT.stray * Math.sin(Math.PI * u) * (k ? 2 : 1)
          const x = from.x + (to.x - from.x) * u + rand(s), y = from.y + (to.y - from.y) * u + rand(s), z = from.z + (to.z - from.z) * u + rand(s)
          this.link(this.c.x, this.c.y, this.c.z, x, y, z, thick, alpha)
          this.c.set(x, y, z)
        }
      }
      if (gone === 0) {
        fire.flash(to.x, to.y, to.z, 12, 12)
        for (let i = this.due(t, dt, 120); i > 0; i--) fx.spark(to.x, to.y, to.z, rand(6), 1 + Math.random() * 4, rand(6), g)
      }
      return
    }
    const hot = t.n === STREAM_N.breath
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z
    const len = Math.max(0.3, Math.hypot(dx, dy, dz))
    const yaw = Math.atan2(dx, dz)
    const pitch = -Math.asin(dy / len)
    const wide = t.r * (hot ? 1.35 : 1.15)
    for (let i = 0; i < 3; i++) {
      const k = 1 - i * 0.28
      this.shapes[TUBE].add(this.at(from.x, from.y, from.z, yaw, pitch, i * 2, 1, 1, len * (1.12 - i * 0.06)), hot ? 0 : 1, alpha, t.id + i * 7, 0.12 + 0.1 * k, wide * k, (hot ? 2.5 : 7) * (i % 2 ? -1 : 1), gone)
    }
    if (gone > 0) return
    const v = len / 0.34
    for (let i = this.due(t, dt, hot ? 170 : 70); i > 0; i--) {
      const u = Math.random() * 0.4
      const x = from.x + dx * u, y = from.y + dy * u, z = from.z + dz * u
      const s = wide * 2.2
      if (hot) fx.jet(x, y, z, (dx / len) * v + rand(s), (dy / len) * v + rand(s) + 0.6, (dz / len) * v + rand(s), 0.34, 13)
      else if (i % 3) smoke.mist(x, y, z, (dx / len) * v + rand(s), rand(s), (dz / len) * v + rand(s), 0.34, 12)
      else air.leaf(x, y, z, (dx / len) * v * 0.8 + rand(s), rand(1), (dz / len) * v * 0.8 + rand(s))
    }
    if (hot) {
      fire.flash(from.x + dx * 0.6, to.y, from.z + dz * 0.6, 10, 12)
      if (Math.random() < 0.3) smoke.smoke(to.x + rand(0.6), to.y + 0.4, to.z + rand(0.6), rand(0.5), 1.6, rand(0.5), 1.2, 18, 0.25)
    } else for (const u of [0.35, 0.75]) air.pocket(from.x + dx * u, from.y, from.z + dz * u, wide * 0.8, 0.8)
  }

  /** A crooked line of light, another one each frame. */
  private jag(ax: number, ay: number, az: number, bx: number, by: number, bz: number, thick: number, alpha: number): void {
    const parts = 5
    const stray = Math.min(0.9, Math.hypot(bx - ax, by - ay, bz - az) * 0.12)
    let x = ax, y = ay, z = az
    for (let i = 1; i <= parts; i++) {
      const u = i / parts
      const s = i === parts ? 0 : stray
      const nx = ax + (bx - ax) * u + rand(s), ny = ay + (by - ay) * u + rand(s), nz = az + (bz - az) * u + rand(s)
      this.link(x, y, z, nx, ny, nz, thick, alpha)
      x = nx
      y = ny
      z = nz
    }
  }

  private link(ax: number, ay: number, az: number, bx: number, by: number, bz: number, thick: number, alpha: number): void {
    const dx = bx - ax, dy = by - ay, dz = bz - az
    const len = Math.hypot(dx, dy, dz) || 1e-3
    this.shapes[TUBE].add(this.at(ax, ay, az, Math.atan2(dx, dz), -Math.asin(dy / len), 0, 1, 1, len * 1.05), 2, alpha, 0, thick, thick)
  }

  private wall(t: BendThing, gone: number, dt: number): void {
    const { fx, smoke, fire, air } = this.kit
    const hot = t.el === 'fire'
    const up = riseShare(t) * (1 - gone * 0.6)
    const sin = Math.sin(t.yaw), cos = Math.cos(t.yaw)
    const moving = t.vx * t.vx + t.vz * t.vz > 0
    // three sheets, one behind the other, on their own ground
    for (let i = 0; i < 3; i++) {
      const off = (i - 1) * 0.28
      const x = t.x + sin * off, z = t.z + cos * off
      this.shapes[CURTAIN].add(this.at(x, surfaceAt(x, z) - 0.08, z, t.yaw, moving ? 0.22 : 0, 0, t.half * (1 + (i === 1 ? 0.06 : -0.04)), t.high * 1.25 * up * (i === 1 ? 1 : 0.8), 1), hot ? 0 : 1, 1 - gone, t.id + i * 13, 1, 1, 0, gone)
    }
    if (gone > 0) return
    if (!hot) {
      // a storm that stands still: it runs along itself, and up
      const way = Math.sin(this.time * 2 + t.id) > 0 ? 1 : -1
      for (let i = this.due(t, dt, 90); i > 0; i--) {
        const o = rand(t.half)
        const x = t.x + cos * o, z = t.z - sin * o
        const y = surfaceAt(x, z) + Math.random() * t.high
        const vx = cos * way * 7 + t.vx * 0.5, vz = -sin * way * 7 + t.vz * 0.5
        if (i % 3) smoke.mist(x, y, z, vx, 1.2, vz, 0.42, 14)
        else air.leaf(x, y, z, vx, 1.6, vz)
      }
      for (const k of [-0.6, 0, 0.6]) air.pocket(t.x + cos * k * t.half, surfaceAt(t.x, t.z) + 1.3, t.z - sin * k * t.half, 0.8, 0.9)
      return
    }
    for (let i = this.due(t, dt, 80); i > 0; i--) {
      const o = rand(t.half)
      const x = t.x + cos * o, z = t.z - sin * o
      const g = surfaceAt(x, z)
      fx.flame(x, g + Math.random() * 0.7, z, rand(0.3) + t.vx * 0.3, 1.8 + Math.random() * 1.6, rand(0.3) + t.vz * 0.3, 0.6, 12)
      if (i % 4 === 0) fx.emberFall(x, g + 1.6, z, rand(0.8), 1.8, rand(0.8), g)
      if (i % 6 === 0) smoke.smoke(x, g + t.high, z, rand(0.3), 1.4, rand(0.3), 1.4, 16, 0.28)
    }
    fire.heat(t.x, surfaceAt(t.x, t.z) + 0.5, t.z, t.half, t.high)
    fire.carry(t as unknown as { light?: number }, t.x, surfaceAt(t.x, t.z) + 1.1, t.z)
  }

  private whirl(t: BendThing, g: number, gone: number, dt: number): void {
    const hot = t.el === 'fire'
    const spark = SPARKS.has(t.move)
    const up = riseShare(t)
    const r = t.r * (0.7 + 0.3 * up) * (1 + gone * 0.7)
    const a = (spark ? 0.3 : hot ? 0.75 : 0.95) * up
    for (let i = 0; i < 2; i++)
      this.shapes[TUBE].add(this.at(t.x, g + t.y - 0.05, t.z, 0, -Math.PI / 2, 0, 1, 1, t.high * up * (1 + i * 0.12)), spark ? 2 : hot ? 0 : 1, a, t.id + i * 9, r * (0.8 + i * 0.12), r * (1.05 + i * 0.12), i ? -6 : 8, gone)
    if (gone > 0) return
    if (spark) {
      const w = Math.random() * TAU, v = w + 0.9 + Math.random() * 0.8
      const y = g + t.y + Math.random() * t.high, o = g + t.y + Math.random() * t.high
      this.jag(t.x + Math.sin(w) * r, y, t.z + Math.cos(w) * r, t.x + Math.sin(v) * r, o, t.z + Math.cos(v) * r, 0.03, 1)
      if (this.due(t, dt, 40) > 0) this.kit.fx.spark(t.x + Math.sin(w) * r, y, t.z + Math.cos(w) * r, rand(3), 1 + Math.random() * 2, rand(3), g)
      return
    }
    for (let i = this.due(t, dt, hot ? 60 : 36); i > 0; i--) {
      const w = Math.random() * TAU
      const x = t.x + Math.sin(w) * r, z = t.z + Math.cos(w) * r
      const y = g + t.y + Math.random() * t.high
      if (hot) this.kit.fx.flame(x, y, z, Math.cos(w) * 5, 0.8, -Math.sin(w) * 5, 0.35, 9)
      else if (i % 3) this.kit.smoke.mist(x, y, z, Math.cos(w) * 6, 0.3, -Math.sin(w) * 6, 0.4, 11)
      else this.kit.air.leaf(x, y, z, Math.cos(w) * 6, 0.6, -Math.sin(w) * 6)
    }
  }

  private twister(t: BendThing, g: number, gone: number, dt: number): void {
    const { smoke, air } = this.kit
    const up = clamp01(t.pt / 0.35)
    for (let i = 0; i < 3; i++) {
      const k = 1 - i * 0.24
      const sway = Math.sin(this.time * 5 + i) * 0.18
      this.shapes[TUBE].add(this.at(t.x, g - 0.1, t.z, 0, -Math.PI / 2 + sway * 0.4, sway * 0.4, 1, 1, t.high * 1.25 * up), 1, 1, t.id + i * 5, t.r * 0.28 * k, t.r * 1.15 * k, 9 - i, gone)
    }
    if (gone > 0) return
    air.pocket(t.x, g + 1.4, t.z, t.r * 0.8, 1)
    for (let i = this.due(t, dt, 110); i > 0; i--) {
      const w = Math.random() * TAU
      const h = Math.random() ** 1.5
      const r = t.r * (0.35 + 0.8 * h)
      const x = t.x + Math.sin(w) * r, z = t.z + Math.cos(w) * r
      const vx = Math.cos(w) * 8 + t.vx, vz = -Math.sin(w) * 8 + t.vz
      if (i % 3 === 0) air.leaf(x, g + h * t.high, z, vx, 2.5, vz)
      else if (h < 0.2) smoke.dust(x, g + 0.15, z, vx * 0.6, 1.4, vz * 0.6, 0.8, 15)
      else smoke.mist(x, g + h * t.high, z, vx, 1.6, vz, 0.5, 14)
    }
  }

  /** The ball of wind under a rider's feet. */
  private ride(t: BendThing, g: number, gone: number, dt: number): void {
    const { smoke, air } = this.kit
    const r = 0.5 * riseShare(t) * (1 + gone)
    const y = g + t.y + 0.42
    const roll = this.time * 11
    this.shapes[BALL].add(this.at(t.x, y, t.z, t.yaw, roll, 0, r, r, r), 1, 1.3, t.id, 1, 1, 0, gone)
    this.shapes[BALL].add(this.at(t.x, y, t.z, t.yaw + 1.2, roll * 0.7, 0.6, r * 1.2, r * 1.2, r * 1.2), 1, 0.9, t.id + 8, 1, 1, 0, gone)
    if (gone > 0) return
    air.pocket(t.x, y, t.z, r * 1.2, 0.7)
    for (let i = this.due(t, dt, 46); i > 0; i--) smoke.dust(t.x + rand(0.4), g + 0.12, t.z + rand(0.4), rand(1.2) - t.vx * 0.15, 0.7, rand(1.2) - t.vz * 0.15, 0.7, 11)
  }
}
