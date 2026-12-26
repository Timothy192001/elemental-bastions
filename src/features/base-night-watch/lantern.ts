// The watch's lanterns: their ironwork in one draw call, and all that shines in another. No light source and no texture, so
// no other material is ever compiled again for them.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import type { FactionId } from '../../bases/core/index.ts'

/** From the hand down to the flame (m). */
export const FLAME = 0.25
/** What the shine is laid out for: a flame, the glow round it, and its light on the ground (half width, m). */
const CARD = { flame: 0.045, glow: 0.95, ground: 2.7 } as const
const FIRE = 0xff8a30

function painted(g: THREE.BufferGeometry, c: THREE.Color, y: number): THREE.BufferGeometry {
  g.translate(0, y, 0)
  g.deleteAttribute('uv')
  const n = g.attributes.position.count
  const col = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) c.toArray(col, i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  return g
}

/** A ring to hold it by, a cap, four posts round the flame and a foot; it hangs from (0, 0, 0). */
export function lanternShape(metal: THREE.Color): THREE.BufferGeometry {
  const dark = metal.clone().multiplyScalar(0.45)
  const parts = [
    painted(new THREE.TorusGeometry(0.045, 0.008, 5, 12), metal, -0.045),
    painted(new THREE.ConeGeometry(0.095, 0.075, 6), dark, -0.125),
    painted(new THREE.CylinderGeometry(0.1, 0.1, 0.014, 6), metal, -0.166),
    painted(new THREE.CylinderGeometry(0.078, 0.092, 0.034, 6), dark, -0.335),
  ]
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    parts.push(painted(new THREE.BoxGeometry(0.011, 0.152, 0.011).translate(Math.sin(a) * 0.074, 0, Math.cos(a) * 0.074), metal, -0.246))
  }
  const whole = mergeGeometries(parts)
  for (const p of parts) p.dispose()
  if (!whole) throw new Error('no lantern')
  return whole
}

const VERTEX = /* glsl */ `
attribute vec3 aCard;  // 0 flame, 1 glow, 2 ground; half width and height
attribute vec4 aAt;    // the flame, and how brightly it burns
uniform float uFogK;
varying vec2 vP;
varying vec2 vLit; // kind, level
void main() {
  vP = position.xy;
  vec2 s = aCard.yz * step(0.004, aAt.w);
  vec4 mv;
  if (aCard.x > 1.5) mv = viewMatrix * vec4(aAt.x + position.x * s.x, 0.05, aAt.z - position.y * s.y, 1.0);
  else {
    mv = viewMatrix * vec4(aAt.xyz, 1.0);
    // (towards the eye, or half of it would be cut off by its own lantern)
    mv.xyz += vec3(position.xy * s, 0.0) + normalize(-mv.xyz) * 0.1;
  }
  float d = uFogK * length(mv.xyz);
  vLit = vec2(aCard.x, aAt.w * exp(-d * d));
  gl_Position = projectionMatrix * mv;
}`

const FRAGMENT = /* glsl */ `
uniform vec3 uFire;
varying vec2 vP;
varying vec2 vLit;
void main() {
  float r = max(0.0, 1.0 - length(vP));
  vec3 c = uFire;
  float a;
  if (vLit.x < 0.5) {
    a = smoothstep(0.0, 0.5, r) * 1.8;
    c = mix(uFire, vec3(1.0, 0.85, 0.6), smoothstep(0.2, 0.8, r));
  } else if (vLit.x < 1.5) {
    a = pow(r, 6.0) * 0.75 + r * r * 0.15;
  } else {
    c = mix(uFire, vec3(1.0, 0.78, 0.5), 0.3);
    a = r * r * (3.0 - 2.0 * r) * 0.24;
  }
  a *= vLit.y;
  if (a < 0.002) discard;
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb *= a;
}`

/** The three cards of a lantern, laid out for each of them in the shader. */
function shineShape(at: THREE.InstancedBufferAttribute): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry()
  const position: number[] = []
  const card: number[] = []
  const index: number[] = []
  for (const [kind, w, h] of [[0, CARD.flame, CARD.flame * 1.7], [1, CARD.glow, CARD.glow], [2, CARD.ground, CARD.ground]]) {
    const first = position.length / 3
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      position.push(x, y, 0)
      card.push(kind, w, h)
    }
    index.push(first, first + 1, first + 2, first, first + 2, first + 3)
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('aCard', new THREE.Float32BufferAttribute(card, 3))
  g.setAttribute('aAt', at)
  g.setIndex(index)
  return g
}

export class Lanterns {
  readonly group = new THREE.Group()
  private readonly iron: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  private readonly shine: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  private readonly at: THREE.InstancedBufferAttribute
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ')
  private readonly one = new THREE.Vector3(1, 1, 1)

  constructor(faction: FactionId, count: number, shadows: boolean) {
    this.group.name = 'night-watch-lanterns'
    const metal = new THREE.Color(FACTION_TOKENS[faction].materials.metal.albedo)
    this.iron = new THREE.InstancedMesh(lanternShape(metal), new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.5, roughness: 0.55, name: 'night-watch-iron' }), count)
    this.iron.castShadow = shadows
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4)
    for (const a of [this.iron.instanceMatrix, this.at]) a.setUsage(THREE.DynamicDrawUsage)
    this.shine = new THREE.Mesh(shineShape(this.at), new THREE.ShaderMaterial({
      name: 'night-watch-shine', uniforms: { uFogK: { value: 0 }, uFire: { value: new THREE.Color(FIRE) } }, vertexShader: VERTEX, fragmentShader: FRAGMENT,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    }))
    this.shine.renderOrder = 6
    // (they walk far apart, and the cards are laid out in the shader: bounds would say nothing)
    this.iron.frustumCulled = this.shine.frustumCulled = false
    this.group.add(this.iron, this.shine)
    const nowhere = new THREE.Vector3()
    for (let i = 0; i < count; i++) this.put(i, nowhere, 0, 0, 0)
    this.sent(0)
  }

  /** Lantern `i` hangs from a hand; `level` 0 is out. */
  put(i: number, hand: THREE.Vector3, yaw: number, swing: number, level: number): void {
    this.e.set(swing, yaw, 0)
    this.q.setFromEuler(this.e)
    this.iron.setMatrixAt(i, this.m.compose(hand, this.q, this.one))
    // the flame swings along with it
    const back = -Math.sin(swing) * FLAME
    this.at.setXYZW(i, hand.x + Math.sin(yaw) * back, hand.y - Math.cos(swing) * FLAME, hand.z + Math.cos(yaw) * back, level)
  }

  /** All of them are where they are for this frame. */
  sent(fog: number): void {
    this.shine.material.uniforms.uFogK.value = fog
    this.iron.instanceMatrix.needsUpdate = this.at.needsUpdate = true
  }

  level(i: number): number {
    return this.at.getW(i)
  }

  dispose(): void {
    this.iron.geometry.dispose()
    this.iron.material.dispose()
    this.iron.dispose()
    this.shine.geometry.dispose()
    this.shine.material.dispose()
    this.group.clear()
    this.group.removeFromParent()
  }
}
