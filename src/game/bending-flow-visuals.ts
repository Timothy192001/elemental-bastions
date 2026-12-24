// Trial 2's fire and air: draws every flame and every wind in the bending rules' list (`bending-world.ts`,
// `bending-fireair-world.ts`) and what a blow of theirs leaves in the air for a moment.
//
// Four shapes, each one instanced mesh (a ball, a crescent, a curtain, a tube), all with one shader: 4 draw calls and one
// program for the lot, made in the constructor and in the scene from the start. Each tick they are laid out again from
// the list; only short flares (the arc of a kick, a bolt's last flash) and the shared particles live on by themselves.
// A flame is never one shape but three, one inside the other: white-hot, orange, and a torn crimson skin (`heat` 1, 0, -1).
// Lightning is `arc-visuals.ts`, the rings that run out from a blow are the air's `shock-rings.ts`.

import * as THREE from 'three'
import type { BendBodies, BendKit, BendLook } from './bending-look.ts'
import { BEND_KITS, stanceOf } from './bending-moves.ts'
import { SHAPE_N, STREAM_N } from './bending-fireair-world.ts'
import { endShare, riseShare, type BendFx, type BendThing } from './bending-world.ts'
import { blast } from './impact-visuals.ts'
import { surfaceAt } from './terrain.ts'
import { ArcVisuals } from './arc-visuals.ts'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from './element-glsl.ts'
import { BOLTLIGHT } from './fire-visuals.ts'
import { SHOCK_AIR, SHOCK_FIRE, SHOCK_SPARK } from './shock-rings.ts'

const TAU = Math.PI * 2
const rand = (r: number): number => (Math.random() * 2 - 1) * r
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)

const VERT = /* glsl */ `
  attribute vec4 aLook; // element (0 fire, 1 air, 2 lightning), strength, seed, shape + a little heat (see add below)
  attribute vec4 aForm; // two measures of the shape, its twist, how far a thing is spent (0..1)
  varying vec2 vUv;
  varying vec3 vP;
  varying vec4 vLook;
  varying vec4 vForm;
  varying vec2 vKind; // shape, heat
  varying float vFace;
  uniform float uTime;
  void main() {
    float shape = floor(aLook.w + 0.5);
    vUv = uv;
    vP = position;
    vLook = aLook;
    vForm = aForm;
    vKind = vec2(shape, (aLook.w - shape) * 2.5);
    vec3 p = position;
    vec3 nn = normal;
    if (shape > 2.5) p.xy *= mix(aForm.x, aForm.y, uv.y) * (1.0 + 0.1 * sin(uv.y * 9.0 - uTime * 14.0 + aLook.z));
    else if (shape > 1.5) {
      p.z += sin(p.x * 5.0 + uTime * 6.0 + aLook.z) * 0.35 * uv.y;
      p.x += sin(uv.y * 5.0 - uTime * 7.0 + aLook.z) * 0.05 * uv.y;
    } else if (shape < 0.5) {
      // a ball of fire is drawn out behind it into a tail (aForm.y long) that narrows and lashes about
      float back = max(0.0, -p.z);
      float draw = aForm.y - 1.0;
      p *= 1.0 + 0.09 * sin(p.y * 6.0 - uTime * 15.0 + aLook.z) + 0.07 * sin(p.x * 7.0 + uTime * 12.0);
      p.xy *= 1.0 - 0.45 * back * back * min(1.0, draw);
      p.xy += vec2(sin(back * 4.0 - uTime * 17.0 + aLook.z), cos(back * 3.4 - uTime * 14.0 + aLook.z)) * 0.16 * back * draw;
      p.z -= back * draw;
      nn.z /= 1.0 + draw * back;
    }
    vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
    // (the scale of each axis is taken out twice: once for the matrix, once for what it does to a facing)
    mat3 im = mat3(instanceMatrix);
    nn /= vec3(dot(im[0], im[0]), dot(im[1], im[1]), dot(im[2], im[2])) + 1e-9;
    vec3 n = normalize(mat3(modelViewMatrix) * im * nn);
    vFace = abs(dot(n, normalize(-mv.xyz)));
    gl_Position = projectionMatrix * mv;
  }`

const FRAG = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vP;
  varying vec4 vLook;
  varying vec4 vForm;
  varying vec2 vKind;
  varying float vFace;
  ${FLOW_GLSL}
  void main() {
    float el = vLook.x, seed = vLook.z * 0.137, t = uTime;
    float shape = vKind.x, heat = vKind.y;
    float spent = vForm.w;
    float a = 0.0, k = 0.0;
    float dust = 0.0;

    if (el > 1.5) {
      // charged air: nearly clear, brighter where it turns away, with veins of light that jump about in it
      float beat = floor(t * 17.0) * 0.377;
      float v1 = ebNoise(vec2(vUv.x * 2.0 + beat, vUv.y * 0.55 + seed)).b;
      float v2 = ebNoise(vec2(vUv.x * 3.0 - beat, vUv.y * 0.8 - seed)).b;
      float vein = smoothstep(0.78, 0.99, max(v1, v2 * 0.96));
      float rim = pow(max(0.0, 1.0 - vFace), 2.5);
      float ends = shape > 2.5 ? smoothstep(0.0, 0.1, vUv.y) * smoothstep(1.0, 0.7, vUv.y) : 1.0;
      a = clamp(vein * 0.95 + rim * 0.42 + 0.05, 0.0, 1.0) * ends * vLook.y * (1.0 - spent);
      if (a < 0.01) discard;
      gl_FragColor = vec4(ebBolt(clamp(vein + rim * 0.3, 0.0, 1.0)) * a, a * 0.55);
      return;
    }

    if (shape < 0.5) {
      if (el < 0.5) {
        // read through the ball, not round it (no seam, no pinched poles), and always running back along it
        vec2 c = vec2(vP.x * 0.24 + vP.y * 0.13 + seed, vP.z * 0.15 + t * 1.05);
        vec2 warp = ebNoise(c * 0.7 + 0.31).rg - 0.5;
        float n = ebNoise(c + warp * 0.2).r;
        float n2 = ebNoise(vec2(vP.y * 0.46 - vP.x * 0.3 - seed, vP.z * 0.3 + t * 1.9) + warp * 0.15).g;
        float tail = clamp(0.5 - vP.z * 0.5, 0.0, 1.0);
        float eat = tail * tail * 0.72 * min(1.0, vForm.y - 0.4) + spent * 1.15 + (heat < -0.5 ? 0.12 : 0.0);
        a = smoothstep(0.0, 0.3, vFace * 0.95 + (n - 0.5) * 1.25 + (n2 - 0.5) * 0.35 - eat);
        a *= heat < -0.5 ? 0.72 : 1.0;
        // Thin incandescent shell, torn open toward the tail.
        float shell = (1.0 - smoothstep(0.0, 0.22, abs(vFace - 0.29))) * smoothstep(0.34, 0.7, n2);
        a = max(a, shell * (1.0 - tail) * (1.0 - spent));
        k = shell * 0.54 + 0.46 + heat * 0.36 + (n - 0.5) * 0.75 + (n2 - 0.5) * 0.4 + vFace * 0.2 - tail * 0.34 - spent * 0.55;
      } else {
        // a ball of wind: soft bands of torn mist wound round it, clearest where it faces you, thick at its rim
        vec2 st = ebStreak(vec2(vUv.y * 0.85 + vUv.x - t * 1.3, 0.0), vec2(vUv.y * 0.35, seed));
        float rim = pow(max(0.0, 1.0 - vFace), 1.6) * smoothstep(0.0, 0.16, vFace);
        k = st.y;
        a = (st.x * (0.2 + 0.6 * rim) + rim * 0.07) * (1.0 - spent) * (gl_FrontFacing ? 1.0 : 0.4);
      }
    } else if (shape < 1.5) {
      // a crescent: uv.x along it, uv.y from its inner to its outer (cutting) edge
      float d = 1.0 - vUv.y;
      float tip = smoothstep(0.0, 0.28, vUv.x) * smoothstep(1.0, 0.72, vUv.x);
      if (el < 0.5) {
        // fire torn off the edge: tongues of their own length, licking back
        float reach = (0.3 + 0.7 * ebNoise(vec2(vUv.x * 0.9 + seed, t * 0.5)).r) * tip;
        float n = ebNoise(vec2(vUv.x * 0.75 + seed, d * 0.3 - t * 1.5)).r;
        float n2 = ebNoise(vec2(vUv.x * 1.7 - seed, d * 0.55 - t * 2.2)).g;
        float body = reach - d + (n - 0.5) * 0.8 * (0.2 + d) - spent * 0.7;
        a = smoothstep(0.0, 0.22, body) * smoothstep(0.0, 0.05, d + n * 0.03) * smoothstep(0.0, 0.1, tip);
        k = clamp(1.0 - d * 1.15 + (n2 - 0.5) * 0.5 - spent * 0.5 - (1.0 - tip) * 0.4 + heat * 0.2, 0.0, 1.0);
      } else {
        // a blade: a thin pressed edge, and the air it has split streaming off behind it in rags
        float edge = smoothstep(0.09, 0.0, abs(d - 0.06 - (ebNoise(vec2(vUv.x * 0.5 + seed, t * 0.6)).r - 0.5) * 0.05));
        vec2 st = ebStreak(vec2(vUv.x * 0.24 - t * 0.6 + seed, 0.0), vec2(d * 0.7, seed));
        float body = smoothstep(0.0, 0.1, d) * pow(clamp(1.0 - d, 0.0, 1.0), 1.5);
        float wake = 1.0 - smoothstep(0.0, 0.046, abs(d - 0.27 + 0.085 * sin(vUv.x * 12.0 - t * 8.0)));
        edge += wake * st.x * 0.72;
        k = clamp(edge * 0.9 + st.y * body, 0.0, 1.0);
        a = tip * (edge * 0.7 + st.x * body * 0.62) * (1.0 - spent);
      }
    } else if (shape < 2.5) {
      // a curtain, aForm.x m to either side and aForm.y m high: measured in metres, so a wide wall has more tongues, not wider ones
      float X = (vUv.x * 2.0 - 1.0) * vForm.x, y = vUv.y, Y = y * vForm.y;
      float side = 1.0 - pow(min(1.0, abs(vUv.x * 2.0 - 1.0)), 5.0);
      float brink = vForm.x - abs(X); // m from its end
      if (el < 0.5) {
        vec2 warp = ebNoise(vec2(X * 0.09 + seed, Y * 0.08 - t * 0.42)).rg - 0.5;
        float col = ebNoise(vec2(X * 0.13 + seed + warp.x * 0.12 * y, t * 0.17)).r * 0.65 + ebNoise(vec2(X * 0.31 - seed, t * 0.4)).g * 0.35;
        float n = ebNoise(vec2(X * 0.17 + warp.x * 0.34 * y + seed, Y * 0.1 - t * 0.95)).r;
        float n2 = ebNoise(vec2(X * 0.36 + warp.y * 0.22 - seed, Y * 0.2 - t * 1.6)).g;
        float top = (0.26 + 0.8 * col) * (0.35 + 0.65 * side) - spent * 0.7;
        float body = top - y + (n - 0.5) * 0.75 * (0.2 + y) + (n2 - 0.5) * 0.16;
        a = smoothstep(0.0, 0.15, body);
        // what tears off the tips and goes up on its own
        float lick = smoothstep(0.68, 0.84, n) * smoothstep(-0.42, -0.02, body) * smoothstep(1.0, 0.8, y) * side * (1.0 - spent);
        k = clamp(body * 1.05 + (n2 - 0.5) * 0.65 + 0.04 + heat * 0.24 - spent * 0.4, 0.0, 1.0);
        k = mix(k, 0.34, lick * (1.0 - a));
        a = max(a, lick * 0.85) * smoothstep(0.0, 0.06, y + n2 * 0.05) * smoothstep(0.1, 0.65, brink + (n - 0.5) * 0.9 + (n2 - 0.5) * 0.4);
        if (heat < -0.5) a *= 0.8;
      } else {
        // a standing storm: lines of wind tearing along it, a cool haze between, grit at its foot
        // (they climb a little as they go, and swell and sink)
        float run = X * 0.026 - t * (0.42 + heat * 0.12);
        float lift = Y * 0.1 - X * 0.028 + sin(X * 0.8 - t * 5.0 + vLook.z) * 0.012;
        vec2 st = ebStreak(vec2(run, 0.0), vec2(lift, seed));
        float cloud = ebNoise(vec2(X * 0.09 - t * 0.7, Y * 0.14 + seed - t * 0.12)).r;
        float in01 = smoothstep(0.0, 1.4, brink + (cloud - 0.5) * 1.6) * smoothstep(1.0, 0.45, y + (cloud - 0.5) * 0.8) * smoothstep(0.0, 0.05, y);
        k = st.y;
        a = (st.x * 0.55 + smoothstep(0.3, 0.8, cloud) * 0.16) * in01 * (1.0 - spent);
        dust = smoothstep(0.28, 0.0, y) * 0.75;
      }
    } else {
      // a tube: wound round by its twist (whole turns of the noise, so there is no seam)
      float turn = vUv.x + vUv.y * vForm.z * 0.16;
      if (el < 0.5) {
        vec2 warp = ebNoise(vec2(turn, vUv.y * 0.3 - t * 0.9 + seed)).rg - 0.5;
        float n = ebNoise(vec2(turn + warp.x * 0.16, vUv.y * 0.5 - t * 1.7 + seed)).r;
        float n2 = ebNoise(vec2(turn * 2.0 + warp.y * 0.2, vUv.y * 0.95 - t * 2.6 - seed)).g;
        float eat = pow(max(0.0, vUv.y), 1.7) * 0.95 + spent * 1.1;
        a = smoothstep(0.0, 0.28, 0.6 + (n - 0.5) * 1.6 + (n2 - 0.5) * 0.35 - eat);
        // the edge of the stream is torn, never the outline of a tube
        a *= smoothstep(0.0, 0.05, vUv.y) * smoothstep(0.02, 0.5, vFace + (n2 - 0.5) * 0.3);
        k = clamp(0.62 - vUv.y * 0.4 + (n2 - 0.5) * 0.7 + (n - 0.5) * 0.5 + heat * 0.32 + vFace * 0.1 - spent * 0.4, 0.0, 1.0);
        if (heat < -0.5) a *= 0.7;
      } else {
        float way = sign(vForm.z + 0.001);
        float q = vUv.y * 0.9 * way - vUv.x + t * 1.5 * way;
        // (only q goes round: every streak is a true helix, broken along its height)
        vec2 st = ebStreak(vec2(q, 0.0), vec2(vUv.y * 0.55, seed));
        float cloud = ebNoise(vec2(vUv.x, vUv.y * 0.3 + seed - t * 0.2)).r;
        float ends = smoothstep(0.0, 0.08, vUv.y) * (1.0 - smoothstep(0.45 + 0.35 * cloud, 1.0, vUv.y));
        float vortex = 1.0 - smoothstep(0.0, 0.14, abs(sin(6.283185 * (q + cloud * 0.12))));
        st.x = max(st.x, vortex * 0.67);
        k = max(st.y, vortex);
        // thickest where you look along its side, thin at the very outline: a body of air, not a painted pipe
        float side = smoothstep(0.0, 0.3, vFace) * (0.45 + 0.75 * (1.0 - vFace));
        a = (st.x * 0.72 + 0.05) * side * ends * (1.0 - spent) * (gl_FrontFacing ? 1.0 : 0.5);
        // (a funnel that stands on the ground carries it: heat -1)
        dust = heat < -0.5 ? smoothstep(0.42, 0.0, vUv.y) * 0.85 : 0.0;
      }
    }
    a = clamp(a * vLook.y, 0.0, 1.0);
    if (a < 0.01) discard;
    // laid over what is behind it (so it shows on a sunlit meadow), and glowing on top of that
    if (el < 0.5) gl_FragColor = vec4(ebFire(clamp(k, 0.0, 1.0)) * a, a * 0.9);
    else {
      a = clamp(a * (1.0 + dust * 0.6), 0.0, 1.0);
      gl_FragColor = vec4(mix(ebWind(k), vec3(0.62, 0.52, 0.39) * (0.7 + 0.5 * k), dust) * a, a * 0.88);
    }
  }`

const COUNT = [56, 30, 14, 40] as const
const [BALL, CRESCENT, CURTAIN, TUBE] = [0, 1, 2, 3]

/** A flat crescent in the ground plane: its cutting edge ahead (+Z), its tips out to the sides and back. */
function crescentGeo(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 1, 28, 3)
  const p = g.getAttribute('position')
  const uv = g.getAttribute('uv')
  for (let i = 0; i < p.count; i++) {
    const a = (uv.getX(i) - 0.5) * 2.5
    const r = 1 - (1 - uv.getY(i)) * 0.52 * Math.cos(a * 0.62)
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
  /** `heat` -1 .. 1: the cool skin, the body, the hot heart of a flame (it rides along in the shape's number). */
  add(m: THREE.Matrix4, el: number, alpha: number, seed: number, r0 = 1, r1 = 1, twist = 0, spent = 0, heat = 0): void {
    if (this.n >= this.max || alpha <= 0.01) return
    this.mesh.setMatrixAt(this.n, m)
    this.look.setXYZW(this.n, el, alpha, seed, this.kind + heat * 0.4)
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

/** The moves made of lightning, not flame. */
const SPARKS = new Set<string>(BEND_KITS.fire.order.filter((id) => stanceOf(id) === 'spark'))

/** An electric spark's colours. */
const SPARK_HEX = [0xffffff, 0x9fe4ff, 0x5fb0ff]

export class BendFlowVisuals implements BendLook {
  private readonly mat: THREE.ShaderMaterial
  private readonly shapes: Shape[]
  private readonly flares: Flare[] = []
  private readonly arcs: ArcVisuals
  private readonly owed = new Map<number, number>()
  private share = 0.75
  /** Low draws a flame's skin and heart, not its body too */
  private layers = 3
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

  constructor(private readonly kit: BendKit) {
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uNoise: noiseUniform() },
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: THREE.DoubleSide,
      ...OVER_AND_GLOW,
    })
    const curtain = new THREE.PlaneGeometry(2, 1, 20, 8)
    curtain.translate(0, 0.5, 0)
    const geos = [new THREE.SphereGeometry(1, 22, 16), crescentGeo(), curtain, tubeGeo()]
    this.shapes = geos.map((g, i) => new Shape(g, this.mat, COUNT[i], i))
    for (const s of this.shapes) kit.scene.add(s.mesh)
    this.arcs = new ArcVisuals(kit.scene)
  }

  setTier(tier: 'low' | 'medium' | 'high'): void {
    this.share = tier === 'low' ? 0.4 : tier === 'medium' ? 0.75 : 1
    this.layers = tier === 'low' ? 2 : 3
    this.arcs.setTier(tier)
  }

  clear(): void {
    this.flares.length = 0
    this.arcs.clear()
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
    this.arcs.warm()
    await renderer.compileAsync(scene, camera)
    this.clear()
  }

  info(): Record<string, number> {
    return { flowShapes: this.drawn, flowFlares: this.flares.length, flowArcs: this.arcs.info().points }
  }

  private many(n: number): number {
    const k = n * this.share
    return Math.floor(k) + (Math.random() < k % 1 ? 1 : 0)
  }

  // ---- what happened -----------------------------------------------------------------------------------------------

  event(e: BendFx, bodies: BendBodies): void {
    if (e.el !== 'fire' && e.el !== 'air') return
    if (e.kind === 'sign' && e.type !== 'hit' && e.type !== 'block') return // (bending-signature-visuals.ts)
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
          if (hot && SPARKS.has(e.move)) {
            this.arcs.strike(this.a.x + rand(0.7), this.a.y + rand(0.6), this.a.z + rand(0.7), this.a.x, this.a.y, this.a.z, { thick: 0.014, branches: 1, life: 0.2, stray: 2, micro: 0 })
            this.sparks(this.a.x, this.a.y, this.a.z, this.many(3), surfaceAt(this.a.x, this.a.z))
            continue
          }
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
        if (hot) {
          fire.flash(e.x, y, e.z, 7, 8)
          for (let i = fire.plumes.count(arc ? 14 : 8); i > 0; i--) {
            const a = e.yaw + rand(arc ? 0.95 : 0.7), r = reach * (0.7 + Math.random() * 0.3)
            fire.plumes.flame(bx + Math.sin(a) * r, y + rand(0.15), bz + Math.cos(a) * r, Math.cos(a) * way * 5 + Math.sin(a) * 1.5, 0.5 + Math.random(), -Math.sin(a) * way * 5 + Math.cos(a) * 1.5, 0.32 + Math.random() * 0.22, 0.55 + reach * 0.14, g, 1.9, 3)
          }
          for (let i = this.many(8); i > 0; i--) fx.swirl('ember', bx + sin * reach * 0.8 + rand(0.5), y + rand(0.3), bz + cos * reach * 0.8 + rand(0.5), bx, bz, way * (4 + Math.random() * 3), 0.6, 0.6 + Math.random(), 0.5 + Math.random() * 0.4, 5)
        } else {
          // the cut's ghosts: thinner, further out, a moment later
          this.flare({ shape: CRESCENT, el, x: bx, y: y + 0.04, z: bz, yaw: e.yaw - way * 0.35, roll: arc ? way * 0.1 : way * 0.5, from: reach * 0.8, to: reach * 1.12, life: arc ? 0.42 : 0.32, sweep: way * (arc ? 1.1 : 0.8) })
          for (let i = this.many(5); i > 0; i--) air.leaf(bx + sin * reach + rand(0.6), y + rand(0.5), bz + cos * reach + rand(0.6), sin * 5 + cos * way * 4, 1.5, cos * 5 - sin * way * 4)
        }
        return
      }
      case 'slam':
        this.ground(e.x, g, e.z, hot, e.size)
        blast(e.el, e.x, g + 0.05, e.z, Math.min(1.7, 0.3 + e.size * 0.26), 0.3)
        if (hot && e.size > 1.4) fire.scorchAt(e.x, e.z, Math.min(2, e.size * 0.5))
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
          air.shocks.ground(SHOCK_FIRE, e.x, e.z, 2.6, 0.9, 0.4)
          for (let i = this.many(5); i > 0; i--) smoke.smoke(e.x + rand(0.5), y + 0.3, e.z + rand(0.5), rand(0.7), 1.4 + Math.random(), rand(0.7), 1.3 + Math.random() * 0.6, 24, 0.12)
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
    const { fx, smoke, fire, air } = this.kit
    if (e.kind === 'blastwave' || e.kind === 'updraft') {
      blast(e.el, e.x, g + 0.05, e.z, e.size * (e.kind === 'updraft' ? 0.8 : 0.95))
      if (hot) {
        this.pop(e.x, y, e.z, true, 1.8)
        fire.flash(e.x, y, e.z, 14, 14)
        fire.scorchAt(e.x, e.z, 1.8)
        for (let i = this.many(26); i > 0; i--) {
          const a = Math.random() * TAU, d = 0.5 + Math.random() * 1.4
          fx.swirl('ember', e.x + Math.sin(a) * d, y + rand(0.8), e.z + Math.cos(a) * d, e.x, e.z, 1.5 + Math.random() * 3, 1.6 + Math.random() * 2, 0.8 + Math.random() * 2, 0.8 + Math.random() * 0.9, 5 + Math.random() * 3)
          if (i % 4 === 0) smoke.smoke(e.x + Math.sin(a) * d, y + 0.4, e.z + Math.cos(a) * d, Math.sin(a) * 1.4, 1.5, Math.cos(a) * 1.4, 1.5, 28, 0.1)
        }
        air.shocks.ground(SHOCK_FIRE, e.x, e.z, 3.4, 1, 0.5)
        air.shocks.light(SHOCK_FIRE, e.x, e.z, 5, 1.2, 0.6)
      } else {
        air.spiral(e.x, e.z)
        air.burst(e.x, e.z, 5, 14, 12, 14)
      }
      return
    }
    if (e.kind === 'twister') return void blast('air', e.x, g + 0.05, e.z, 1.3)
    if (e.kind === 'stream' && e.n === STREAM_N.lightning) {
      fire.flash(e.x, y, e.z, 30, 18, BOLTLIGHT)
      this.arcs.corona(e.x, y, e.z, 1.1)
      air.shocks.facing(SHOCK_SPARK, e.x + sin * 0.4, y, e.z + cos * 0.4, e.yaw, 1.3, 1, 0.25)
      return
    }
    if (hot) {
      fire.flash(e.x, y, e.z, 4 + 5 * e.size, 8)
      for (let i = this.many(10 * e.size + 4); i > 0; i--) fx.jet(e.x, y, e.z, sin * (5 + Math.random() * 6) + rand(1.6), rand(1.4), cos * (5 + Math.random() * 6) + rand(1.6), 0.3, 7)
      air.shocks.facing(SHOCK_FIRE, e.x + sin * 0.3, y, e.z + cos * 0.3, e.yaw, 0.6 + 0.5 * e.size, 0.6, 0.2)
      air.shocks.light(SHOCK_FIRE, e.x + sin, e.z + cos, 2.6, 0.7, 0.3)
    } else {
      air.ripple(e.x, y, e.z, 'gust', 0.7 + e.size * 0.5)
      for (let i = fire.plumes.count(6 + 6 * e.size); i > 0; i--) {
        const v = 7 + Math.random() * 9
        fire.plumes.wisp(e.x + rand(0.4), y + rand(0.4), e.z + rand(0.4), sin * v + rand(2.4), rand(1.4), cos * v + rand(2.4), 0.3 + Math.random() * 0.25, 0.4 + 0.3 * e.size, g, 4.5, 0xeaf1f3, 0.6)
      }
      // the air is pressed together in front of the hands: rings that open one after the other along the way it goes
      for (let i = 0; i < 3; i++) air.shocks.facing(SHOCK_AIR, e.x + sin * (0.5 + i * 0.7), y, e.z + cos * (0.5 + i * 0.7), e.yaw, (0.8 + 0.8 * e.size) * (1 - i * 0.16), 1 - i * 0.2, 0.3, i * 0.05)
      for (let i = this.many(4 + 5 * e.size); i > 0; i--) air.leaf(e.x + rand(0.5), y + rand(0.5), e.z + rand(0.5), sin * 8 + rand(2), 1, cos * 8 + rand(2))
    }
  }

  /** What a move of lightning shows instead of flames; false: the same as fire. */
  private spark(e: BendFx, g: number, y: number, sin: number, cos: number): boolean {
    const { fire, air } = this.kit
    const burst = (x: number, h: number, z: number, n: number, power = 24): void => {
      this.sparks(x, h, z, this.many(n), g)
      fire.flash(x, h, z, power, 15, BOLTLIGHT)
      air.shocks.light(SHOCK_SPARK, x, z, 2 + power * 0.1, 0.9, 0.3)
    }
    if (e.type === 'launch' && e.kind === 'updraft') {
      // down out of the sky, and out over the ground
      for (let i = 0; i < 3; i++) this.arcs.strike(e.x + rand(i ? 3 : 1), g + 13, e.z + rand(i ? 3 : 1), e.x + (i ? rand(0.8) : 0), g, e.z + (i ? rand(0.8) : 0), { thick: i ? 0.03 : 0.085, branches: i ? 3 : 8, life: i ? 0.3 : 0.44, micro: i ? 0 : 3 })
      this.arcs.crackle(e.x, e.z, 3.2, 8, 0.7)
      this.arcs.corona(e.x, g + 0.5, e.z, 2.4, 0.32)
      air.shocks.ground(SHOCK_SPARK, e.x, e.z, 3.6, 1, 0.45)
      fire.scorchAt(e.x, e.z, 1.5)
      for (let i = this.many(6); i > 0; i--) this.kit.smoke.smoke(e.x + rand(0.6), g + 0.3, e.z + rand(0.6), rand(0.5), 1 + Math.random(), rand(0.5), 1.2, 20, 0.35)
      burst(e.x, g + 0.4, e.z, 40, 40)
      return true
    }
    if (e.type === 'swing') {
      const bx = e.x - sin * e.size * 0.5, bz = e.z - cos * e.size * 0.5
      for (let i = -2; i <= 2; i++) {
        const a = e.yaw + i * 0.5
        this.arcs.strike(bx + sin * 0.6, y, bz + cos * 0.6, bx + Math.sin(a) * e.size, y + rand(0.4), bz + Math.cos(a) * e.size, { thick: i ? 0.026 : 0.042, branches: i ? 2 : 4, life: 0.3, stray: 1.3, micro: i ? 0 : 2 })
      }
      this.arcs.corona(bx + sin * 0.7, y, bz + cos * 0.7, 0.9)
      burst(e.x, y, e.z, 20)
      return true
    }
    if (e.type === 'slam') {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + e.yaw
        this.arcs.strike(e.x + Math.sin(a) * 0.3, g + 0.7, e.z + Math.cos(a) * 0.3, e.x + Math.sin(a) * e.size, g + 0.1, e.z + Math.cos(a) * e.size, { thick: 0.034, branches: 3, life: 0.34, stray: 1.4, micro: 1 })
      }
      this.arcs.crackle(e.x, e.z, e.size * 1.15, 8, 0.7)
      this.arcs.corona(e.x, g + 0.5, e.z, 1.5, 0.28)
      air.shocks.ground(SHOCK_SPARK, e.x, e.z, e.size * 1.15, 1, 0.42)
      fire.scorchAt(e.x, e.z, 1.1)
      burst(e.x, g + 0.5, e.z, 34, 32)
      return true
    }
    if (e.type === 'hit') {
      for (let i = 0; i < 4; i++) this.arcs.strike(e.x + rand(0.3), y + rand(0.5), e.z + rand(0.3), e.x + rand(0.9), y + rand(1), e.z + rand(0.9), { thick: 0.018, branches: 1, life: 0.3, stray: 2, micro: 1 })
      this.arcs.crackle(e.x, e.z, 1.7, 5, 0.6)
      this.arcs.corona(e.x, y, e.z, 1.1)
      burst(e.x, y, e.z, 18)
      return true
    }
    if (e.type === 'block' || e.type === 'break') {
      this.arcs.corona(e.x, y, e.z, 0.8)
      burst(e.x, y, e.z, 12)
      return true
    }
    return false
  }

  private sparks(x: number, y: number, z: number, n: number, g: number): void {
    for (let i = n; i > 0; i--) this.kit.fx.spark(x, y, z, rand(7), 1 + Math.random() * 5, rand(7), g, SPARK_HEX[i % 3])
  }

  /** The ground answers a landing or a sweep. */
  private ground(x: number, g: number, z: number, hot: boolean, r: number): void {
    const { fx, smoke, fire, air } = this.kit
    if (!hot) {
      air.ripple(x, g + 0.25, z, r > 1.5 ? 'slam' : 'gust', Math.min(1.3, 0.35 * r + 0.3))
      air.shocks.ground(SHOCK_AIR, x, z, 1 + r * 1.35, Math.min(1, 0.55 + r * 0.25), 0.42)
      if (r > 1.2) air.shocks.ground(SHOCK_AIR, x, z, 1 + r * 1.7, 0.6, 0.55, 0.09)
      for (let i = fire.plumes.count(5 + 7 * r); i > 0; i--) {
        const a = Math.random() * TAU, v = 3 + r * (1.5 + Math.random() * 1.8)
        if (i % 2) fire.plumes.wisp(x + Math.sin(a) * 0.4, g + 0.3 + Math.random() * 0.4, z + Math.cos(a) * 0.4, Math.sin(a) * v * 1.4, 0.5, Math.cos(a) * v * 1.4, 0.4 + Math.random() * 0.2, 0.5, g, 4, 0xe4e8e6, 0.55)
        else fire.plumes.smoke(x + Math.sin(a) * 0.4, g + 0.25, z + Math.cos(a) * 0.4, Math.sin(a) * v, 0.8, Math.cos(a) * v, 1 + Math.random() * 0.6, 0.9 + 0.5 * r, g, 0xc9b899, 0.36, 0.4)
      }
      for (let i = this.many(7 * r); i > 0; i--) {
        const a = Math.random() * TAU, d = r * (0.4 + Math.random() * 0.6)
        smoke.swirl(i % 3 ? 'grit' : 'dust', x + Math.sin(a) * d, g + 0.1 + Math.random() * 0.4, z + Math.cos(a) * d, x, z, 3 + Math.random() * 4, 1.5 + Math.random() * 2, 0.8 + Math.random() * 1.8, 0.6 + Math.random() * 0.6, i % 3 ? 4 + Math.random() * 4 : 20, i % 3 ? 0x7d6d5a : 0xb8ab94)
      }
      air.burst(x, z, 2 + r * 1.4, this.many(4 + 5 * r), this.many(2 + 3 * r), this.many(3 + 4 * r))
      return
    }
    if (r > 1.2) fire.ring(x, z, g, 'ground', r)
    for (let i = fire.plumes.count(4 + 7 * r); i > 0; i--) {
      const a = Math.random() * TAU, v = r * (1.8 + Math.random() * 1.6)
      fire.plumes.flame(x + Math.sin(a) * 0.3 * r, g + 0.2, z + Math.cos(a) * 0.3 * r, Math.sin(a) * v, 0.6 + Math.random() * 0.9, Math.cos(a) * v, 0.38 + Math.random() * 0.25, 0.55 + 0.35 * r, g, 1.6, 4)
    }
    for (let i = this.many(8 + 9 * r); i > 0; i--) {
      const a = Math.random() * TAU
      const v = r * (1.6 + Math.random() * 1.6)
      fx.flame(x + Math.sin(a) * 0.3 * r, g + 0.1, z + Math.cos(a) * 0.3 * r, Math.sin(a) * v, 0.8 + Math.random(), Math.cos(a) * v, 0.45, 8)
    }
    if (r > 1.2) {
      fire.flash(x, g + 0.8, z, 9 + r * 4, 11)
      air.shocks.light(SHOCK_FIRE, x, z, 1.5 + r * 1.5, 1, 0.5)
    }
  }

  private pop(x: number, y: number, z: number, hot: boolean, k: number): void {
    const { fx, smoke, fire, air } = this.kit
    const g = surfaceAt(x, z)
    if (hot) {
      fire.plumes.glow(x, y, z, 0.24, 2.6 * k, 0xffb060, 0.7)
      for (let i = fire.plumes.count(7 * k); i > 0; i--) fire.plumes.flame(x + rand(0.2), y + rand(0.2), z + rand(0.2), rand(3.4 * k), 0.4 + Math.random() * 2.6, rand(3.4 * k), 0.34 + Math.random() * 0.22, (0.75 + Math.random() * 0.5) * k, g, 1.5, 3)
    } else this.flare({ shape: BALL, el: 1, x, y, z, yaw: Math.random() * TAU, roll: 0, from: 0.35 * k, to: 1.05 * k, life: 0.24, sweep: 0 })
    for (let i = this.many(9 * k + 3); i > 0; i--) {
      if (hot) {
        fx.flame(x, y, z, rand(3.4), 0.6 + rand(2.4), rand(3.4), 0.42, 9 * Math.min(1.4, k))
        if (i % 2) fx.spark(x, y, z, rand(5), 2 + Math.random() * 3, rand(5), g)
      } else smoke.mist(x, y, z, rand(4), rand(2.4), rand(4), 0.4, 12)
    }
    if (hot) {
      fire.flash(x, y, z, 11 * k, 9)
      if (y - g < 2.5) air.shocks.light(SHOCK_FIRE, x, z, 1.6 + k * 1.6, 0.8, 0.35)
      for (let i = this.many(4 * k); i > 0; i--) fx.swirl('ember', x + rand(0.4), y + rand(0.4), z + rand(0.4), x, z, rand(5), 1.2 + Math.random() * 1.6, 1 + Math.random() * 1.6, 0.6 + Math.random() * 0.6, 4.5 + Math.random() * 3)
      for (let i = this.many(1.5 * k); i > 0; i--) smoke.smoke(x + rand(0.3), y + 0.2, z + rand(0.3), rand(0.7), 1.2, rand(0.7), 0.9 + Math.random() * 0.4, 17 * Math.min(1.5, k), 0.16)
    } else {
      air.ripple(x, y, z, 'gust', 0.6 * k)
      const back = Math.random() * TAU
      air.shocks.facing(SHOCK_AIR, x, y, z, back, 1.3 * k, 0.9, 0.3)
      air.shocks.facing(SHOCK_AIR, x, y, z, back + 1.57, 1.1 * k, 0.7, 0.34)
    }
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
      const gone = u ** (f.el ? 1.4 : 1.7)
      if (f.el || f.shape === CRESCENT) this.shapes[f.shape].add(m, f.el, 1, f.seed, 1, 1, 0, gone)
      else this.fireball(f.x, f.y, f.z, f.yaw, size, 1, f.seed, gone)
    }
    this.arcs.update(dt)
    for (const s of this.shapes) s.end()
    this.drawn = live
    if (this.owed.size > 80) this.owed.clear()
  }

  private at(x: number, y: number, z: number, yaw: number, pitch: number, roll: number, sx: number, sy: number, sz: number): THREE.Matrix4 {
    return this.m.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(pitch, yaw, roll)), this.s.set(sx, sy, sz))
  }

  /** Whether something that happens so many times a second happens in this tick. */
  private due2(t: BendThing, dt: number, rate: number): boolean {
    const n = Math.floor(t.pt * rate * (0.5 + this.share * 0.5))
    return n !== Math.floor((t.pt - dt) * rate * (0.5 + this.share * 0.5))
  }

  /** A ball of flame, skin to heart, drawn out behind it `tail` times its length (1: round). */
  private fireball(x: number, y: number, z: number, yaw: number, r: number, tail: number, seed: number, spent: number): void {
    const s = Math.sin(yaw), c = Math.cos(yaw)
    for (let i = 0; i < 3; i++) {
      if (i === 1 && this.layers < 3) continue
      const k = [1.35, 1, 0.62][i] * r
      const ahead = [0, 0.06, 0.16][i] * r * (tail > 1 ? 1 : 0)
      this.shapes[BALL].add(this.at(x + s * ahead, y, z + c * ahead, yaw, 0, 0, k, k, k), 0, 1, seed + i * 5.3, 1, 1 + (tail - 1) * [1, 0.72, 0.4][i], 0, Math.min(1, spent * [0.85, 1, 1.25][i]), i - 1)
    }
  }

  /** How many particles a thing gives off in this tick at so many a second. */
  private due(t: BendThing, dt: number, rate: number, what = 0): number {
    const key = t.id + what * 0.25
    const n = (this.owed.get(key) ?? 0) + rate * this.share * dt
    this.owed.set(key, n % 1)
    return Math.min(24, Math.floor(n))
  }

  private bolt(t: BendThing, g: number, gone: number, dt: number): void {
    if (gone > 0) return // (its last flash is a flare)
    const { fx, smoke, air, fire } = this.kit
    const y = g + t.y
    const hot = t.el === 'fire'
    const sharp = t.move === 'air-blade' || t.move === 'air-crescent' || t.move === 'fire-whip' || t.move === 'fire-arc' || t.move === 'air-volley' || (t.move === 'fire-ball' && t.y < 0.8)
    const seed = t.id * 1.7
    if (sharp) {
      const size = t.r * (hot ? 2.1 : 2.1)
      const roll = t.move === 'fire-ball' ? 0 : t.id % 2 ? 0.7 : -0.7
      const put = (back: number, turn: number, k: number, wide: number, more: number, heat: number): void => {
        const b = size * back
        this.shapes[CRESCENT].add(this.at(t.x - Math.sin(t.yaw) * b, y, t.z - Math.cos(t.yaw) * b, t.yaw, 0, roll + turn, size * wide, size, size), hot ? 0 : 1, k, seed + more, 1, 1, 0, 0, heat)
      }
      if (hot) {
        put(0.95, 0.12, 0.75, 0.94, 9, -1)
        put(0.7, 0, 1, 1, 0, 1)
        fire.carry(t as unknown as { light?: number }, t.x, y, t.z)
        air.shocks.hold(SHOCK_FIRE, t.x, t.z, 1.6 + t.r, 0.5)
      } else {
        // the blade itself and the two places it has just been
        put(1.35, 0.16, 0.34, 0.86, 17, 0)
        put(1.0, 0.08, 0.6, 0.94, 9, 0)
        put(0.7, 0, 1.25, 1, 0, 1)
        air.pocket(t.x, y, t.z, t.r * 1.1, 0.7)
        for (let i = this.due(t, dt, 34, 1); i > 0; i--) {
          const o = rand(size * 0.9)
          fire.plumes.wisp(t.x + Math.cos(t.yaw) * o * 0.8, y - o * Math.sin(roll) * 0.8, t.z - Math.sin(t.yaw) * o * 0.8, t.vx * 0.36, rand(0.5), t.vz * 0.36, 0.28 + Math.random() * 0.2, 0.28 + Math.random() * 0.25, g, 5, 0xeaf1f3, 0.55)
        }
      }
    } else if (hot) {
      this.fireball(t.x, y, t.z, t.yaw, t.r * 0.95, 1.7, seed, 0)
      fire.heat(t.x, y - 0.5, t.z, t.r + 0.4, 1.6)
      // the fire it leaves hanging behind it, still going its way
      for (let i = this.due(t, dt, 42, 1); i > 0; i--)
        fire.plumes.flame(t.x + rand(t.r * 0.35), y + rand(t.r * 0.3), t.z + rand(t.r * 0.35), t.vx * 0.34, 0.5 + Math.random(), t.vz * 0.34, 0.34 + Math.random() * 0.22, t.r * (1.5 + Math.random() * 0.7), g, 1.7, 2.5)
      fire.carry(t as unknown as { light?: number }, t.x, y, t.z, 1.7)
      air.shocks.hold(SHOCK_FIRE, t.x, t.z, 2 + t.r * 1.6, 0.75)
      if (this.due2(t, dt, 26)) {
        fx.swirl('ember', t.x + rand(t.r), y + rand(t.r), t.z + rand(t.r), t.x, t.z, rand(7), 0.8, 0.5 + Math.random(), 0.6 + Math.random() * 0.5, 4.5 + Math.random() * 3)
        smoke.smoke(t.x - Math.sin(t.yaw) * t.r * 2.4, y + 0.1, t.z - Math.cos(t.yaw) * t.r * 2.4, t.vx * 0.12, 0.7, t.vz * 0.12, 0.7, 16 + t.r * 16, 0.6)
      }
    } else {
      const r = t.r
      for (let i = 0; i < 2; i++) this.shapes[BALL].add(this.at(t.x, y, t.z, t.yaw + i * 1.3, i * 0.6, 0, r * (1 - i * 0.25), r * (1 - i * 0.25), r * 0.7), 1, 1.1, seed + i * 11)
      this.shapes[TUBE].add(this.at(t.x - Math.sin(t.yaw) * 2.6, y, t.z - Math.cos(t.yaw) * 2.6, t.yaw, 0, 0, 1, 1, 2.8), 1, 0.9, seed, r * 0.25, r * 1.05, 7)
      this.shapes[TUBE].add(this.at(t.x - Math.sin(t.yaw) * 1.7, y, t.z - Math.cos(t.yaw) * 1.7, t.yaw, 0, 2, 1, 1, 1.9), 1, 0.7, seed + 6, r * 0.5, r * 1.35, -6)
      // the wake it leaves: rags of air that keep going its way
      for (let i = this.due(t, dt, 44, 1); i > 0; i--) {
        const w = Math.random() * TAU, o = r * (0.5 + Math.random() * 0.6)
        fire.plumes.wisp(t.x + Math.cos(t.yaw) * Math.sin(w) * o, y + Math.cos(w) * o, t.z - Math.sin(t.yaw) * Math.sin(w) * o, t.vx * 0.42 + Math.cos(t.yaw) * Math.cos(w) * 1.6, -Math.sin(w) * 1.6, t.vz * 0.42 - Math.sin(t.yaw) * Math.cos(w) * 1.6, 0.34 + Math.random() * 0.24, r * (0.5 + Math.random() * 0.4), g, 4, 0xeaf1f3, 0.6)
      }
      if (this.due2(t, dt, 16)) fire.plumes.smoke(t.x, g + 0.25, t.z, t.vx * 0.2, 0.8, t.vz * 0.2, 1, 1.2 + r, g, 0xc9b899, 0.3, 0.4)
      // the front it pushes along, and rings it leaves behind
      if (this.due2(t, dt, 11)) air.shocks.facing(SHOCK_AIR, t.x, y, t.z, t.yaw, r * 1.7, 0.75, 0.34)
      air.pocket(t.x, y, t.z, r, 0.8)
    }
    for (let i = this.due(t, dt, hot ? 90 : 34); i > 0; i--) {
      const x = t.x + rand(t.r * 0.7), h = y + rand(t.r * 0.6), z = t.z + rand(t.r * 0.7)
      if (hot) fx.flame(x, h, z, t.vx * 0.18, 0.5 + rand(0.5), t.vz * 0.18, 0.35, 7 + t.r * 7, 0.12)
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
      if (gone > 0.6) return
      const big = t.r > 0.6
      this.arcs.hold(t.id, from.x, from.y, from.z, to.x, to.y, to.z, { thick: big ? 0.09 : 0.055, branches: big ? 9 : 6, micro: big ? 5 : 3 }, alpha)
      this.arcs.hold(t.id + 0.5, from.x, from.y, from.z, to.x, to.y, to.z, { thick: 0.022, branches: 3, stray: 1.9, micro: 0 }, alpha * 0.8)
      if (gone > 0) return
      if (this.due2(t, dt, 13)) {
        this.arcs.corona(to.x, to.y, to.z, big ? 1.6 : 1.1, 0.14)
        this.arcs.corona(from.x, from.y, from.z, 0.7, 0.12)
        this.arcs.crackle(to.x, to.z, big ? 2.6 : 1.7, 3, 0.35)
        // the light it throws comes and goes with it
        fire.flash(to.x, to.y, to.z, big ? 34 : 24, 15, BOLTLIGHT)
        fire.flash((from.x + to.x) / 2, to.y, (from.z + to.z) / 2, 18, 13, BOLTLIGHT)
        for (const u of [0.25, 0.6, 1]) air.shocks.light(SHOCK_SPARK, from.x + (to.x - from.x) * u, from.z + (to.z - from.z) * u, 2.4, 0.6, 0.16)
      }
      this.sparks(to.x, to.y, to.z, this.due(t, dt, 130), g)
      return
    }
    const hot = t.n === STREAM_N.breath
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z
    const len = Math.max(0.3, Math.hypot(dx, dy, dz))
    const yaw = Math.atan2(dx, dz)
    const pitch = -Math.asin(dy / len)
    const wide = t.r * (hot ? 1.35 : 1.15)
    for (let i = 0; i < 3; i++) {
      if (i === 1 && this.layers < 3) continue
      if (hot && i === 0) continue // (its torn outside is made of cards, below)
      const k = 1.08 - i * 0.3
      this.shapes[TUBE].add(this.at(from.x, from.y, from.z, yaw, pitch, i * 2, 1, 1, len * (1.22 - i * (hot ? 0.16 : 0.06))), hot ? 0 : 1, alpha, t.id + i * 7, 0.12 + 0.1 * k, wide * k, (hot ? 2.5 : 7) * (i % 2 ? -1 : 1), gone, hot ? i - 1 : 0)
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
      for (let i = this.due(t, dt, 64, 1); i > 0; i--) {
        const u = Math.random() * 0.25, w = (v * 0.62) / len
        fire.plumes.flame(from.x + dx * u, from.y + dy * u, from.z + dz * u, dx * w * 2.1 + rand(wide * 1.5), dy * w * 2.1 + rand(wide), dz * w * 2.1 + rand(wide * 1.5), 0.42 + Math.random() * 0.16, wide * (1 + Math.random() * 0.6), g, 2, 2.2)
      }
      fire.heat((from.x + to.x) / 2, from.y - 0.8, (from.z + to.z) / 2, len * 0.4, 2)
      fire.carry(t as unknown as { light?: number }, from.x + dx * 0.6, to.y, from.z + dz * 0.6, 2.4)
      for (const u of [0.3, 0.62, 0.95]) air.shocks.hold(SHOCK_FIRE, from.x + dx * u, from.z + dz * u, 1.6 + wide * 1.4 * u, 0.7)
      if (Math.random() < 0.5) fx.swirl('ember', to.x + rand(wide), to.y + rand(wide), to.z + rand(wide), to.x, to.z, rand(6), 1, 1 + Math.random(), 0.8, 5)
      if (Math.random() < 0.3) smoke.smoke(to.x + rand(0.6), to.y + 0.4, to.z + rand(0.6), rand(0.5), 1.6, rand(0.5), 1.2, 18, 0.25)
    } else {
      for (let i = this.due(t, dt, 56, 1); i > 0; i--) {
        const u = Math.random() * 0.7, w = (v * 0.8) / len, o = wide * (0.3 + 0.7 * u)
        fire.plumes.wisp(from.x + dx * u + rand(o), from.y + dy * u + rand(o), from.z + dz * u + rand(o), dx * w + rand(wide), dy * w + rand(wide * 0.6), dz * w + rand(wide), 0.36 + Math.random() * 0.2, 0.4 + wide * 0.4 * Math.random(), g, 5, 0xeaf1f3, 0.6)
        if (i % 3 === 0) fire.plumes.smoke(from.x + dx * u, g + 0.2, from.z + dz * u, dx * w * 0.4, 0.7, dz * w * 0.4, 0.9, 1.3, g, 0xc9b899, 0.32, 0.4)
      }
      if (this.due2(t, dt, 9)) air.shocks.facing(SHOCK_AIR, from.x + dx * 0.2, from.y, from.z + dz * 0.2, yaw, wide * 1.3, 0.8, 0.32)
      if (this.due2(t, dt, 7)) air.shocks.facing(SHOCK_AIR, from.x + dx * 0.75, from.y, from.z + dz * 0.75, yaw, wide * 1.9, 0.7, 0.36)
      for (const u of [0.35, 0.75]) air.pocket(from.x + dx * u, from.y, from.z + dz * u, wide * 0.8, 0.8)
    }
  }

  private wall(t: BendThing, gone: number, dt: number): void {
    const { fx, smoke, fire, air } = this.kit
    const hot = t.el === 'fire'
    const up = riseShare(t) * (1 - gone * 0.6)
    const sin = Math.sin(t.yaw), cos = Math.cos(t.yaw)
    const moving = t.vx * t.vx + t.vz * t.vz > 0
    const { plumes } = fire
    if (hot) {
      // tongues that keep coming up out of the ground along it, big ones at the back and low hot ones in front
      if (gone > 0) return
      for (let i = this.due(t, dt, 26 + 15 * t.half, 1); i > 0; i--) {
        const o = rand(t.half * 1.02), off = rand(0.3)
        const x = t.x + cos * o + sin * off, z = t.z - sin * o + cos * off, g = surfaceAt(x, z)
        const low = i % 3 === 0
        plumes.burning(x, g + 0.1, z, t.vx * 0.55, t.vz * 0.55, low ? 0.8 : 1.15, t.high * (low ? 0.55 : 1.1) * (0.4 + 0.6 * up), g)
      }
    } else {
      // two thin sheets of torn air, one behind the other
      for (let i = 0; i < 2; i++) {
        const off = i ? 0.3 : -0.3
        const x = t.x + sin * off, z = t.z + cos * off
        const wide = t.half * 1.12, high = t.high * up * (1.35 - i * 0.15)
        this.shapes[CURTAIN].add(this.at(x, surfaceAt(x, z) - 0.1, z, t.yaw, moving ? 0.22 : 0, 0, wide, high, 1), 1, 1 - gone * 0.5, t.id + i * 13, wide, high, 0, gone, i ? 1 : -1)
      }
    }
    if (gone > 0) return
    if (!hot) {
      // a storm that stands still: it runs along itself, and up
      const way = Math.sin(this.time * 2 + t.id) > 0 ? 1 : -1
      for (let i = this.due(t, dt, 20 + 8 * t.half, 1); i > 0; i--) {
        const o = rand(t.half) - way * 0.8, off = rand(0.35), h = Math.random()
        const x = t.x + cos * o + sin * off, z = t.z - sin * o + cos * off, y = surfaceAt(x, z)
        const v = 6 + Math.random() * 5
        plumes.wisp(x, y + 0.2 + h * t.high, z, cos * way * v + t.vx * 0.6, 0.8 + Math.random(), -sin * way * v + t.vz * 0.6, 0.4 + Math.random() * 0.3, 0.45 + Math.random() * 0.5, y, 4.5, h < 0.25 ? 0xcdbb9c : 0xeaf1f3, 0.6)
        if (h < 0.2) plumes.smoke(x, y + 0.2, z, cos * way * 4, 0.9, -sin * way * 4, 0.9, 1.3, y, 0xc9b899, 0.32, 0.5)
      }
      for (let i = this.due(t, dt, 90); i > 0; i--) {
        const o = rand(t.half)
        const x = t.x + cos * o, z = t.z - sin * o
        const y = surfaceAt(x, z) + Math.random() * t.high
        const vx = cos * way * 7 + t.vx * 0.5, vz = -sin * way * 7 + t.vz * 0.5
        if (i % 3) smoke.mist(x, y, z, vx, 1.2, vz, 0.42, 14)
        else if (i % 2) air.leaf(x, y, z, vx, 1.6, vz)
        else smoke.grit(x, surfaceAt(x, z) + 0.2, z, vx * 0.7, 2.5, vz * 0.7, surfaceAt(x, z))
      }
      if (this.due2(t, dt, 5)) air.shocks.ground(SHOCK_AIR, t.x + cos * rand(t.half * 0.7), t.z - sin * rand(t.half * 0.7), 1.7, 0.5, 0.5)
      for (const k of [-0.6, 0, 0.6]) air.pocket(t.x + cos * k * t.half, surfaceAt(t.x, t.z) + 1.3, t.z - sin * k * t.half, 0.8, 0.9)
      return
    }
    for (let i = this.due(t, dt, 60); i > 0; i--) {
      const o = rand(t.half)
      const x = t.x + cos * o, z = t.z - sin * o
      const g = surfaceAt(x, z)
      fx.flame(x, g + Math.random() * 0.7, z, rand(0.3) + t.vx * 0.3, 1.8 + Math.random() * 1.6, rand(0.3) + t.vz * 0.3, 0.55, 9, 0.2)
      if (i % 3 === 0) fx.swirl('ember', x + rand(0.3), g + 0.4 + Math.random() * 1.4, z + rand(0.3), x, z, 2 + Math.random() * 4, 0.5, 1.6 + Math.random() * 1.6, 0.9 + Math.random() * 0.8, 4.5 + Math.random() * 3.5)
      if (i % 6 === 0) plumes.smoke(x, g + t.high * 1.1, z, rand(0.4), 1.8, rand(0.4), 1.8, 1.5, g, 0x6a5d53, 0.36, 0.9)
    }
    fire.heat(t.x, surfaceAt(t.x, t.z) + 0.5, t.z, t.half, t.high)
    fire.carry(t as unknown as { light?: number }, t.x, surfaceAt(t.x, t.z) + 1.3, t.z, 2.6)
    for (const k of [-0.75, 0, 0.75]) air.shocks.hold(SHOCK_FIRE, t.x + cos * k * t.half, t.z - sin * k * t.half, 3, 0.7)
  }

  private whirl(t: BendThing, g: number, gone: number, dt: number): void {
    const hot = t.el === 'fire'
    const spark = SPARKS.has(t.move)
    const up = riseShare(t)
    const r = t.r * (0.7 + 0.3 * up) * (1 + gone * 0.7)
    const a = (spark ? 0.85 : hot ? 0.8 : 1) * up
    for (let i = 0; i < (spark ? 1 : 2); i++)
      this.shapes[TUBE].add(this.at(t.x, g + t.y - 0.05, t.z, 0, -Math.PI / 2, 0, 1, 1, t.high * up * (1 + i * 0.12)), spark ? 2 : hot ? 0 : 1, a, t.id + i * 9, r * (0.8 + i * 0.12), r * (1.05 + i * 0.12), i ? -6 : 8, gone, hot && !spark ? (i ? -1 : 0) : 0)
    if (gone > 0) return
    if (spark) {
      // arcs that jump from place to place on it
      if (this.due2(t, dt, 22)) {
        const w = Math.random() * TAU, v = w + 0.8 + Math.random() * 1.1
        const y = g + t.y + Math.random() * t.high, o = g + t.y + Math.random() * t.high
        this.arcs.strike(t.x + Math.sin(w) * r, y, t.z + Math.cos(w) * r, t.x + Math.sin(v) * r, o, t.z + Math.cos(v) * r, { thick: 0.022, branches: 2, life: 0.16, stray: 1.8, micro: 1 })
        this.sparks(t.x + Math.sin(w) * r, y, t.z + Math.cos(w) * r, this.many(2), g)
      }
      if (this.due2(t, dt, 7)) {
        this.arcs.crackle(t.x, t.z, r * 1.7, 3, 0.35)
        this.kit.fire.flash(t.x, g + 1.2, t.z, 13, 9, BOLTLIGHT)
        this.kit.air.shocks.light(SHOCK_SPARK, t.x, t.z, r * 2, 0.6, 0.2)
      }
      return
    }
    if (hot) {
      this.kit.fire.carry(t as unknown as { light?: number }, t.x, g + 1.2, t.z, 1.6)
      for (let i = this.due(t, dt, 44, 1); i > 0; i--) {
        const w = Math.random() * TAU
        this.kit.fire.plumes.flame(t.x + Math.sin(w) * r, g + t.y + Math.random() * t.high * 0.7, t.z + Math.cos(w) * r, Math.cos(w) * 7, 0.8 + Math.random() * 1.4, -Math.sin(w) * 7, 0.34 + Math.random() * 0.2, 0.7 + Math.random() * 0.4, g, 2, 2.5)
      }
      this.kit.air.shocks.hold(SHOCK_FIRE, t.x, t.z, r * 2.2, 0.7)
    } else {
      if (this.due2(t, dt, 5)) this.kit.air.shocks.ground(SHOCK_AIR, t.x, t.z, r * 2, 0.6, 0.45)
      for (let i = this.due(t, dt, 40, 1); i > 0; i--) {
        const h = Math.random()
        this.kit.fire.plumes.coil(t.x, g + t.y + 0.2 + h * t.high, t.z, r * (0.85 + Math.random() * 0.45), 7 + Math.random() * 3, 0.4, 0.42 + Math.random() * 0.25, 0.4 + Math.random() * 0.35, g, 1.8 + Math.random(), h < 0.25 ? 0xcdbb9c : 0xeaf1f3, 0.6, 0.3)
      }
    }
    for (let i = this.due(t, dt, hot ? 60 : 48); i > 0; i--) {
      const w = Math.random() * TAU
      const x = t.x + Math.sin(w) * r, z = t.z + Math.cos(w) * r
      const y = g + t.y + Math.random() * t.high
      if (hot && i % 3 === 0) this.kit.fx.swirl('ember', x, y, z, t.x, t.z, 5 + Math.random() * 3, 0.5, 0.8 + Math.random(), 0.7, 5)
      else if (hot) this.kit.fx.flame(x, y, z, Math.cos(w) * 5, 0.8, -Math.sin(w) * 5, 0.35, 8, 0.15)
      else if (i % 4 === 0) this.kit.smoke.swirl(i % 8 ? 'grit' : 'dust', x, g + 0.1 + Math.random() * 0.5, z, t.x, t.z, 6 + Math.random() * 3, 0.5, 1.5 + Math.random() * 1.5, 0.7, i % 8 ? 4 + Math.random() * 4 : 18, i % 8 ? 0x7d6d5a : 0xb8ab94)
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
      this.shapes[TUBE].add(this.at(t.x, g - 0.1, t.z, 0, -Math.PI / 2 + sway * 0.4, sway * 0.4, 1, 1, t.high * 1.25 * up), 1, 1, t.id + i * 5, t.r * 0.3 * k, t.r * 1.25 * k, 9 - i, gone, i < 2 ? -1 : 0)
    }
    if (gone > 0) return
    air.pocket(t.x, g + 1.4, t.z, t.r * 0.8, 1)
    // ribbons of torn air and dust wound round it, wider the higher, and what it drags up at its foot
    const { plumes } = this.kit.fire
    for (let i = this.due(t, dt, 46, 1); i > 0; i--) {
      const h = Math.random() ** 1.2
      const r = t.r * (0.34 + 0.95 * h) * (0.85 + Math.random() * 0.35)
      const low = h < 0.35
      plumes.coil(t.x + t.vx * 0.25, g + 0.25 + h * t.high * up, t.z + t.vz * 0.25, r, 7.5 - 2.5 * h, 1.6 + Math.random(), 0.55 + Math.random() * 0.35, 0.45 + 0.75 * h, g, 1.6 + Math.random() * 1.2, low ? 0xcdbb9c : i % 3 ? 0xe8eef0 : 0xd9cdb8, low ? 0.7 : 0.55, 0.15)
      if (low && i % 2) plumes.smoke(t.x + rand(t.r * 0.8), g + 0.3, t.z + rand(t.r * 0.8), rand(3) + t.vx, 1.6, rand(3) + t.vz, 0.9, 1.5, g, 0xc9b899, 0.34, 0.5)
    }
    if (this.due2(t, dt, 6)) air.shocks.ground(SHOCK_AIR, t.x, t.z, t.r * 2, 0.75, 0.45)
    for (let i = this.due(t, dt, 110); i > 0; i--) {
      const w = Math.random() * TAU
      const h = Math.random() ** 1.5
      const r = t.r * (0.35 + 0.8 * h)
      const x = t.x + Math.sin(w) * r, z = t.z + Math.cos(w) * r
      const vx = Math.cos(w) * 8 + t.vx, vz = -Math.sin(w) * 8 + t.vz
      if (i % 5 === 0) smoke.swirl('grit', x, g + 0.1 + h, z, t.x, t.z, 8 + Math.random() * 4, 0.7, 1.5 + Math.random() * 3, 0.9, 4 + Math.random() * 6, i % 2 ? 0x7d6d5a : 0x5d5145)
      else if (i % 4 === 0) air.leaf(x, g + h * t.high, z, vx, 2.5, vz)
      else if (h < 0.2) smoke.dust(x, g + 0.15, z, vx * 0.6, 1.4, vz * 0.6, 0.8, 17, 0xb8ab94)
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
