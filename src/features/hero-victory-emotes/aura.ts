// The element round whoever has won: a few small lights and shapes that circle the body, embers, drops, stones or threads
// of air; round the loser fewer of them, sinking. One instanced quad, one material, one draw call (none while nobody shows
// anything). It adds no light, and is in the scene from the start so that nothing is compiled when a fight ends.
import * as THREE from 'three'
import { makeRng, type FactionId } from '../../bases/core/index.ts'

/** pieces a body, and bodies at once */
export const AURA = { each: 30, bodies: 2 } as const
const ORDER: readonly FactionId[] = ['flame', 'tide', 'stone', 'gale']

const VERTEX = /* glsl */ `
attribute vec4 aAt;   // the body's feet, and the seconds it has shown
attribute vec4 aSeed; // chance, chance, chance, place in the ring (0..1)
attribute vec2 aHow;  // faction, share (below 0: the loser's)
varying vec2 vUv;
varying vec3 vHow; // faction, alpha, chance
void main() {
  float f = aHow.x;
  float share = abs(aHow.y);
  float lost = aHow.y < 0.0 ? 1.0 : 0.0;
  float t = aAt.w;
  float turn = aSeed.w * 6.2832;
  vec3 p;
  vec2 size;
  float alpha = 1.0;
  float spin = 0.0;
  if (f < 0.5) { // embers climb in a helix, and go out on the way
    float u = fract(aSeed.x + t * (0.16 + 0.12 * aSeed.y));
    float a = turn + t * 0.9 + u * 2.4;
    float r = mix(0.72, 0.46, u) + 0.12 * sin(t * 2.1 + aSeed.z * 9.0);
    p = vec3(sin(a) * r, u * 2.2, cos(a) * r);
    size = vec2(0.014 + 0.016 * aSeed.z) * (1.0 - 0.5 * u);
    alpha = smoothstep(0.0, 0.12, u) * (1.0 - smoothstep(0.55, 1.0, u)) * (0.65 + 0.35 * sin(t * 17.0 + aSeed.y * 40.0));
  } else if (f < 1.5) { // drops in two tilted rings, one against the other
    float way = aSeed.w < 0.5 ? 1.0 : -1.0;
    float a = turn * 2.0 + t * 1.05 * way;
    float r = 0.7 + 0.05 * sin(t * 1.3 + aSeed.x * 6.0);
    p = vec3(sin(a) * r, 1.02 + way * 0.1 + cos(a + way * 0.6) * 0.34 * way + 0.05 * sin(t * 1.7 + aSeed.y * 6.0), cos(a) * r);
    size = vec2(0.016 + 0.022 * aSeed.z);
  } else if (f < 2.5) { // stones hang low, heavy and slow, each bobbing by itself
    float a = turn + t * 0.32;
    float r = 0.78 + 0.16 * aSeed.x;
    p = vec3(sin(a) * r, 0.24 + 0.78 * aSeed.y * aSeed.y + 0.045 * sin(t * 1.1 + aSeed.z * 6.3), cos(a) * r);
    p.y *= smoothstep(0.0, 0.7 + aSeed.x * 0.5, t);
    size = vec2(0.02 + 0.036 * aSeed.z * aSeed.z);
    spin = aSeed.x * 6.28 + t * (aSeed.y - 0.5) * 1.4;
  } else { // threads of air, fast, long along their way
    float a = turn + t * (2.0 + aSeed.y * 0.9);
    float r = 0.66 + 0.2 * aSeed.x;
    p = vec3(sin(a) * r, 0.3 + aSeed.z * 1.55 + 0.16 * sin(a + aSeed.x * 6.0), cos(a) * r);
    size = vec2(0.19 + 0.12 * aSeed.y, 0.009);
    alpha = 0.5 + 0.5 * sin(a * 1.0 + aSeed.x * 6.0);
  }
  if (lost > 0.5) { // it sinks, and lies low
    p.y = mix(p.y * 0.5, 0.05 + 0.12 * aSeed.y, smoothstep(0.5, 4.0, t));
    p.xz *= 1.0 + 0.25 * smoothstep(0.5, 4.0, t);
    alpha *= 0.6;
  }
  vec4 v = viewMatrix * vec4(aAt.xyz + p, 1.0);
  vec2 q = position.xy;
  if (f > 2.5) {
    // laid along the way it flies, as the camera sees it
    vec3 way = mat3(viewMatrix) * vec3(cos(atan(p.x, p.z)), 0.0, -sin(atan(p.x, p.z)));
    vec2 d = normalize(way.xy + vec2(1e-4, 0.0));
    float along = max(0.2, length(way.xy));
    v.xy += d * q.x * size.x * along + vec2(-d.y, d.x) * q.y * size.y;
  } else {
    float c = cos(spin), s = sin(spin);
    v.xy += vec2(q.x * c - q.y * s, q.x * s + q.y * c) * size;
  }
  vUv = q;
  vHow = vec3(f, share * alpha, aSeed.y);
  gl_Position = projectionMatrix * v;
}`

const FRAGMENT = /* glsl */ `
uniform vec3 uSun;
varying vec2 vUv;
varying vec3 vHow;
void main() {
  float r = length(vUv);
  vec3 c;
  float a = vHow.y;
  float cover; // how much it hides what is behind it: a light hides nothing
  if (vHow.x < 0.5) {
    c = mix(vec3(2.6, 0.62, 0.08), vec3(3.2, 2.0, 0.7), smoothstep(0.75, 0.0, r));
    a *= smoothstep(1.0, 0.1, r);
    cover = 0.25;
  } else if (vHow.x < 1.5) {
    float edge = smoothstep(0.35, 0.92, r);
    float glint = smoothstep(0.34, 0.0, length(vUv - vec2(-0.32, 0.38)));
    c = (mix(vec3(0.05, 0.24, 0.34), vec3(0.42, 0.78, 0.92), edge) + glint * 1.6) * uSun;
    a *= smoothstep(1.0, 0.86, r) * (0.55 + 0.45 * edge + glint);
    cover = 0.7;
  } else if (vHow.x < 2.5) {
    // a split stone: flat sides, each lit by itself
    float w = atan(vUv.y, vUv.x);
    float side = floor((w + vHow.z * 6.0) / 1.05);
    float rim = 0.8 + 0.17 * sin(side * 12.9 + vHow.z * 40.0);
    if (r > rim) discard;
    float lit = 0.42 + 0.5 * smoothstep(-0.7, 0.8, vUv.y + 0.25 * sin(side * 7.7 + vHow.z * 20.0));
    c = mix(vec3(0.27, 0.23, 0.18), vec3(0.36, 0.33, 0.29), fract(vHow.z * 7.0)) * lit * uSun;
    cover = 1.0;
  } else {
    c = vec3(0.78, 0.92, 0.88) * uSun;
    a *= smoothstep(1.0, 0.0, abs(vUv.x)) * smoothstep(1.0, 0.2, abs(vUv.y)) * 0.42;
    cover = 0.5;
  }
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * cover);
}`

/** One picture's worth of it: made with a scene, filled anew each frame, taken away with `dispose`. */
export class Aura {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly at: THREE.InstancedBufferAttribute
  private readonly how: THREE.InstancedBufferAttribute
  private readonly each: number
  private bodies = 0

  constructor(scene: THREE.Object3D, share = 1) {
    this.each = Math.max(8, Math.round(AURA.each * share))
    const count = this.each * AURA.bodies
    const g = new THREE.PlaneGeometry(2, 2)
    const seed = new Float32Array(count * 4)
    const rng = makeRng(0x7a11)
    for (let i = 0; i < count; i++) seed.set([rng(), rng(), rng(), ((i % this.each) + 0.6 * rng()) / this.each], i * 4)
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage)
    this.how = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2).setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4))
    g.setAttribute('aAt', this.at)
    g.setAttribute('aHow', this.how)
    const material = new THREE.ShaderMaterial({
      name: 'eb-victory-aura', vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { uSun: { value: new THREE.Color(1, 1, 1) } },
      transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    })
    this.mesh = new THREE.InstancedMesh(g, material, count)
    this.mesh.name = 'victory-aura'
    this.mesh.frustumCulled = false
    this.mesh.castShadow = this.mesh.receiveShadow = false
    this.mesh.count = 0
    this.mesh.renderOrder = 6
    scene.add(this.mesh)
  }

  begin(): void {
    this.bodies = 0
  }

  /** Round feet at (x, y, z), `t` seconds in; `share` 0..1. */
  add(faction: FactionId, x: number, y: number, z: number, t: number, share: number, lost: boolean): void {
    if (share < 0.01 || this.bodies >= AURA.bodies) return
    const from = this.bodies++ * this.each
    const f = ORDER.indexOf(faction)
    for (let i = from; i < from + this.each; i++) {
      this.at.setXYZW(i, x, y, z, t)
      // (the loser has every third piece)
      this.how.setXY(i, f, lost ? (i % 3 ? 0 : -share) : share)
    }
  }

  end(): void {
    this.mesh.count = this.bodies * this.each
    if (!this.bodies) return
    this.at.needsUpdate = this.how.needsUpdate = true
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.dispose()
  }
}
