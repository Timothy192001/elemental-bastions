// The air of a changed arena: wind streaks, snow, embers and falling grit in a box that goes with the camera. One
// instanced card, one material; everything moves on the graphics card, a frame only writes the time and the place.
import * as THREE from 'three'
import { OVER_AND_GLOW } from '../../game/element-glsl.ts'
import { WIND } from '../../game/wind.ts'
import type { ModifierId } from './rules.ts'

export type Rng = () => number

interface Kind {
  /** the way it flies (m/s), and how much faster the quickest is */
  v: readonly [number, number, number]
  spread: number
  /** across and along its way (m) */
  size: readonly [number, number]
  /** how far it sways (m) */
  sway: number
  color: readonly [number, number, number]
  /** 1: covers what is behind it, 0: only glows */
  cover: number
  alpha: number
  /** share of all of them, against the other kinds in the air */
  share: number
}

const KINDS: Readonly<Record<ModifierId, Kind>> = {
  'high-wind': { v: [WIND.dirX * 17, 0.15, WIND.dirZ * 17], spread: 0.6, size: [0.022, 1.9], sway: 0.35, color: [0.86, 0.96, 0.98], cover: 0.75, alpha: 0.42, share: 1 },
  'molten-floor': { v: [0.35, 1.25, 0.25], spread: 0.8, size: [0.03, 0.05], sway: 0.5, color: [2.2, 0.75, 0.14], cover: 0.1, alpha: 0.95, share: 0.8 },
  'frost-slick': { v: [0.55, -0.85, 0.4], spread: 0.6, size: [0.035, 0.035], sway: 0.45, color: [0.94, 0.98, 1.05], cover: 0.8, alpha: 0.85, share: 1 },
  'heavy-gravity': { v: [0, -7.5, 0], spread: 0.35, size: [0.018, 0.55], sway: 0, color: [0.72, 0.52, 1.5], cover: 0.35, alpha: 0.6, share: 0.7 },
}

export const MOTES = { low: 90, medium: 150, high: 240 } as const
/** the box (m) */
const BOX = [26, 7.5, 26] as const

const VERT = /* glsl */ `
  uniform float uTime, uGust;
  uniform vec3 uAt;
  attribute vec4 aSeed; // place in the box 0..1, phase
  attribute vec4 aFly;  // m/s, sway
  attribute vec4 aLook; // color, alpha
  attribute vec3 aSize; // across, along, cover
  varying vec2 vCard;
  varying vec4 vLook;
  varying float vCover;
  const vec3 BOX = vec3(${BOX.map((n) => n.toFixed(1)).join(', ')});
  void main() {
    vec3 p = aSeed.xyz * BOX + aFly.xyz * uTime;
    p.xz += vec2(sin(uTime * 1.3 + aSeed.w), cos(uTime * 1.1 + aSeed.w * 1.7)) * aFly.w;
    p.xz = mod(p.xz - uAt.xz, BOX.xz) - BOX.xz * 0.5;
    p.y = mod(p.y, BOX.y);
    // out of nothing at the box's sides, its floor and its top
    vec2 side = 1.0 - smoothstep(BOX.xz * 0.36, BOX.xz * 0.5, abs(p.xz));
    float fade = side.x * side.y * smoothstep(0.0, 0.3, p.y) * (1.0 - smoothstep(BOX.y * 0.75, BOX.y, p.y));
    p += uAt;
    vec4 eye = viewMatrix * vec4(p, 1.0);
    fade *= smoothstep(1.2, 3.0, -eye.z);
    vec2 way = (viewMatrix * vec4(aFly.xyz, 0.0)).xy;
    float l = length(way);
    way = l > 0.01 ? way / l : vec2(0.0, 1.0);
    // seen end on it is short
    float along = mix(aSize.x, aSize.y, clamp(l / max(0.01, length(aFly.xyz)), 0.0, 1.0));
    eye.xy += way * position.y * along + vec2(-way.y, way.x) * position.x * aSize.x;
    vCard = position.xy;
    vLook = vec4(aLook.rgb, aLook.a * fade * mix(1.0, uGust, step(1.0, aSize.y)));
    vCover = aSize.z;
    gl_Position = projectionMatrix * eye;
  }`

const FRAG = /* glsl */ `
  varying vec2 vCard;
  varying vec4 vLook;
  varying float vCover;
  void main() {
    vec2 q = 1.0 - vCard * vCard;
    float a = clamp(q.x, 0.0, 1.0) * clamp(q.y, 0.0, 1.0) * vLook.a;
    if (a < 0.004) discard;
    gl_FragColor = vec4(vLook.rgb * a, a * vCover);
  }`

export function motesGeometry(on: readonly ModifierId[], count: number, rnd: Rng): THREE.InstancedBufferGeometry {
  const seed = new Float32Array(count * 4)
  const fly = new Float32Array(count * 4)
  const look = new Float32Array(count * 4)
  const size = new Float32Array(count * 3)
  const all = on.reduce((n, id) => n + KINDS[id].share, 0)
  let i = 0
  on.forEach((id, n) => {
    const k = KINDS[id]
    const end = n === on.length - 1 ? count : Math.min(count, i + Math.round((count * k.share) / all))
    for (; i < end; i++) {
      const quick = 1 + (rnd() - 0.5) * k.spread
      const big = 0.7 + rnd() * 0.7
      seed.set([rnd(), rnd(), rnd(), rnd() * 6.283], i * 4)
      fly.set([k.v[0] * quick, k.v[1] * quick, k.v[2] * quick, k.sway], i * 4)
      look.set([...k.color, k.alpha * (0.6 + rnd() * 0.4)], i * 4)
      size.set([k.size[0] * big, k.size[1] * big, k.cover], i * 3)
    }
  })
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4))
  g.setAttribute('aFly', new THREE.InstancedBufferAttribute(fly, 4))
  g.setAttribute('aLook', new THREE.InstancedBufferAttribute(look, 4))
  g.setAttribute('aSize', new THREE.InstancedBufferAttribute(size, 3))
  g.instanceCount = count
  return g
}

export class ArenaMotes {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>

  constructor(on: readonly ModifierId[], count: number, rnd: Rng) {
    const material = new THREE.ShaderMaterial({
      name: 'arena-modifier-motes',
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uTime: { value: 0 }, uGust: { value: 1 }, uAt: { value: new THREE.Vector3() } },
      ...OVER_AND_GLOW,
      side: THREE.DoubleSide,
    })
    this.mesh = new THREE.Mesh(motesGeometry(on, count, rnd), material)
    this.mesh.name = 'arena-modifier-motes'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 3
  }

  /** Round (x, z), on ground `y` high. `gust` 0..1: the streaks grow with the wind that pushes. */
  update(time: number, x: number, y: number, z: number, gust: number): void {
    const u = this.mesh.material.uniforms
    u.uTime.value = time
    u.uGust.value = 0.35 + 1.1 * gust
    ;(u.uAt.value as THREE.Vector3).set(x, y, z)
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
