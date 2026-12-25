// The crisp part of a volley: the star and the tongue of fire at a cannon's mouth, and the shock front that runs out over
// the ground where its shell came down. One mesh, one program, one draw call, moved on the graphics card; premultiplied, so
// light glows and dust covers in the same mesh. No lights: the scene's light count never changes.
import * as THREE from 'three'
import { FACTION_COLORS, type FactionId } from '../../bases/core/index.ts'

export const SHAPE = { star: 0, tongue: 1, front: 2, wall: 3 } as const
export type Shape = keyof typeof SHAPE
/** Two for each shot and two for each burst: room for eight cannons at once, twice over. */
export const MOST = 48

/** By their number in the shader. */
const FRONTS: readonly FactionId[] = ['flame', 'tide', 'stone', 'gale']

/** What is hottest in it. */
const CORES: Readonly<Record<FactionId, number>> = { flame: 0xffe2a0, tide: 0xeafaff, stone: 0xf3ffd9, gale: 0xffffff }

const VERT = /* glsl */ `
  attribute vec4 iFrom; attribute vec4 iAxis; attribute vec4 iSize;
  uniform float uTime;
  varying vec2 vUv; varying vec2 vRound; varying float vAge; varying float vSeed; varying float vShape; varying float vPower;
  void main() {
    float age = (uTime - iFrom.w) / iSize.z;
    vUv = uv; vAge = age; vShape = iAxis.w; vPower = iSize.w;
    vSeed = fract(iFrom.w * 7.13 + iFrom.x * 1.7 + iFrom.z * 3.1);
    float turn = uv.x * 6.2831853;
    vRound = vec2(sin(turn), cos(turn));
    if (age < 0.0 || age >= 1.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
    vec3 at = iFrom.xyz;
    vec4 view;
    if (vShape < 0.5) {
      view = viewMatrix * vec4(at, 1.0);
      view.xy += (uv - 0.5) * 2.0 * iSize.x * (0.75 + 0.45 * sqrt(age));
    } else if (vShape < 1.5) {
      vec3 eye = normalize(cameraPosition - at);
      vec3 side = cross(iAxis.xyz, eye);
      side /= max(length(side), 0.15);
      at += iAxis.xyz * uv.x * iSize.x * (0.7 + 0.5 * age) + side * (uv.y - 0.5) * 2.0 * iSize.y;
      view = viewMatrix * vec4(at, 1.0);
    } else {
      // fast off the mark, then spent
      float reach = iSize.x * (1.0 - (1.0 - age) * (1.0 - age) * (1.0 - age));
      if (vShape < 2.5) at.xz += vRound * reach * mix(0.45, 1.0, uv.y);
      else {
        at.xz += vRound * (reach + uv.y * 0.35);
        at.y += uv.y * iSize.y * smoothstep(0.0, 0.12, age) * (1.0 - 0.6 * age);
      }
      view = viewMatrix * vec4(at, 1.0);
    }
    gl_Position = projectionMatrix * view;
  }`

const FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uCore; uniform vec3 uBody; uniform vec3 uDeep;
  varying vec2 vUv; varying vec2 vRound; varying float vAge; varying float vSeed; varying float vShape; varying float vPower;
  float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
  float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
  float band(float v, float at, float wide) { return 1.0 - smoothstep(0.0, wide, abs(v - at)); }
  void main() {
    // light that adds itself, its colour, and how much it covers
    float a = 0.0; float cover = 0.0; vec3 c = uBody;
    float left = clamp(1.0 - vAge, 0.0, 1.0);
    if (vShape < 0.5) {
      vec2 p = vUv * 2.0 - 1.0;
      float r = length(p);
      float t = atan(p.y, p.x) + vSeed * 6.28;
      float ray = 0.26 + 0.5 * pow(abs(cos(t * 2.5)), 9.0) + 0.24 * pow(abs(cos(t * 4.0 + 1.3)), 12.0);
      a = (1.0 - smoothstep(ray * 0.55, ray, r)) * left;
      c = mix(uBody * 1.5, uCore * 2.4, 1.0 - smoothstep(0.05, 0.4, r));
    } else if (vShape < 1.5) {
      float w = abs(vUv.y - 0.5) * 2.0;
      float lick = n(vec2(vUv.x * 5.0 - vAge * 6.0, vUv.y * 3.0 + vSeed * 30.0));
      float body = (0.3 + 0.7 * sqrt(vUv.x)) * (1.0 - vUv.x * vUv.x) * (0.65 + 0.7 * lick);
      a = (1.0 - smoothstep(body * 0.6, body, w)) * smoothstep(0.0, 0.04, vUv.x) * left;
      c = mix(uCore * 2.2, uBody * 1.6, smoothstep(0.05, 0.6, vUv.x + w * 0.3));
    } else {
      float v = vUv.y;
      float up = step(2.5, vShape);
      float w = n(vRound * 5.0 + vSeed * 40.0) * 0.6 + n(vRound * 13.0 + vSeed * 17.0 + vAge * 2.0) * 0.4;
      #if FACTION == 0
        // a front of flame: teeth that run ahead, embers behind
        float edge = 0.62 + 0.38 * w;
        float tooth = 1.0 - smoothstep(edge - 0.1, edge, v);
        a = mix(tooth * v * v, (1.0 - smoothstep(w * 0.5, w * 1.15, v)) * 0.9, up);
        c = mix(uBody, uCore * 1.5, mix(smoothstep(edge - 0.3, edge, v), 1.0 - v * 1.6, up) * left);
        cover = 0.25;
      #elif FACTION == 1
        // rings on water: a crest with foam, and a second one after it
        float foam = band(v, 0.93, 0.07);
        a = mix(foam + 0.65 * band(v, 0.68, 0.09) + 0.22 * v, (1.0 - smoothstep(0.35 + 0.4 * w, 0.6 + 0.4 * w, v)) * 0.75, up);
        c = mix(uBody, uCore, mix(foam * (0.5 + 0.5 * w), smoothstep(0.25, 0.7, v), up));
        cover = 0.6;
      #elif FACTION == 2
        // broken ground: blocks thrown up along the front, dust between them, the element's light in the cracks
        float block = smoothstep(0.42, 0.5, n(vRound * 8.0 + vSeed * 23.0));
        a = mix(smoothstep(0.35, 0.9, v) * (1.0 - smoothstep(0.95, 1.0, v)) * (0.6 + 0.4 * block), (1.0 - smoothstep(0.3 + 0.5 * w, 0.5 + 0.6 * w, v)) * (0.5 + 0.45 * block), up);
        c = mix(vec3(0.3, 0.26, 0.19), uBody * 1.7, mix(band(v, 0.88, 0.14), 1.0 - v, up) * (1.0 - 0.7 * block));
        cover = 0.85;
      #else
        // a gust: thin lines drawn round by it
        float turn = atan(vRound.x, vRound.y);
        float line = pow(0.5 + 0.5 * sin(turn * 14.0 + v * 9.0 - vAge * 10.0 + w * 3.0), 3.0);
        a = mix(v * v * (1.0 - smoothstep(0.94, 1.0, v)) * (0.25 + 0.75 * line), (1.0 - v) * (0.12 + 0.6 * line), up);
        c = mix(uBody, uCore, line);
        cover = 0.35;
      #endif
      a *= left * sqrt(left) * 0.95;
    }
    a = clamp(a, 0.0, 1.0) * vPower;
    if (a < 0.004) discard;
    gl_FragColor = vec4(max(mix(c, uDeep, 0.12), 0.0) * a, a * cover);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

export class Bursts {
  readonly mesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  private readonly from: THREE.InstancedBufferAttribute
  private readonly axis: THREE.InstancedBufferAttribute
  private readonly size: THREE.InstancedBufferAttribute
  private readonly uTime = { value: 0 }
  private next = 0
  private until = 0

  constructor(faction: FactionId) {
    const g = new THREE.PlaneGeometry(1, 1, 56, 2)
    const make = (): THREE.InstancedBufferAttribute => new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('iFrom', (this.from = make()))
    g.setAttribute('iAxis', (this.axis = make()))
    g.setAttribute('iSize', (this.size = make()))
    for (let i = 0; i < MOST; i++) this.rest(i)
    const { accent, main, dark } = FACTION_COLORS[faction]
    const mat = new THREE.ShaderMaterial({
      defines: { FACTION: FRONTS.indexOf(faction) },
      uniforms: { uTime: this.uTime, uCore: { value: new THREE.Color(CORES[faction]) }, uBody: { value: new THREE.Color(accent).lerp(new THREE.Color(main), 0.35) }, uDeep: { value: new THREE.Color(dark) } },
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
    })
    this.mesh = new THREE.InstancedMesh(g, mat, MOST)
    this.mesh.name = 'cannon-volley-bursts'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 5
    // (nothing is drawn, but its shader is made with the raid's first picture and not with the first shot)
    this.mesh.count = 0
  }

  private rest(i: number): void {
    this.from.setXYZW(i, 0, 0, 0, -1e4)
    this.size.setXYZW(i, 1, 1, 1, 0)
  }

  /** `long`: its radius, or the tongue's length. `wide`: the tongue's half width, or how high the wall stands. */
  add(shape: Shape, x: number, y: number, z: number, dx: number, dy: number, dz: number, long: number, wide: number, life: number, power: number): void {
    const i = this.next
    this.next = (i + 1) % MOST
    const now = this.uTime.value
    this.from.setXYZW(i, x, y, z, now)
    this.axis.setXYZW(i, dx, dy, dz, SHAPE[shape])
    this.size.setXYZW(i, long, wide, life, power)
    this.until = Math.max(this.until, now + life)
    this.from.needsUpdate = this.axis.needsUpdate = this.size.needsUpdate = true
  }

  update(dt: number): void {
    this.uTime.value += dt
    this.mesh.count = this.uTime.value < this.until ? MOST : 0
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.dispose()
  }
}
