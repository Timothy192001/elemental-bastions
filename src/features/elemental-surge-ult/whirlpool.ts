// Tide's Maelstrom: water that turns in over the ground, a wall of it that closes and then runs out, and a spout in the
// middle as it lets go. One mesh, one program, one draw call; nothing is made while it runs.
import * as THREE from 'three'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from '../../game/element-glsl.ts'

/** seconds it is seen, from the blow */
const LIFE = 2.3

const VERT = `
attribute float aSheet; // 0 the ground, 1 the wall, 2 the spout, 3 its core
uniform float uTime, uAge, uReach, uDelay;
varying vec2 vQ;
varying vec3 vM;
varying float vSheet, vShow;
void main() {
  float a = uv.x * 6.2831853, v = uv.y;
  float drawn = clamp(uAge / uDelay, 0.0, 1.0);
  float past = uAge - uDelay;
  float out_ = 1.0 - pow(1.0 - clamp(past / 0.42, 0.0, 1.0), 2.0);
  float come = smoothstep(0.0, 0.22, uAge), go = 1.0 - smoothstep(${(LIFE - 0.75).toFixed(2)}, ${LIFE.toFixed(2)}, uAge);
  float r, y;
  if (aSheet < 0.5) {
    r = uReach * (1.0 - 0.3 * drawn + 0.3 * out_) * mix(0.05, 1.0, v);
    // a bowl, with crests that wind into it
    y = 0.12 + 0.75 * pow(v, 3.0) * (1.0 - out_) * (1.0 - v * 0.4) + 0.16 * sin(a * 3.0 + v * 9.0 - uTime * 7.0) * v * (1.0 - v);
    vShow = come * go * smoothstep(1.0, 0.78, v) * 0.85;
  } else if (aSheet < 1.5) {
    float R = mix(uReach * mix(0.85, 0.3, drawn), uReach, out_);
    float h = mix(1.0 + 2.2 * drawn, 1.5, out_);
    r = R + v * v * mix(0.9, 0.5, out_) + 0.18 * sin(a * 5.0 - uTime * 9.0 + v * 4.0);
    y = h * v * (1.0 + 0.18 * sin(a * 4.0 + uTime * 5.0));
    vShow = come * (1.0 - smoothstep(0.3, 0.75, past)) * smoothstep(1.0, 0.7, v);
  } else {
    float up = smoothstep(-0.12, 0.2, past) * (1.0 - smoothstep(0.65, 1.15, past));
    float core = aSheet > 2.5 ? 0.55 : 1.0;
    r = core * (1.15 - 0.5 * v + 1.5 * pow(v, 6.0)) * (1.0 + 0.1 * sin(a * 3.0 + v * 8.0 - uTime * 12.0)) * mix(0.5, 1.0, up);
    y = 7.0 * v * up * (0.85 + 0.3 * core);
    vShow = up * smoothstep(1.0, 0.75, v);
  }
  vQ = vec2(uv.x, v);
  vSheet = aSheet;
  vec4 mv = modelViewMatrix * vec4(sin(a) * r, y, cos(a) * r, 1.0);
  vM = mv.xyz;
  gl_Position = projectionMatrix * mv;
}`
const FRAG = `
uniform float uTime;
varying vec2 vQ;
varying vec3 vM;
varying float vSheet, vShow;
${FLOW_GLSL}
void main() {
  vec3 n = normalize(cross(dFdx(vM), dFdy(vM)));
  float rim = pow(1.0 - abs(dot(n, normalize(vM))), 2.0);
  // it runs round and in over the ground, round and up in the wall, straight up in the spout
  vec2 q = vSheet < 0.5 ? vec2(vQ.x * 2.0 + vQ.y * 0.9 - uTime * 0.55, vQ.y * 0.9 + uTime * 0.22)
    : vSheet < 1.5 ? vec2(vQ.x * 3.0 - uTime * 0.8, vQ.y * 0.45 - uTime * 0.25) : vec2(vQ.x + vQ.y * 0.4, vQ.y * 0.9 - uTime * 1.5);
  float body = ebNoise(q).r * 0.65 + ebNoise(q * vec2(2.0, 2.3) + 0.37).a * 0.35;
  float foam = smoothstep(0.58, 0.8, body) + smoothstep(0.72, 0.97, vQ.y) * smoothstep(0.35, 0.6, body);
  vec3 c = mix(vec3(0.012, 0.13, 0.24), vec3(0.07, 0.45, 0.62), body);
  c = mix(c, vec3(0.82, 0.97, 1.04), clamp(foam * 0.8 + rim * 0.3, 0.0, 1.0));
  float a = clamp((0.5 + 0.4 * foam + 0.25 * rim) * vShow, 0.0, 1.0);
  if (a < 0.01) discard;
  gl_FragColor = vec4(c * a, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export class Whirlpool {
  readonly mesh: THREE.Mesh
  private readonly u = { uTime: { value: 0 }, uAge: { value: LIFE }, uReach: { value: 9 }, uDelay: { value: 1 }, uNoise: noiseUniform() }
  private readonly up = new THREE.Vector3()

  constructor() {
    const g = new THREE.InstancedBufferGeometry()
    const grid = new THREE.PlaneGeometry(1, 1, 64, 14)
    g.setIndex(grid.index)
    g.setAttribute('position', grid.getAttribute('position'))
    g.setAttribute('uv', grid.getAttribute('uv'))
    g.setAttribute('aSheet', new THREE.InstancedBufferAttribute(new Float32Array([0, 1, 2, 3]), 1))
    g.instanceCount = 4
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, forceSinglePass: true, ...OVER_AND_GLOW }))
    this.mesh.name = 'surge-maelstrom'
    this.mesh.frustumCulled = this.mesh.visible = false
    this.mesh.renderOrder = 5
  }

  get live(): boolean { return this.mesh.visible }

  start(x: number, z: number, reach: number, delay: number, ground: (x: number, z: number) => number): void {
    const { mesh, u, up } = this
    u.uAge.value = 0
    u.uReach.value = reach
    u.uDelay.value = delay
    mesh.position.set(x, ground(x, z), z)
    // (it lies along the slope)
    const r = 3
    up.set(ground(x - r, z) - ground(x + r, z), 2 * r, ground(x, z - r) - ground(x, z + r)).normalize()
    mesh.quaternion.setFromUnitVectors(mesh.up, up)
    mesh.visible = true
  }

  update(dt: number, calm: boolean): void {
    if (!this.mesh.visible) return
    this.u.uTime.value = (this.u.uTime.value + dt * (calm ? 0.4 : 1)) % 512
    this.u.uAge.value += dt
    if (this.u.uAge.value >= LIFE) this.mesh.visible = false
  }

  clear(): void {
    this.mesh.visible = false
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    ;(this.mesh.material as THREE.Material).dispose()
  }
}
