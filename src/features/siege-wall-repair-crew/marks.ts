// What hangs in the air over the crew's work: hammer sparks, and a ring for each section that fills as it is mended.
// Two instanced quads, one draw call each while there is anything to draw; no light, and nothing allocated in a frame.
import * as THREE from 'three'
import { makeRng } from '../../bases/core/index.ts'

export const MARKS = {
  /** sparks alive at most, and per blow */
  sparks: { low: 36, medium: 60, high: 90 },
  blow: { low: 6, medium: 9, high: 13 },
  life: 0.55,
  gravity: 11,
  rings: 6,
  /** a ring's half width: in metres, and never less than this share of the distance */
  ring: 0.42,
  far: 0.024,
} as const

export type Tier = 'low' | 'medium' | 'high'

const SPARK_VERT = `
attribute vec3 aAt; attribute vec4 aGo; varying vec2 vP; varying float vLife;
void main(){
  vP = position.xy; vLife = aGo.w;
  vec4 at = modelViewMatrix * vec4(aAt, 1.0);
  vec3 go = (modelViewMatrix * vec4(aGo.xyz, 0.0)).xyz;
  float v = length(go.xy);
  vec2 way = v > 1e-3 ? go.xy / v : vec2(0.0, 1.0);
  float wide = max(0.016, -at.z * 0.0022);
  at.xy += way * position.y * (wide + v * 0.022) + vec2(way.y, -way.x) * position.x * wide; // (the other way round it is a back face, and gone)
  gl_Position = projectionMatrix * at;
}`
const SPARK_FRAG = `
varying vec2 vP; varying float vLife;
void main(){
  float k = max(0.0, 1.0 - length(vP));
  vec3 c = mix(vec3(0.95, 0.16, 0.01), vec3(1.0, 0.62, 0.12), vLife);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  // (covers what is behind it: light only added would be lost on pale ice)
  float a = min(1.0, k * 2.2) * min(1.0, vLife * 2.5);
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * 0.85);
}`
const RING_VERT = `
attribute vec3 aAt; attribute vec2 aHow; varying vec2 vP; varying vec2 vHow;
void main(){
  vP = position.xy * 1.15; vHow = aHow;
  vec4 at = modelViewMatrix * vec4(aAt, 1.0);
  float r = max(${MARKS.ring}, -at.z * ${MARKS.far}) * (1.0 + aHow.y * 0.5);
  at.xy += position.xy * 1.15 * r;
  gl_Position = projectionMatrix * at;
}`
// (a hammer in the middle, so that the ring says what it counts)
const RING_FRAG = `
uniform vec3 uColor; varying vec2 vP; varying vec2 vHow;
float box(vec2 p, vec2 b){ vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
void main(){
  float d = length(vP), w = fwidth(d) + 1e-4;
  float disc = 1.0 - smoothstep(1.0 - w, 1.0 + w, d);
  float band = smoothstep(0.7 - w, 0.7 + w, d) * (1.0 - smoothstep(0.92 - w, 0.92 + w, d));
  float turn = atan(vP.x, vP.y) / 6.2831853; turn += step(turn, 0.0);
  float fill = band * step(turn, vHow.x);
  vec2 q = mat2(0.7071, -0.7071, 0.7071, 0.7071) * vP;
  float tool = 1.0 - smoothstep(-w, w, min(box(q - vec2(0.0, 0.24), vec2(0.26, 0.12)), box(q + vec2(0.0, 0.12), vec2(0.055, 0.32))));
  vec3 c = mix(vec3(0.03, 0.03, 0.035), vec3(0.24), band);
  c = mix(c, uColor, fill);
  c = mix(c, vec3(1.0, 0.93, 0.78), max(tool, vHow.y * fill));
  float a = disc * mix(0.62, 1.0, max(fill, tool)) * (1.0 - vHow.y);
  if (a < 0.01) discard;
  gl_FragColor = vec4(c, a);
  #include <colorspace_fragment>
}`

function quads(name: string, most: number, attributes: Record<string, number>, material: THREE.ShaderMaterial): THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial> {
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  for (const [k, size] of Object.entries(attributes)) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(most * size), size).setUsage(THREE.DynamicDrawUsage))
  g.instanceCount = 0
  const m = new THREE.Mesh(g, material)
  m.name = name
  m.frustumCulled = false
  return m
}

export interface RingView { x: number; share: number; /** 0, or 0-1 of its way out once finished */ over: number }

export class CrewMarks {
  readonly group = new THREE.Group()
  private readonly sparks: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  private readonly rings: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  private readonly tier: Tier
  private readonly rnd: () => number
  /** x y z, vx vy vz, seconds left; the live ones first */
  private readonly s: Float32Array
  private live = 0
  private drawn = 0

  constructor(color: number, tier: Tier, seed: number) {
    this.tier = tier
    this.rnd = makeRng(seed * 97 + 5)
    const most = MARKS.sparks[tier]
    this.s = new Float32Array(most * 7)
    this.sparks = quads('rampart-crew-sparks', most, { aAt: 3, aGo: 4 }, new THREE.ShaderMaterial({
      vertexShader: SPARK_VERT, fragmentShader: SPARK_FRAG, transparent: true, depthWrite: false, premultipliedAlpha: true,
    }))
    // (over everything: a merlon in front would hide what it is there to tell)
    this.rings = quads('rampart-crew-rings', MARKS.rings, { aAt: 3, aHow: 2 }, new THREE.ShaderMaterial({
      vertexShader: RING_VERT, fragmentShader: RING_FRAG, uniforms: { uColor: { value: new THREE.Color(color) } }, transparent: true, depthWrite: false, depthTest: false,
    }))
    this.rings.renderOrder = 20
    this.group.add(this.sparks, this.rings)
  }

  /** A hammer on stone at a face that looks towards -z. */
  burst(x: number, y: number, z: number): void {
    const { s, rnd } = this
    const most = s.length / 7
    for (let i = MARKS.blow[this.tier]; i > 0 && this.live < most; i--) {
      const a = rnd() * Math.PI
      const v = 1.4 + rnd() * 2.8
      s.set([x, y, z - 0.03, Math.cos(a) * v, 0.8 + rnd() * 2.6, -Math.sin(a) * v * 0.8, MARKS.life * (0.45 + rnd() * 0.55)], this.live++ * 7)
    }
  }

  /** `floor`: what the sparks bounce on. */
  update(dt: number, floor: number, ringY: number, ringZ: number, rings: readonly RingView[], count: number): void {
    const { s } = this
    for (let i = 0; i < this.live; i++) {
      const o = i * 7
      if ((s[o + 6] -= dt) <= 0) {
        s.copyWithin(o, --this.live * 7, this.live * 7 + 7)
        i--
        continue
      }
      s[o + 4] -= MARKS.gravity * dt
      for (let k = 0; k < 3; k++) s[o + k] += s[o + 3 + k] * dt
      if (s[o + 1] < floor + 0.02 && s[o + 4] < 0) {
        s[o + 1] = floor + 0.02
        s[o + 4] *= -0.35
        s[o + 3] *= 0.6
        s[o + 5] *= 0.6
      }
    }
    if (this.live || this.drawn) {
      const g = this.sparks.geometry
      const at = g.getAttribute('aAt') as THREE.InstancedBufferAttribute
      const go = g.getAttribute('aGo') as THREE.InstancedBufferAttribute
      for (let i = 0; i < this.live; i++) {
        const o = i * 7
        at.setXYZ(i, s[o], s[o + 1], s[o + 2])
        go.setXYZW(i, s[o + 3], s[o + 4], s[o + 5], s[o + 6] / MARKS.life)
      }
      at.needsUpdate = go.needsUpdate = true
      g.instanceCount = this.drawn = this.live
    }
    const g = this.rings.geometry
    const n = Math.min(count, MARKS.rings)
    if (!n && !g.instanceCount) return
    const at = g.getAttribute('aAt') as THREE.InstancedBufferAttribute
    const how = g.getAttribute('aHow') as THREE.InstancedBufferAttribute
    for (let i = 0; i < n; i++) {
      at.setXYZ(i, rings[i].x, ringY, ringZ)
      how.setXY(i, rings[i].share, rings[i].over)
    }
    at.needsUpdate = how.needsUpdate = true
    g.instanceCount = n
  }

  get counts(): { sparks: number; rings: number } {
    return { sparks: this.live, rings: this.rings.geometry.instanceCount }
  }

  dispose(): void {
    for (const m of [this.sparks, this.rings]) {
      m.geometry.dispose()
      m.material.dispose()
    }
  }
}
