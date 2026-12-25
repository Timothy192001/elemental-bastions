// The flourish of a chain: ribbons of the element that wind up round whoever was struck, and rings that run out over the
// ground. All of them are one curved strip in one `InstancedMesh` with one shader: one draw while something burns, none
// otherwise. A band is written once, when its link lands; from there the card moves it.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { LOOK, type Band } from './rules.ts'

const KIND: Readonly<Record<FactionId, number>> = { flame: 0, tide: 1, stone: 2, gale: 3 }
/** steps along the strip */
const STEPS = 40

const VERT = /* glsl */ `
  attribute vec4 aAt;   // xyz, when it begins (s)
  attribute vec4 aChainBand; // radius, arc, rise, width
  attribute vec4 aLook; // element, where it begins (rad), life (s), 1 = a ring
  uniform float uTime;
  uniform float uGlow;
  varying vec2 vAt;
  varying vec4 vLook; // element, how far through its life, ring, brightness
  void main() {
    float t = (uTime - aAt.w) / max(aLook.z, 1e-3);
    vAt = position.xy;
    vLook = vec4(aLook.x, t, aLook.w, uGlow);
    if (t <= 0.0 || t >= 1.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
    float out1 = 1.0 - pow(1.0 - t, 3.0);
    float ring = aLook.w;
    float a = aLook.y + position.x * aChainBand.y + (1.0 - ring) * out1 * 3.4;
    float taper = mix(pow(max(sin(position.x * 3.14159), 0.0), 0.7), 1.0, ring);
    float r = aChainBand.x * mix(0.35, 1.0, out1) * (1.0 - (1.0 - ring) * 0.25 * position.x) + ring * position.y * aChainBand.w * (1.0 + t);
    float y = mix(0.25 + aChainBand.z * (out1 * 0.55 + position.x * 0.45) + position.y * aChainBand.w * taper, 0.14, ring);
    vec3 at = aAt.xyz + vec3(sin(a) * r, y, cos(a) * r);
    gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
  }
`

const FRAG = /* glsl */ `
  varying vec2 vAt;
  varying vec4 vLook;
  float hash(float n) { return fract(sin(n * 91.345) * 47453.5453); }
  float wave(float x) { float i = floor(x); float f = fract(x); return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f)); }
  void main() {
    float t = vLook.y;
    float u = vAt.x * mix(1.0, 3.0, vLook.z);
    float edge = 1.0 - abs(vAt.y);
    float a;
    float cover = 0.0;
    vec3 c;
    if (vLook.x < 0.5) {
      // flame: torn tongues round a white-hot thread
      float lick = wave(u * 13.0 - t * 9.0) * 0.6 + wave(u * 31.0 + t * 14.0) * 0.3;
      a = smoothstep(lick, lick + 0.35, edge);
      c = mix(vec3(1.3, 0.12, 0.01), vec3(2.0, 0.72, 0.1), smoothstep(0.35, 0.95, edge));
    } else if (vLook.x < 1.5) {
      // tide: a smooth body with a line of foam along one side
      float crest = 0.12 * sin(u * 26.0 - t * 12.0);
      a = smoothstep(0.0, 0.3, edge) * 0.75;
      float foam = smoothstep(0.16, 0.0, abs(vAt.y - 0.55 - crest)) * (0.55 + 0.45 * wave(u * 60.0));
      c = mix(vec3(0.05, 0.42, 0.85), vec3(1.0, 1.55, 1.7), foam);
      cover = 0.35 + 0.3 * foam;
      a = max(a, foam);
    } else if (vLook.x < 2.5) {
      // stone: split plates with a glow in the gaps between them
      float n = u * 11.0;
      float plate = hash(floor(n) + 3.0);
      float gap = smoothstep(0.0, 0.12, min(fract(n), 1.0 - fract(n)));
      float body = step(0.25 + 0.4 * plate, edge + 0.45);
      a = body * mix(0.8, 1.0, gap);
      c = mix(vec3(1.4, 0.5, 0.08), vec3(0.17, 0.11, 0.06) * (0.7 + 0.6 * plate), gap * smoothstep(0.0, 0.3, edge));
      cover = 0.9 * gap;
    } else {
      // gale: threads of torn air
      float lines = wave(vAt.y * 5.0 + 7.0 + 0.6 * sin(u * 5.0 + t * 4.0)) * wave(u * 7.0 - t * 10.0 + floor(vAt.y * 4.0) * 5.0);
      a = smoothstep(0.12, 0.5, lines) * smoothstep(0.0, 0.25, edge);
      c = mix(vec3(0.5, 1.05, 0.85), vec3(1.5, 1.8, 1.6), lines);
    }
    a *= smoothstep(0.0, 0.08, t) * (1.0 - t) * (1.0 - t * 0.4) * vLook.w;
    if (a < 0.004) discard;
    gl_FragColor = vec4(c * a, a * cover);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

function strip(): THREE.BufferGeometry {
  const at = new Float32Array((STEPS + 1) * 6)
  const index: number[] = []
  for (let i = 0; i <= STEPS; i++) {
    at[i * 6] = at[i * 6 + 3] = i / STEPS
    at[i * 6 + 1] = -1
    at[i * 6 + 4] = 1
    if (i < STEPS) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(at, 3))
  g.setIndex(index)
  return g
}

export class FlourishMesh {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly at = new THREE.InstancedBufferAttribute(new Float32Array(LOOK.slots * 4), 4).setUsage(THREE.DynamicDrawUsage)
  private readonly form = new THREE.InstancedBufferAttribute(new Float32Array(LOOK.slots * 4), 4).setUsage(THREE.DynamicDrawUsage)
  private readonly look = new THREE.InstancedBufferAttribute(new Float32Array(LOOK.slots * 4), 4).setUsage(THREE.DynamicDrawUsage)
  private readonly kind: number
  private next = 0
  private until = 0
  private time = 0

  /** In the scene from the start of the fight, so that its one program is made then and not at the first link. */
  constructor(faction: FactionId, scene: THREE.Object3D) {
    this.kind = KIND[faction]
    const g = strip()
    g.setAttribute('aAt', this.at)
    g.setAttribute('aChainBand', this.form)
    g.setAttribute('aLook', this.look)
    const m = new THREE.ShaderMaterial({
      name: 'combo-chain-flourish',
      uniforms: { uTime: { value: 0 }, uGlow: { value: 1 } },
      vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide,
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    })
    this.mesh = new THREE.InstancedMesh(g, m, LOOK.slots)
    this.mesh.name = 'elemental-combo-chains'
    this.mesh.count = 0
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 2
    scene.add(this.mesh)
  }

  /** Reduce motion: dimmer. */
  set calm(on: boolean) {
    this.mesh.material.uniforms.uGlow.value = on ? 0.5 : 1
  }

  /** A band round (x, y, z), `size` times as large as it says. */
  put(b: Band, x: number, y: number, z: number, size: number): void {
    const i = this.next
    this.next = (i + 1) % LOOK.slots
    const from = this.time + b.wait
    this.at.setXYZW(i, x, y, z, from)
    this.form.setXYZW(i, b.radius * size, b.arc, b.rise * size, b.width * size)
    this.look.setXYZW(i, this.kind, b.turn, b.life, b.ring ? 1 : 0)
    this.until = Math.max(this.until, from + b.life)
    this.at.needsUpdate = this.form.needsUpdate = this.look.needsUpdate = true
    this.mesh.count = LOOK.slots
  }

  update(dt: number): void {
    if (!this.mesh.count) return
    this.time += dt
    this.mesh.material.uniforms.uTime.value = this.time
    if (this.time < this.until) return
    // (all of it is over: the clock starts anew, so it never grows too large for a phone's floats)
    this.mesh.count = 0
    this.time = this.until = 0
    this.look.array.fill(0)
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.dispose()
  }
}
