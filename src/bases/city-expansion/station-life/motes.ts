// Sparks, smoke, flames, spray, dust and wind of all three stations: one pool, one draw call. A mote is written once when
// it is let go and moves by itself on the graphics card, so a paused station costs nothing.
import { BufferAttribute, CustomBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, UniformsLib, UniformsUtils } from 'three'

export const MOTE = { smoke: 0, spark: 1, flame: 2, drop: 3, wind: 4, chip: 5, glow: 6 } as const
export type MoteKind = keyof typeof MOTE

export interface Mote {
  kind: MoteKind
  x: number; y: number; z: number
  vx: number; vy: number; vz: number
  life: number
  size: number
  color: number
  /** Downward pull (m/s²); less than 0 rises. */
  pull?: number
  /** How fast the air stops it (1/s). */
  drag?: number
  /** Where it lands. */
  floor?: number
  /** How long it has been under way already (s). */
  age?: number
}

const ROOM = 720
const PER = 16

const VERT = /* glsl */ `
#include <common>
#include <lights_pars_begin>
uniform float uNow;
attribute vec4 iA; attribute vec4 iB; attribute vec4 iC; attribute vec4 iD;
varying vec2 vUv; varying vec4 vTint; varying float vAge; varying float vSeed; flat varying int vKind; varying vec3 vLit;
void main() {
  float t = uNow - iA.w;
  float life = iB.w;
  vAge = t / life;
  vKind = int(iD.x + 0.5);
  vUv = position.xy;
  vSeed = fract(iA.w * 7.31 + iA.x * 3.7 + iB.x * 11.3);
  if (life <= 0.0 || t < 0.0 || vAge >= 1.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vTint = vec4(0.0); vLit = vec3(0.0); return; }
  float k = max(iD.z, 0.01);
  vec3 p = iA.xyz + iB.xyz * (1.0 - exp(-k * t)) / k;
  p.y -= 0.5 * iD.y * t * t;
  vec3 v = iB.xyz * exp(-k * t) - vec3(0.0, iD.y * t, 0.0);
  bool flying = p.y > iD.w;
  p.y = max(p.y, iD.w);
  float size = iC.w;
  if (vKind == ${MOTE.smoke}) size *= 0.35 + 1.25 * sqrt(vAge);
  if (vKind == ${MOTE.flame}) size *= (0.5 + 0.8 * vAge) ;
  if (vKind == ${MOTE.glow}) size *= 1.0 - 0.3 * vAge;
  vec4 at = modelViewMatrix * vec4(p, 1.0);
  vec2 side = vec2(1.0, 0.0);
  float stretch = 1.0;
  // streaks lie along their way across the screen
  if (vKind == ${MOTE.spark} || vKind == ${MOTE.wind} || vKind == ${MOTE.drop} || vKind == ${MOTE.flame}) {
    vec2 way = (modelViewMatrix * vec4(v, 0.0)).xy;
    float l = length(way);
    if (l > 0.02 && flying) side = way / l;
    stretch = vKind == ${MOTE.spark} ? 1.0 + min(l * 1.1, 7.0) : vKind == ${MOTE.wind} ? 5.0 : vKind == ${MOTE.flame} ? 1.5 : 1.0 + min(l * 0.35, 1.6);
  } else {
    float a = vSeed * 6.283 + t * (vKind == ${MOTE.chip} && flying ? 9.0 : 0.25) * (vSeed - 0.5);
    side = vec2(cos(a), sin(a));
  }
  at.xy += (side * position.x * stretch + vec2(-side.y, side.x) * position.y) * size;
  gl_Position = projectionMatrix * at;
  vTint = vec4(iC.rgb, 1.0);
  // smoke and dust are as bright as the day is
  vec3 lit = ambientLightColor;
  #if NUM_HEMI_LIGHTS > 0
    lit += 0.5 * (hemisphereLights[0].skyColor + hemisphereLights[0].groundColor);
  #endif
  #if NUM_DIR_LIGHTS > 0
    lit += 0.4 * directionalLights[0].color;
  #endif
  vLit = lit * RECIPROCAL_PI;
}`

const FRAG = /* glsl */ `
#include <common>
varying vec2 vUv; varying vec4 vTint; varying float vAge; varying float vSeed; flat varying int vKind; varying vec3 vLit;
float h2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
float cloud(vec2 p) { return n2(p) * 0.55 + n2(p * 2.1 + 7.0) * 0.3 + n2(p * 4.3 + 3.0) * 0.15; }
void main() {
  vec2 u = clamp(vUv, -0.5, 0.5) * 2.0;
  float r = length(u);
  if (r > 1.0) discard;
  float fade = 1.0 - vAge;
  vec3 c = vTint.rgb;
  float cover = 0.0; // how much of what is behind it a mote hides; 0 only adds light
  float a = 0.0;
  if (vKind == ${MOTE.smoke}) {
    float n = cloud(u * 1.6 + vSeed * 40.0 + vec2(0.0, -vAge * 1.2));
    a = smoothstep(1.0, 0.15, r + (n - 0.5) * 1.1) * smoothstep(0.0, 0.12, vAge) * fade * 0.5;
    c *= vLit * (0.75 + 0.6 * n - 0.15 * u.y);
    cover = 1.0;
  } else if (vKind == ${MOTE.chip}) {
    a = step(max(abs(u.x), abs(u.y)), 0.62) * min(1.0, fade * 4.0);
    c *= vLit * (0.7 + 0.5 * step(u.x, u.y));
    cover = 1.0;
  } else if (vKind == ${MOTE.drop}) {
    a = smoothstep(1.0, 0.5, r) * min(1.0, fade * 3.0) * 0.8;
    c = c * vLit * 1.1 + vec3(0.9) * smoothstep(0.35, 0.0, length(u - vec2(-0.25, 0.3)));
    cover = 0.55;
  } else if (vKind == ${MOTE.flame}) {
    float n = cloud(vec2(u.x * 1.1 - vAge * 2.5, u.y * 1.7) + vSeed * 40.0);
    float body = smoothstep(1.0, 0.0, r + (n - 0.42) * 1.5 + vAge * 0.35);
    a = body * fade;
    c = mix(c, vec3(1.6, 1.25, 0.65), smoothstep(0.55, 1.0, body) * (1.0 - vAge)) * 1.5;
    cover = 0.25;
  } else if (vKind == ${MOTE.wind}) {
    float n = cloud(vec2(u.x * 1.2, u.y * 3.0) + vSeed * 40.0);
    a = smoothstep(1.0, 0.0, abs(u.y) + 0.8 * n) * smoothstep(1.0, 0.3, abs(u.x)) * smoothstep(0.0, 0.2, vAge) * fade * 0.7;
    c *= vLit * 1.25;
    cover = 0.5;
  } else if (vKind == ${MOTE.spark}) {
    a = smoothstep(1.0, 0.1, abs(u.y)) * smoothstep(1.0, 0.0, abs(u.x)) * fade;
    c = mix(c, vec3(1.0, 0.86, 0.6), fade * fade * 0.75) * 3.2;
  } else {
    a = pow(1.0 - r, 2.2) * fade * fade;
  }
  gl_FragColor = vec4(c * a, a * cover);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

/** Lets go at most `ROOM` motes at a time; the oldest make way. */
export class Motes {
  readonly mesh: Mesh
  private readonly data = new Float32Array(ROOM * PER)
  private readonly attrs: InstancedBufferAttribute[]
  private readonly ends = new Float64Array(ROOM)
  private next = 0
  private dirty = false
  private now = 0
  private last = 0
  /** How many are let go of every hundred asked for (0-1). */
  share = 1
  /** How many have been let go, ever. */
  made = 0

  constructor() {
    const g = new InstancedBufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3))
    g.setIndex([0, 1, 2, 0, 2, 3])
    this.attrs = ['iA', 'iB', 'iC', 'iD'].map((name) => {
      const a = new InstancedBufferAttribute(new Float32Array(ROOM * 4), 4)
      a.setUsage(DynamicDrawUsage)
      g.setAttribute(name, a)
      return a
    })
    g.instanceCount = ROOM
    const mat = new ShaderMaterial({
      uniforms: UniformsUtils.merge([UniformsLib.lights, { uNow: { value: 0 } }]),
      vertexShader: VERT, fragmentShader: FRAG, lights: true, transparent: true, depthWrite: false,
      // colours are multiplied by their cover already: smoke hides, sparks only shine
      blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    })
    this.mesh = new Mesh(g, mat)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 5
    this.mesh.visible = false
  }

  /** How many of `n` to let go here: a share of them, and by chance one more. */
  count(n: number): number {
    const v = n * this.share
    return Math.floor(v) + (Math.random() < v % 1 ? 1 : 0)
  }

  add(m: Mote): void {
    const i = this.next
    this.next = (this.next + 1) % ROOM
    const born = this.now - (m.age ?? 0)
    const d = this.data
    const at = i * PER
    d[at] = m.x; d[at + 1] = m.y; d[at + 2] = m.z; d[at + 3] = born
    d[at + 4] = m.vx; d[at + 5] = m.vy; d[at + 6] = m.vz; d[at + 7] = m.life
    // sRGB to linear, near enough for a mote
    d[at + 8] = (((m.color >> 16) & 255) / 255) ** 2.2
    d[at + 9] = (((m.color >> 8) & 255) / 255) ** 2.2
    d[at + 10] = ((m.color & 255) / 255) ** 2.2
    d[at + 11] = m.size
    d[at + 12] = MOTE[m.kind]; d[at + 13] = m.pull ?? 0; d[at + 14] = m.drag ?? 0; d[at + 15] = m.floor ?? -1e4
    for (let a = 0; a < 4; a++) (this.attrs[a].array as Float32Array).set(d.subarray(at + a * 4, at + a * 4 + 4), i * 4)
    this.ends[i] = born + m.life
    this.last = Math.max(this.last, this.ends[i])
    this.dirty = true
    this.made++
  }

  get live(): number {
    let n = 0
    for (let i = 0; i < ROOM; i++) if (this.ends[i] > this.now) n++
    return n
  }

  update(dt: number): void {
    this.now += dt
    ;(this.mesh.material as ShaderMaterial).uniforms.uNow.value = this.now
    this.mesh.visible = this.last > this.now
    if (this.dirty) for (const a of this.attrs) a.needsUpdate = true
    this.dirty = false
  }

  dispose(): void {
    this.mesh.geometry.dispose()
    ;(this.mesh.material as ShaderMaterial).dispose()
  }
}
