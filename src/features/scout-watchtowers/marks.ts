// The mark on the ground: three arrows on the road, running the way they come, and a soft light over them that is seen past
// a parapet. One mesh, one program, laid over the ground point by point when a road is marked; nothing is drawn, and
// nothing made, while there is none.
import * as THREE from 'three'
import { ROADS, markLight, type Mark } from './rules.ts'
import { SIGNAL_COLOR } from './shapes.ts'

export const PATCH = { width: 9, length: 15, across: 6, along: 10, lift: 0.09, light: 11, lightHalf: 2.6 } as const

const FLAT = (PATCH.across + 1) * (PATCH.along + 1)
const POINTS = FLAT + 4

const VERT = /* glsl */ `
  attribute vec4 aHere; // metres from the mark's middle, +y the way they go; which mark; 1: the light over it
  uniform vec3 uLit;
  varying vec2 vP;
  varying float vLit;
  varying float vLight;
  void main() {
    vP = aHere.xy;
    vLight = aHere.w;
    vec3 at = position;
    if (aHere.w > 0.5) at += vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]) * aHere.x + vec3(0.0, aHere.y * ${PATCH.light.toFixed(1)}, 0.0);
    vLit = aHere.z < 0.5 ? uLit.x : aHere.z < 1.5 ? uLit.y : uLit.z;
    gl_Position = vLit > 0.0 ? projectionMatrix * viewMatrix * vec4(at, 1.0) : vec4(0.0, 0.0, 2.0, 1.0);
  }
`
const FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  varying vec2 vP;
  varying float vLit;
  varying float vLight;
  void main() {
    // metres to the nearest of three arrows, 4.2 m apart
    float along = vP.y + abs(vP.x) * 0.75 - 0.9;
    float row = clamp(floor(along / 4.2 + 0.5), -1.0, 1.0);
    float d = max(abs(along - row * 4.2) * 0.8 - 0.62, abs(vP.x) - 3.2);
    float px = max(fwidth(vP.y), 0.01);
    float body = 1.0 - smoothstep(-px, px, d);
    float rim = (1.0 - smoothstep(0.05, 0.4, d)) * 0.5; // dark, for pale ground in the sun
    // the light runs down the row
    float beat = fract(uTime * 0.9 - (row + 1.0) / 3.0);
    float a = max(body * mix(0.55, 1.0, exp(-3.0 * beat)), rim) * vLit;
    if (vLight > 0.5) {
      float side = max(0.0, 1.0 - abs(vP.x) / ${PATCH.lightHalf.toFixed(1)});
      a = side * side * (1.0 - vP.y) * 0.85 * vLit;
      body = 1.0;
    }
    if (a < 0.01) discard;
    gl_FragColor = vec4(uColor * mix(0.08, 1.0, body), a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export class Marks {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly at = new THREE.BufferAttribute(new Float32Array(ROADS * POINTS * 3), 3).setUsage(THREE.DynamicDrawUsage)
  private readonly lit = new THREE.Vector3()
  private readonly laid = new Array<number>(ROADS).fill(0)
  private readonly ground: (x: number, z: number) => number

  /** `ground`: how high the ground is drawn there. */
  constructor(ground: (x: number, z: number) => number) {
    this.ground = ground
    const g = new THREE.BufferGeometry()
    const here = new Float32Array(ROADS * POINTS * 4)
    const index: number[] = []
    for (let r = 0, i = 0; r < ROADS; r++) {
      for (let k = 0; k <= PATCH.along; k++) for (let u = 0; u <= PATCH.across; u++, i++) {
        here.set([(u / PATCH.across - 0.5) * PATCH.width, (k / PATCH.along - 0.5) * PATCH.length, r, 0], i * 4)
        if (k < PATCH.along && u < PATCH.across) index.push(i, i + 1, i + PATCH.across + 1, i + 1, i + PATCH.across + 2, i + PATCH.across + 1)
      }
      index.push(i, i + 1, i + 2, i + 1, i + 3, i + 2)
      for (let k = 0; k < 4; k++, i++) here.set([k % 2 ? PATCH.lightHalf : -PATCH.lightHalf, k > 1 ? 1 : 0, r, 1], i * 4)
    }
    g.setAttribute('position', this.at)
    g.setAttribute('aHere', new THREE.BufferAttribute(here, 4))
    g.setIndex(index)
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      name: 'scout-marks', vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      uniforms: { uLit: { value: this.lit }, uColor: { value: new THREE.Color(SIGNAL_COLOR) }, uTime: { value: 0 } },
    }))
    this.mesh.name = 'scout-marks'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 1
    this.mesh.visible = false
  }

  private lay(road: number, m: Mark): void {
    const sin = Math.sin(m.yaw)
    const cos = Math.cos(m.yaw)
    let i = road * POINTS
    for (let k = 0; k <= PATCH.along; k++) for (let a = 0; a <= PATCH.across; a++, i++) {
      const u = (a / PATCH.across - 0.5) * PATCH.width
      const v = (k / PATCH.along - 0.5) * PATCH.length
      const x = m.x + u * cos + v * sin
      const z = m.z - u * sin + v * cos
      this.at.setXYZ(i, x, this.ground(x, z) + PATCH.lift, z)
    }
    const y = this.ground(m.x, m.z)
    for (let k = 0; k < 4; k++, i++) this.at.setXYZ(i, m.x, y, m.z)
    this.at.needsUpdate = true
  }

  /** Once a frame. `time`: stands still with Reduce motion. */
  draw(marks: readonly Mark[], time: number): void {
    let any = false
    for (let i = 0; i < ROADS; i++) {
      const m = marks[i]
      if (m.t >= 0 && m.n !== this.laid[i]) {
        this.laid[i] = m.n
        this.lay(i, m)
      }
      const k = markLight(m.t)
      this.lit.setComponent(i, k)
      if (k > 0) any = true
    }
    this.mesh.visible = any
    this.mesh.material.uniforms.uTime.value = time
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
