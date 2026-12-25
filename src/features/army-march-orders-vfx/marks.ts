// The marks of an order on the ground: one flat square each in one `InstancedMesh`, one shader, one draw call. It is in the
// scene from the raid's start with nothing in it, so that its program is made then and not at the first order.
import * as THREE from 'three'
import { FACTION_COLORS, type FactionId } from '../../bases/core/index.ts'
import { MARKS, type Drill } from './rules.ts'

const VERT = /* glsl */ `
  attribute vec4 aMarkAt;   // xyz, yaw
  attribute vec4 aMarkSize; // across, ahead, kind, fill
  attribute float aMarkLight;
  varying vec2 vP;
  varying vec4 vSize;
  varying float vLight;
  void main() {
    vP = position.xz * aMarkSize.xy;
    vSize = aMarkSize;
    vLight = aMarkLight;
    float s = sin(aMarkAt.w);
    float c = cos(aMarkAt.w);
    vec3 at = aMarkAt.xyz + vec3(vP.x * c + vP.y * s, 0.0, vP.y * c - vP.x * s);
    gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
  }
`

// (each shape as its distance in metres; +y is ahead)
const FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uDark;
  uniform float uTime;
  uniform float uFlash;
  varying vec2 vP;
  varying vec4 vSize;
  varying float vLight;
  float box(vec2 p, vec2 b) { vec2 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); }
  float chevron(vec2 p, float w, float h, float slope) { return max(abs(p.y + abs(p.x) * slope - h * 0.5) - h * 0.28, abs(p.x) - w); }
  void main() {
    float kind = vSize.z;
    float fill = vSize.w;
    vec2 p = vP;
    vec2 b = vSize.xy * 0.5;
    float d;
    float inner = 1.0;
    float edge = 0.055;
    if (kind < 0.5) d = max(abs(p.x) * 0.86 + p.y * 0.5 - 0.24, -p.y - 0.38);
    else if (kind < 1.5) d = length(p) - 0.42;
    else if (kind < 2.5) d = box(p, vec2(0.36)) - 0.08;
    else if (kind < 3.5) { d = length(p) - 0.72; inner = min(1.0, min(abs(p.x), abs(p.y)) / 0.07); }
    else if (kind < 4.5) {
      // a frame, solid at its corners and dashed between
      vec2 q = b - abs(p) - 0.12;
      float side = min(q.x, q.y);
      float along = q.x < q.y ? p.y : p.x;
      float corner = 1.0 - step(1.5, max(q.x, q.y));
      float dash = step(0.45, fract(along * 0.7 + 0.225));
      d = abs(side) - 0.02;
      inner = max(max(corner, dash * 0.55), fill);
      edge = 0.06;
    } else if (kind < 5.5) d = chevron(p, b.x - 0.2, b.y, 0.42);
    else { d = abs(p.y) - 0.2; inner = smoothstep(0.0, 3.0, b.x - abs(p.x)); }
    float px = max(fwidth(d), 0.004);
    float a;
    if (kind < 3.5) {
      // an outline that beats while the man is on his way; full once he stands there
      float line = 1.0 - smoothstep(edge, edge + px, abs(d));
      float body = 1.0 - smoothstep(0.0, px, d);
      a = max(line * (0.75 + 0.25 * sin(uTime * 7.0)), body * mix(0.16, 0.8, fill)) * mix(1.0, inner, fill);
    } else a = (1.0 - smoothstep(edge, edge + px, d)) * inner * (kind < 4.5 ? 0.9 : 0.6);
    // a dark rim, for pale stone in the sun
    float rim = (1.0 - smoothstep(edge, edge + 0.13, d)) * 0.4 * inner;
    float cover = max(a, rim) * vLight;
    if (cover < 0.01) discard;
    vec3 c = mix(uDark * 0.4, uColor * (1.35 + uFlash), a / max(max(a, rim), 1e-3));
    gl_FragColor = vec4(c, min(1.0, cover));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export class GroundMarks {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly at = new THREE.InstancedBufferAttribute(new Float32Array(MARKS * 4), 4).setUsage(THREE.DynamicDrawUsage)
  private readonly size = new THREE.InstancedBufferAttribute(new Float32Array(MARKS * 4), 4).setUsage(THREE.DynamicDrawUsage)
  private readonly light = new THREE.InstancedBufferAttribute(new Float32Array(MARKS), 1).setUsage(THREE.DynamicDrawUsage)

  constructor(faction: FactionId) {
    const c = FACTION_COLORS[faction]
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
    g.setAttribute('aMarkAt', this.at)
    g.setAttribute('aMarkSize', this.size)
    g.setAttribute('aMarkLight', this.light)
    const m = new THREE.ShaderMaterial({
      name: 'army-march-marks',
      uniforms: { uColor: { value: new THREE.Color(c.accent) }, uDark: { value: new THREE.Color(c.dark) }, uTime: { value: 0 }, uFlash: { value: 0 } },
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    })
    this.mesh = new THREE.InstancedMesh(g, m, MARKS)
    this.mesh.name = 'army-march-marks'
    this.mesh.count = 0
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 1
  }

  /** `flash`: 0 to 1, as the army forms up. `still`: nothing beats. */
  draw(drill: Drill, flash: number, still: boolean): void {
    const n = (this.mesh.count = drill.count)
    if (!n) return
    const u = this.mesh.material.uniforms
    u.uTime.value = still ? 0 : drill.t
    u.uFlash.value = flash
    for (let i = 0; i < n; i++) {
      const m = drill.marks[i]
      this.at.setXYZW(i, m.x, m.y, m.z, m.yaw)
      this.size.setXYZW(i, m.w, m.d, m.kind, m.fill)
      this.light.setX(i, m.light)
    }
    this.at.needsUpdate = this.size.needsUpdate = this.light.needsUpdate = true
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.dispose()
  }
}
