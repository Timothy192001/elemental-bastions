// What is seen of the walls: thin sheets of light in the faction's colours, each faction with a grain of its own, a ring where
// something is stopped. One instanced mesh, one program, no light; it is in the scene from the battle's start with nothing in
// it, so no shader is made as the first wall rises.
import * as THREE from 'three'
import { FACTION_COLORS, type FactionId } from '../../bases/core/index.ts'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from '../../game/element-glsl.ts'
import { WALL, risen, seen, type ShieldWalls } from './rules.ts'

export const LOOK = {
  /** how far its ends are swept back, and how far its foot goes into the ground (m) */
  bow: 0.7,
  foot: 0.25,
  /** how much of what is behind it a sheet covers, away from its rim */
  body: 0.15,
  /** how bright it is; pale Gale by day needs the least */
  shine: { stone: 0.45, tide: 0.55, flame: 0.6, gale: 0.42 },
} as const

const KIND: Readonly<Record<FactionId, number>> = { stone: 0, tide: 1, flame: 2, gale: 3 }

const VERT = /* glsl */ `
attribute vec4 aWall; // how much of it is seen, half its width (m), its height (m), its strength (0..1)
attribute vec3 aHit; // the last blow: along (-1..1), up (0..1), how long ago (0..1)
varying vec2 vAt;
varying vec4 vWall;
varying vec3 vHit;
void main() {
  vAt = position.xy;
  vWall = aWall;
  vHit = aHit;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`

const FRAG = /* glsl */ `
uniform float uKind, uTime, uBody, uShine;
uniform vec3 uMain, uGlow;
varying vec2 vAt;
varying vec4 vWall;
varying vec3 vHit;
${FLOW_GLSL}
void main() {
  float m = vAt.x * vWall.y, y = vAt.y * vWall.z;
  // its grain: courses of stone, ripples, tongues of flame, slanting wind
  float grain, ragged = 0.0;
  if (uKind < 0.5) {
    float row = floor(y / 0.62);
    vec2 cell = vec2(fract(m / 1.15 + mod(row, 2.0) * 0.5), fract(y / 0.62));
    float seam = min(min(cell.x, 1.0 - cell.x) * 1.15, min(cell.y, 1.0 - cell.y) * 0.62);
    grain = 1.0 - smoothstep(0.02, 0.07, seam);
    grain = max(grain * 0.8, 0.35 * ebNoise(vec2(m, y) * 0.17).r);
  } else if (uKind < 1.5) {
    vec4 n = ebNoise(vec2(m * 0.12, y * 0.2 - uTime * 0.1));
    float wave = sin(y * 5.5 + n.r * 6.0 + sin(m * 0.9 + uTime * 1.4) * 0.8 - uTime * 2.2);
    grain = smoothstep(0.55, 0.98, wave) * 0.75 + n.g * 0.25;
    ragged = 0.05 * sin(m * 2.1 + uTime * 2.4);
  } else if (uKind < 2.5) {
    float n = ebNoise(vec2(m * 0.16, y * 0.22 - uTime * 0.42)).r;
    float n2 = ebNoise(vec2(m * 0.42 + n * 0.2, y * 0.5 - uTime * 0.8)).g;
    grain = smoothstep(0.42, 0.85, n * 0.55 + n2 * 0.45 + (1.0 - vAt.y) * 0.16);
    ragged = (n2 - 0.5) * 0.3;
  } else {
    float n = ebNoise(vec2(m * 0.05 - uTime * 0.2, (y + m * 0.28) * 0.34)).b;
    float n2 = ebNoise(vec2(m * 0.1 - uTime * 0.36, (y + m * 0.28) * 0.7 + 0.4)).r;
    grain = smoothstep(0.35, 0.95, n) * 0.7 + n2 * 0.3;
    ragged = (n2 - 0.5) * 0.14;
  }
  // how far it is to its rim (m): the top is as uneven as the element, and rounded at the ends
  float side = (1.0 - abs(vAt.x)) * vWall.y;
  float top = (1.0 - vAt.y) * vWall.z + ragged * vWall.z - 0.35 * exp(-side * 1.6);
  float rim = min(side, top);
  if (rim < 0.0) discard;
  float edge = exp(-rim * 5.0) + 0.35 * exp(-y * 1.8);
  // worn thin: it goes out in patches as it takes blows
  float worn = smoothstep(0.0, 0.35, ebNoise(vec2(m * 0.09 + 0.3, y * 0.12)).g - (1.0 - vWall.w) * 0.55 + 0.2);
  // a blow: a bright spot and a ring running out from it
  float from = length(vec2((vAt.x - vHit.x) * vWall.y, (vAt.y - vHit.y) * vWall.z));
  float fresh = max(0.0, 1.0 - vHit.z);
  float hit = fresh * (exp(-from * from * 1.6) + 0.9 * exp(-pow((from - vHit.z * 3.4) * 3.5, 2.0)));
  float a = clamp((uBody + grain * 0.2) * mix(0.35, 1.0, worn) + edge * 0.42 + hit, 0.0, 0.95) * vWall.x;
  if (a < 0.01) discard;
  vec3 col = mix(uMain, uGlow, clamp(grain * 0.7 + edge * 0.8, 0.0, 1.0)) + uGlow * hit;
  gl_FragColor = vec4(col * a * uShine, a * 0.7);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export class ShieldLook {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly wall: THREE.InstancedBufferAttribute
  private readonly hit: THREE.InstancedBufferAttribute
  private readonly time = { value: 0 }
  private readonly m = new THREE.Matrix4()
  private readonly p = new THREE.Vector3()
  private readonly q = new THREE.Quaternion()
  private readonly s = new THREE.Vector3()
  private readonly up = new THREE.Vector3(0, 1, 0)

  constructor(faction: FactionId) {
    // a sheet from -1 to 1 and from 0 to 1, its ends a step back; each wall stretches it to its own size
    const geometry = new THREE.PlaneGeometry(2, 1, 14, 1).translate(0, 0.5, 0)
    const at = geometry.getAttribute('position')
    for (let i = 0; i < at.count; i++) at.setZ(i, -(at.getX(i) ** 2))
    geometry.deleteAttribute('normal')
    geometry.deleteAttribute('uv')
    this.wall = new THREE.InstancedBufferAttribute(new Float32Array(WALL.most * 4), 4).setUsage(THREE.DynamicDrawUsage)
    this.hit = new THREE.InstancedBufferAttribute(new Float32Array(WALL.most * 3), 3).setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('aWall', this.wall)
    geometry.setAttribute('aHit', this.hit)
    const { main, accent } = FACTION_COLORS[faction]
    const material = new THREE.ShaderMaterial({
      name: 'elemental-shield-wall',
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uNoise: noiseUniform(), uTime: this.time, uKind: { value: KIND[faction] }, uBody: { value: LOOK.body }, uShine: { value: LOOK.shine[faction] },
        uMain: { value: new THREE.Color(main) }, uGlow: { value: new THREE.Color(accent).multiplyScalar(1.35) },
      },
      ...OVER_AND_GLOW,
      side: THREE.DoubleSide,
      forceSinglePass: true,
    })
    this.mesh = new THREE.InstancedMesh(geometry, material, WALL.most)
    this.mesh.name = 'elemental-shield-walls'
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.count = 0
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 3
  }

  /** Once a frame. Everything goes by the walls' own clock, so it stands still with the battle. `still`: Reduce motion. */
  draw(walls: ShieldWalls, still: boolean): void {
    let n = 0
    const { list } = walls
    for (let i = 0; i < list.length; i++) {
      const w = list[i]
      if (!w.on) continue
      const up = risen(w)
      if (!still) this.time.value = w.age
      this.p.set(w.x, w.y - LOOK.foot, w.z)
      this.s.set(w.half, (w.tall + LOOK.foot) * (still ? 1 : 1 - (1 - up) ** 3), LOOK.bow)
      this.mesh.setMatrixAt(n, this.m.compose(this.p, this.q.setFromAxisAngle(this.up, w.yaw), this.s))
      this.wall.setXYZW(n, seen(w) * up, w.half, w.tall, w.left / WALL.stops)
      this.hit.setXYZ(n, w.hitU, w.hitV, Math.min(1, w.hitAge / WALL.flash))
      n++
    }
    if (n) this.mesh.instanceMatrix.needsUpdate = this.wall.needsUpdate = this.hit.needsUpdate = true
    if (this.mesh.count !== n) this.mesh.count = n
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.dispose()
  }
}
