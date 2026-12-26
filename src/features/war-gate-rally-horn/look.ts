// What is seen of the rally: a wave that runs out over the ground from the hero, and a banner with a glowing trim over each
// squad that answered. Two draw calls, no light; both are in the scene from the battle's start with nothing in them, so no
// shader is made at the first call.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { FACTION_COLORS, type FactionId } from '../../bases/core/index.ts'
import { waveAt, type Bearer, type Rally } from './rules.ts'

export const LOOK = {
  /** round the wave, and over the ground (m) */
  sides: 72,
  over: 0.14,
  /** the wave from its inner edge out: how far behind the front (m), how strong */
  rows: [[4.2, 0], [1.5, 0.28], [0.55, 0.9], [0, 0]],
  banners: 8,
  pole: 3.7,
  cloth: [0.66, 1.45],
  back: 0.28,
} as const

/** the way out from the middle for each side: sine, cosine */
const RIM = Float64Array.from({ length: (LOOK.sides + 1) * 2 }, (_, i) => {
  const a = ((i >> 1) % LOOK.sides) * ((Math.PI * 2) / LOOK.sides)
  return i % 2 ? Math.cos(a) : Math.sin(a)
})

const VERT_HEAD = /* glsl */ `#include <common>
attribute float aPart; // 0 pole, 1 cloth
uniform float uTime;
varying vec2 vCloth;
varying float vPart;`
const VERT = /* glsl */ `#include <begin_vertex>
vCloth = uv;
vPart = aPart;
{
  float hang = aPart * (1.0 - uv.y);
  transformed.z -= hang * (0.1 + 0.1 * sin(uTime * 5.0 + uv.y * 4.0 + instanceMatrix[3].x));
}`
const FRAG_HEAD = /* glsl */ `#include <common>
uniform vec3 uMain;
uniform vec3 uGlow;
uniform float uTime;
varying vec2 vCloth;
varying float vPart;`
// a hanging cloth with two tails; its trim and the three rising chevrons shine
const FRAG = /* glsl */ `#include <color_fragment>
{
  vec3 c = uGlow * 0.3;
  if (vPart > 0.5) {
    float side = 0.5 - abs(vCloth.x - 0.5);
    float tail = vCloth.y - side * 0.36;
    if (tail < 0.0) discard;
    float edge = min(min(side * 0.66, (1.0 - vCloth.y) * 1.45), tail * 1.2);
    float rise = fract((vCloth.y + abs(vCloth.x - 0.5) * 0.45) * 4.0);
    float mark = step(0.36, vCloth.y) * step(vCloth.y, 0.86) * step(0.2, side) * step(rise, 0.4);
    float beat = 0.85 + 0.15 * sin(uTime * 7.0 - vCloth.y * 5.0);
    c = mix(uMain, uGlow * beat, max(mark * 0.75, 1.0 - smoothstep(0.05, 0.085, edge)));
  }
  diffuseColor.rgb = c;
}`

function bannerShape(): THREE.BufferGeometry {
  const [w, h] = LOOK.cloth
  const part = (g: THREE.BufferGeometry, v: number): THREE.BufferGeometry =>
    g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(v), 1))
  const parts = [
    part(new THREE.CylinderGeometry(0.024, 0.032, LOOK.pole - 0.7, 5).translate(0, (LOOK.pole + 0.7) / 2, 0), 0),
    part(new THREE.CylinderGeometry(0.018, 0.018, w + 0.12, 5).rotateZ(Math.PI / 2).translate(0, LOOK.pole - 0.06, 0), 0),
    part(new THREE.PlaneGeometry(w, h, 2, 6).translate(0, LOOK.pole - 0.08 - h / 2, -0.03), 1),
  ]
  const all = mergeGeometries(parts)
  for (const p of parts) p.dispose()
  return all
}

/** The floor at a place, for feet at height `y`. */
export type Floor = (x: number, z: number, y: number) => number

export class RallyLook {
  readonly group = new THREE.Group()
  readonly wave: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  readonly banners: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private readonly floor: Floor
  private readonly time = { value: 0 }
  private readonly spots: THREE.BufferAttribute
  private readonly m = new THREE.Matrix4()
  private readonly p = new THREE.Vector3()
  private readonly q = new THREE.Quaternion()
  private readonly s = new THREE.Vector3(1, 1, 1)
  private readonly up = new THREE.Vector3(0, 1, 0)
  private shown = 0

  constructor(faction: FactionId, floor: Floor) {
    this.floor = floor
    const { main, accent } = FACTION_COLORS[faction]
    // (never darker than the ground it runs over, nor paler than its faction)
    const glow = new THREE.Color(accent).lerp(new THREE.Color(0xffd27a), 0.55)
    const n = LOOK.sides + 1
    const rows = LOOK.rows.length
    const geometry = new THREE.BufferGeometry()
    this.spots = new THREE.BufferAttribute(new Float32Array(n * rows * 3), 3).setUsage(THREE.DynamicDrawUsage)
    const color = new Float32Array(n * rows * 4)
    const index: number[] = []
    for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) {
      const at = r * n + i
      color.set([glow.r * 1.5, glow.g * 1.5, glow.b * 1.5, LOOK.rows[r][1]], at * 4)
      if (r && i) index.push(at, at - 1, at - n - 1, at, at - n - 1, at - n)
    }
    geometry.setAttribute('position', this.spots)
    geometry.setAttribute('color', new THREE.BufferAttribute(color, 4))
    geometry.setIndex(index)
    geometry.setDrawRange(0, 0)
    this.wave = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }))
    this.wave.name = 'rally-horn-wave'
    this.wave.frustumCulled = false
    this.wave.renderOrder = 2

    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
    material.name = 'rally-horn-banner'
    material.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uTime: this.time, uMain: { value: new THREE.Color(main) }, uGlow: { value: glow.clone().multiplyScalar(1.9) } })
      sh.vertexShader = sh.vertexShader.replace('#include <common>', VERT_HEAD).replace('#include <begin_vertex>', VERT)
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', FRAG_HEAD).replace('#include <color_fragment>', FRAG)
    }
    material.customProgramCacheKey = () => 'eb-rally-horn-banner'
    this.banners = new THREE.InstancedMesh(bannerShape(), material, LOOK.banners)
    this.banners.name = 'rally-horn-banners'
    this.banners.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.banners.count = 0
    this.banners.frustumCulled = false
    this.group.name = 'war-gate-rally-horn'
    this.group.add(this.wave, this.banners)
  }

  /** Once a frame. Everything goes by the horn's own clock, so it stands still with the battle. */
  draw(rally: Rally, still: boolean): void {
    const { horn } = rally
    const wave = waveAt(horn.age, still)
    if (wave) this.lay(rally.at, wave.r, wave.k)
    else if (this.wave.geometry.drawRange.count) this.wave.geometry.setDrawRange(0, 0)
    this.shown = 0
    if (horn.on) {
      this.time.value = still ? 0 : horn.age
      this.s.y = still ? 1 : horn.raised
      rally.bearers(this.carry)
      this.banners.instanceMatrix.needsUpdate = true
    }
    if (this.banners.count !== this.shown) this.banners.count = this.shown
  }

  private readonly carry = (b: Bearer): void => {
    if (this.shown >= LOOK.banners) return
    this.p.set(b.x - Math.sin(b.yaw) * LOOK.back, b.y, b.z - Math.cos(b.yaw) * LOOK.back)
    this.m.compose(this.p, this.q.setFromAxisAngle(this.up, b.yaw), this.s)
    this.banners.setMatrixAt(this.shown++, this.m)
  }

  private lay(at: { x: number; y: number; z: number }, radius: number, k: number): void {
    const to = this.spots.array as Float32Array
    let k3 = 0
    for (let r = 0; r < LOOK.rows.length; r++) {
      const far = Math.max(0.05, radius - LOOK.rows[r][0])
      for (let i = 0; i <= LOOK.sides; i++, k3 += 3) {
        const x = at.x + RIM[i * 2] * far
        const z = at.z + RIM[i * 2 + 1] * far
        to[k3] = x
        to[k3 + 1] = this.floor(x, z, at.y) + LOOK.over
        to[k3 + 2] = z
      }
    }
    this.spots.needsUpdate = true
    this.wave.material.opacity = k
    this.wave.geometry.setDrawRange(0, Infinity)
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const m of [this.wave, this.banners]) {
      m.geometry.dispose()
      m.material.dispose()
    }
    this.banners.dispose()
  }
}
