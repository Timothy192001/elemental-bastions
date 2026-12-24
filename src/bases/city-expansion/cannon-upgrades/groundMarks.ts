// What a burst leaves on the ground: a pool of melt, scorch, frost, wet earth, a crater, a web of cracks, swept grass; and
// the ring that runs out as it lands. One fixed set of quads laid along the ground, one shader, one draw call.
import * as THREE from 'three'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from '../../../game/element-glsl.ts'
import { WATER_LIGHT } from '../../../game/water-visuals.ts'

export type MarkKind = 'melt' | 'scorch' | 'frost' | 'wet' | 'crater' | 'quake' | 'swept'
const KIND_ID: Readonly<Record<MarkKind, number>> = { melt: 0, scorch: 1, frost: 2, wet: 3, crater: 4, quake: 5, swept: 6 }
export const MOST_MARKS = 64

const VERT = /* glsl */ `
  uniform float uTime;
  attribute vec4 iA, iB, iC; // place, born; the way the ground faces, life; radius, kind, seed, how far its ring runs (radii)
  varying vec2 vP;
  varying vec4 vM; // age s, share of life, kind, seed
  varying vec4 vR; // ring reach, seconds left, how far off, radius
  varying vec3 vN;
  const float RING = 0.5;
  void main() {
    float age = uTime - iA.w;
    vec3 n = normalize(iB.xyz);
    vec3 a = normalize(cross(vec3(0.0, 0.0, 1.0), n)), b = cross(n, a);
    float w = iC.z * 6.2832, c = cos(w), s = sin(w);
    vec2 q = mat2(c, s, -s, c) * position.xy * (age < RING ? max(1.25, iC.w) : 1.25);
    vP = q;
    vM = vec4(age, age / max(iB.w, 1e-3), iC.y, iC.z);
    vN = n;
    vec4 mv = viewMatrix * vec4(iA.xyz + (a * q.x + b * q.y) * iC.x + n * 0.04, 1.0);
    vR = vec4(iC.w, iB.w - age, -mv.z, iC.x);
    gl_Position = projectionMatrix * mv;
    // it is flat and the ground is not quite: it counts as a little nearer, so a rise does not cut it off
    mv.xyz *= 1.0 - min(0.4, (0.1 + iC.x * 0.09) / length(mv.xyz));
    vec4 near = projectionMatrix * mv;
    gl_Position.z = near.z / near.w * gl_Position.w;
    if (age < 0.0 || vM.y >= 1.0 || iB.w <= 0.0) gl_Position = vec4(3.0, 3.0, 3.0, 1.0);
  }`

const FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunW, uSunCol, uSkyCol;
  varying vec2 vP;
  varying vec4 vM, vR;
  varying vec3 vN;
  ${FLOW_GLSL}
  const float RING = 0.5;
  void main() {
    float R = length(vP), ang = atan(vP.y, vP.x) * 0.159155;
    float age = vM.x, kind = vM.z, left = vR.y;
    // (texture by the metre, so a wide mark is not a blown-up small one)
    vec2 at = vP * vR.w * 0.085 + vM.w * 5.0;
    vec4 n = ebNoise(at), m = ebNoise(at * 2.7 + 0.41);
    vec3 day = uSkyCol * 0.62 + uSunCol * max(dot(vN, uSunW), 0.0) * 0.95;
    float rough = (n.r - 0.5) * 0.6 + (m.g - 0.5) * 0.3;
    float old = 1.0 - smoothstep(0.0, 1.6, left);
    float a = 0.0;
    vec3 c = vec3(0.0), glow = vec3(0.0);
    if (kind < 0.5) {
      // melt: it spreads, a dark skin drifts on it and breaks, and it sets from the rim
      float out1 = 0.35 + 0.65 * (1.0 - exp(-age * 6.0));
      float edge = R / out1 + rough * 0.45;
      float body = smoothstep(1.0, 0.9, edge);
      vec2 flow = at * 1.5 + vec2(uTime * 0.02, -uTime * 0.013) + (n.rg - 0.5) * 0.12;
      vec4 s = ebNoise(flow), t = ebNoise(flow * 2.3 + 0.7);
      float cold = clamp(edge * 0.55 + (1.0 - exp(-age * 0.25)) * 0.25 + old * 0.6, 0.0, 1.0);
      float seam = smoothstep(0.35 + cold * 0.4, 0.95, s.b * 0.75 + t.b * 0.4);
      float open = smoothstep(0.62 + cold * 0.3, 0.9, 1.0 - s.r);
      float heat = clamp(max(seam, open) * (1.0 - cold * 0.45) + 0.1 * (1.0 - cold), 0.0, 1.0);
      float burnt = smoothstep(1.2, 0.8, edge);
      a = max(body * 0.97, burnt * 0.75);
      c = vec3(0.03, 0.022, 0.018) * (0.5 + t.r) * day;
      glow = ebFire(heat * 0.95) * smoothstep(0.1, 0.45, heat) * body * (1.0 - old * 0.8);
    } else if (kind < 1.5) {
      float burnt = smoothstep(1.05, 0.2, R + rough);
      a = burnt * 0.88;
      c = vec3(0.022, 0.017, 0.014) * (0.6 + n.g) * day;
      float hot = smoothstep(0.55, 0.95, m.b) * smoothstep(0.9, 0.1, R + rough) * exp(-age * 0.7);
      glow = ebFire(clamp(hot, 0.0, 1.0)) * hot;
    } else if (kind < 2.5) {
      // frost that creeps out in feathers and melts back from its edge
      float out1 = mix(0.35, 1.0, 1.0 - exp(-age * 7.0)) * (1.0 - 0.6 * smoothstep(0.55, 1.0, vM.y));
      float quill = abs(fract(ang * 11.0 + n.r * 0.7) - 0.5) * 2.0;
      float reach = out1 * (0.62 + 0.36 * quill * quill + (m.r - 0.5) * 0.35);
      float ice = smoothstep(reach, reach - 0.2, R);
      float vein = smoothstep(0.55, 0.9, m.b);
      a = ice * (0.6 + 0.28 * vein);
      c = mix(vec3(0.3, 0.6, 0.84), vec3(0.9, 0.97, 1.0), clamp(vein * 0.7 + n.g * 0.6, 0.0, 1.0)) * day;
      glow = vec3(0.7, 0.95, 1.1) * smoothstep(0.86, 1.0, ebNoise(at * 5.0).a) * ice * 0.6 * uSunCol;
    } else if (kind < 3.5) {
      // wet earth, with water standing in its dips
      float wet = smoothstep(1.05, 0.55, R + rough);
      float stand = smoothstep(0.55, 0.75, n.g) * wet * (1.0 - smoothstep(0.3, 0.9, vM.y));
      a = wet * 0.42 + stand * 0.25;
      c = mix(vec3(0.05, 0.04, 0.03), uSkyCol * 0.45, stand) * day;
    } else if (kind < 4.5) {
      // a broken bowl, cracks running out of it, pale crushed stone about its lip
      float spoke = ebNoise(vec2(ang * 2.0 + vM.w, 0.13 + R * 0.05)).b;
      float bowl = smoothstep(0.85, 0.3, R + rough * 0.7);
      float crack = smoothstep(0.62, 0.9, spoke) * smoothstep(1.15, 0.3, R + (n.g - 0.5) * 0.4);
      float lip = smoothstep(1.1, 0.55, R + rough) * (0.45 + 0.5 * m.r);
      float dark = max(bowl * 0.85, crack);
      a = max(lip * 0.75, dark * 0.92);
      c = mix(vec3(0.33, 0.27, 0.19) * (0.55 + 0.8 * m.r), vec3(0.035, 0.028, 0.022), dark) * day;
    } else if (kind < 5.5) {
      // a web of cracks: spokes that wander and split, rings between them, opening from the middle outward
      float open = 1.0 - exp(-age * 5.0);
      float x = ang * 9.0 + (n.r - 0.5) * 1.4 + (m.r - 0.5) * 0.35;
      float spoke = abs(fract(x) - 0.5) * 2.0;
      float x2 = R * 4.2 + (m.g - 0.5) * 1.6 + floor(x) * 0.37;
      float ring = abs(fract(x2) - 0.5) * 2.0;
      float thin = 0.05 + 0.1 * (1.0 - R);
      float crack = max(smoothstep(1.0 - thin / max(R, 0.12), 1.0, spoke), smoothstep(0.86, 1.0, ring) * step(0.35, fract(floor(x) * 0.618 + floor(x2) * 0.37)));
      crack *= smoothstep(open + 0.02, open - 0.12, R + rough * 0.25) * smoothstep(1.05, 0.75, R + rough * 0.3);
      float dust = smoothstep(1.0, 0.1, R + rough) * 0.4;
      a = max(dust * (0.5 + 0.5 * m.r), crack * 0.94);
      c = mix(vec3(0.36, 0.3, 0.21) * (0.6 + 0.7 * m.r), vec3(0.02, 0.016, 0.012), crack) * day;
      glow = vec3(0.16, 0.62, 0.1) * crack * crack * (0.35 + m.b) * exp(-age * 2.6) * 0.8;
    } else {
      // swept: pale lines turning out of the middle
      float swirl = ebNoise(vec2(ang * 3.0 + R * 0.45 + vM.w, R * 0.14)).b;
      float sweep = smoothstep(0.45, 0.85, swirl) * smoothstep(1.0, 0.3, R + rough * 0.5) * smoothstep(0.02, 0.25, R);
      a = sweep * 0.5;
      c = vec3(0.55, 0.5, 0.38) * day;
    }
    a *= (1.0 - old) * smoothstep(0.0, 0.05, age);
    glow *= (1.0 - old) * smoothstep(0.0, 0.05, age);
    vec4 o = vec4(c * a + glow, a);
    float t = age / RING;
    if (t < 1.0 && vR.x > 0.0) {
      float r = vR.x * (1.0 - (1.0 - t) * (1.0 - t));
      float back = r * (0.97 - (n.r - 0.5) * 0.1) - R;
      float ring = smoothstep(0.0, 0.05, back) * smoothstep(0.45, 0.0, back) * pow(1.0 - t, 1.4);
      vec3 rc = kind < 1.5 ? ebFire(0.5 + 0.5 * ring) : kind < 3.5 ? vec3(0.7, 0.92, 1.1) * day : kind < 5.5 ? vec3(0.62, 0.52, 0.37) * day : ebWind(ring) * day;
      float ra = ring * (kind > 5.5 ? 0.7 : 0.85);
      o = vec4(o.rgb * (1.0 - ra * 0.8) + rc * ra, o.a + ra * 0.8 * (1.0 - o.a));
    }
    o *= 1.0 - smoothstep(110.0, 160.0, vR.z);
    if (max(o.a, o.r + o.b) < 0.006) discard;
    gl_FragColor = o;
  }`

export class GroundMarks {
  readonly mesh: THREE.Mesh
  private readonly geo = new THREE.InstancedBufferGeometry()
  private readonly rows: THREE.InstancedBufferAttribute[]
  private readonly time = { value: 0 }
  private next = 0
  private until = -1
  made = 0

  constructor(root: THREE.Object3D) {
    const quad = new THREE.PlaneGeometry(2, 2)
    this.geo.setIndex(quad.index)
    this.geo.setAttribute('position', quad.attributes.position)
    this.rows = ['iA', 'iB', 'iC'].map((name) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(MOST_MARKS * 4), 4).setUsage(THREE.DynamicDrawUsage)
      this.geo.setAttribute(name, a)
      return a
    })
    this.geo.instanceCount = MOST_MARKS
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: this.time, uNoise: noiseUniform(), uSunW: WATER_LIGHT.uSunW, uSunCol: WATER_LIGHT.uSunCol, uSkyCol: WATER_LIGHT.uSkyCol },
      vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, ...OVER_AND_GLOW,
    })
    mat.customProgramCacheKey = () => 'eb-cannon-mark'
    this.mesh = new THREE.Mesh(this.geo, mat)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 1
    this.mesh.userData.noAO = true
    this.mesh.visible = false
    root.add(this.mesh)
  }

  /** `ring`: how far the ring of the burst runs, in radii of the mark; 0 for none. */
  add(kind: MarkKind, x: number, y: number, z: number, n: THREE.Vector3, radius: number, life: number, ring: number): void {
    const o = this.next * 4
    this.next = (this.next + 1) % MOST_MARKS
    this.rows[0].array.set([x, y, z, this.time.value], o)
    this.rows[1].array.set([n.x, n.y, n.z, life], o)
    this.rows[2].array.set([radius, KIND_ID[kind], Math.random(), ring], o)
    for (const r of this.rows) r.needsUpdate = true
    this.until = Math.max(this.until, this.time.value + life)
    this.made++
  }

  update(time: number): void {
    this.time.value = time
    this.mesh.visible = time < this.until
  }

  clear(): void {
    this.rows[1].array.fill(0)
    this.rows[1].needsUpdate = true
    this.until = -1
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.geo.dispose()
    ;(this.mesh.material as THREE.Material).dispose()
  }
}
