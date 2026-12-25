// The marks as they are drawn: one instanced mesh a surface (a leaf's hangs on its hinge and swings with it), one
// material and one painted picture for all. Buffers are written only while a mark comes, cools or goes.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { GATE, WEAR, type Spot, type Wear } from './rules.ts'

/** dark, pale, glow, how rough, how deep */
const LOOK: Readonly<Record<Wear, { dark: number; pale: number; glow: number; rough: number; bump: number }>> = {
  splinter: { dark: 0x120b06, pale: 0xa57d50, glow: 0x000000, rough: 0.95, bump: 1.4 },
  scorch: { dark: 0x070504, pale: 0x4a4440, glow: 0xff4a0c, rough: 1, bump: 1 },
  frost: { dark: 0x5fa9cc, pale: 0xf1fbff, glow: 0x2c5a70, rough: 0.22, bump: 1.1 },
  chip: { dark: 0x211d1a, pale: 0xbdb3a4, glow: 0x000000, rough: 1, bump: 1.8 },
}
/** Fresh stone under a chip: the city's own, a little cleaner than its face. */
export const FRESH: Readonly<Record<FactionId, number>> = { stone: 0xc4b498, tide: 0xd3e2ea, flame: 0x92827c, gale: 0xf0e4cc }
/** Seconds a mark takes to come, and to be mended away. */
const COME = 0.09
const GO = 0.9

const HEAD = /* glsl */ `
varying vec2 vWearAt;
varying vec3 vWearHow; // seen, heat, cell
varying vec3 vWearRight;
varying vec3 vWearUp;
`

export function wearMaterial(atlas: THREE.Texture, edge: number, city: FactionId): THREE.MeshStandardMaterial {
  const color = (k: 'dark' | 'pale' | 'glow') => ({ value: WEAR.map((w) => new THREE.Color(k === 'pale' && w === 'chip' ? FRESH[city] : LOOK[w][k])) })
  const uniforms = { uWear: { value: atlas }, uDark: color('dark'), uPale: color('pale'), uGlow: color('glow'), uFeel: { value: WEAR.map((w) => new THREE.Vector2(LOOK[w].rough, LOOK[w].bump)) } }
  const m = new THREE.MeshStandardMaterial({
    name: 'siege-gate-breach', transparent: true, depthWrite: false, roughness: 1, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader = `attribute vec4 aWear;\n${HEAD}${s.vertexShader}`.replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
transformed *= step(0.004, aWear.y);
// (one picture a kind: turned about left and right, and up and down, no two neighbours look stamped)
vec2 wearFlip = vec2(mod(aWear.w, 2.0), floor(aWear.w / 2.0 + 0.01));
vWearAt = (vec2(mod(aWear.x, 2.0), floor(aWear.x / 2.0 + 0.01)) + mix(uv, 1.0 - uv, wearFlip)) * 0.5;
vWearHow = vec3(aWear.y, aWear.z, aWear.x);
mat3 wearLie = mat3(modelViewMatrix) * mat3(instanceMatrix);
vWearRight = normalize(wearLie[0]) * (1.0 - 2.0 * wearFlip.x);
vWearUp = normalize(wearLie[1]) * (1.0 - 2.0 * wearFlip.y);`)
    s.fragmentShader = `uniform sampler2D uWear;\nuniform vec3 uDark[4];\nuniform vec3 uPale[4];\nuniform vec3 uGlow[4];\nuniform vec2 uFeel[4];\n${HEAD}${s.fragmentShader}`
      .replace('#include <color_fragment>', /* glsl */ `
vec4 wear = texture2D(uWear, vWearAt);
int wearCell = int(vWearHow.z + 0.5);
diffuseColor = vec4(mix(uDark[wearCell], uPale[wearCell], wear.g), clamp(wear.r * vWearHow.x, 0.0, 1.0));
if (diffuseColor.a < 0.01) discard;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = uFeel[wearCell].x;')
      .replace('#include <normal_fragment_maps>', /* glsl */ `
float wearR = texture2D(uWear, vWearAt + vec2(${(1 / edge).toFixed(6)}, 0.0)).a - wear.a;
float wearU = texture2D(uWear, vWearAt + vec2(0.0, ${(1 / edge).toFixed(6)})).a - wear.a;
normal = normalize(normal - (vWearRight * wearR + vWearUp * wearU) * uFeel[wearCell].y * 5.0 * vWearHow.x);`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += uGlow[wearCell] * wear.b * (wearCell == 1 ? 2.4 * vWearHow.y : 0.35);')
  }
  m.customProgramCacheKey = () => 'eb-siege-gate-breach'
  return m
}

/** The painted picture as a texture; the picture's bytes are shared, the texture is one raid's own. */
export function wearTexture(data: Uint8Array<ArrayBuffer>, edge: number): THREE.DataTexture {
  const t = new THREE.DataTexture(data, edge, edge, THREE.RGBAFormat)
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}

const Z = new THREE.Vector3(0, 0, 1)
const UP = new THREE.Vector3(0, 1, 0)

export class MarkSheet {
  readonly mesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>
  /** laid so far, seen or mended */
  size = 0
  private readonly wear: THREE.InstancedBufferAttribute
  private readonly want: Uint8Array
  /** nothing comes, cools or goes */
  private still = true
  private ready = false
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly turn = new THREE.Quaternion()
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()

  constructor(name: string, most: number, material: THREE.MeshStandardMaterial) {
    const plane = new THREE.PlaneGeometry(2, 2)
    this.wear = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage)
    plane.setAttribute('aWear', this.wear)
    this.want = new Uint8Array(most)
    this.mesh = new THREE.InstancedMesh(plane, material, most)
    this.mesh.name = `siege-gate-breach-${name}`
    this.mesh.count = 0
    // (its bounds would be those of the first mark)
    this.mesh.frustumCulled = false
    this.mesh.receiveShadow = true
    // (in the picture once without a mark: that makes the shader before the first blow, and draws nothing)
    this.mesh.onAfterRender = () => void (this.ready = true)
  }

  /** Lays the next mark. False: the sheet is full. */
  lay(kind: Wear, at: Spot): boolean {
    const i = this.size
    if (i >= this.want.length) return false
    this.q.setFromAxisAngle(UP, at.yaw).multiply(this.turn.setFromAxisAngle(Z, at.roll))
    this.m.compose(this.p.set(at.x, at.y, at.z), this.q, this.s.set(at.rx, at.ry, 1))
    this.mesh.setMatrixAt(i, this.m)
    this.mesh.instanceMatrix.needsUpdate = true
    this.wear.setXYZW(i, WEAR.indexOf(kind), 0, 1, at.flip)
    this.wear.needsUpdate = true
    this.want[i] = 1
    this.size = this.mesh.count = i + 1
    this.still = false
    return true
  }

  /** The first `n` are to be seen, the ones after them mended. */
  show(n: number): void {
    for (let i = 0; i < this.size; i++) {
      const on = i < n ? 1 : 0
      if (this.want[i] === on) continue
      this.want[i] = on
      if (on) this.wear.setZ(i, 1)
      this.still = false
    }
  }

  get seen(): number {
    let n = 0
    for (let i = 0; i < this.size; i++) n += this.want[i]
    return n
  }

  step(dt: number): void {
    if (!this.still && dt > 0) {
      this.still = true
      for (let i = 0; i < this.size; i++) {
        const was = this.wear.getY(i)
        const now = this.want[i] ? Math.min(1, was + dt / COME) : Math.max(0, was - dt / GO)
        const heat = Math.max(0, this.wear.getZ(i) - dt / GATE.embers)
        if (now !== this.want[i] || (heat > 0 && WEAR[this.wear.getX(i)] === 'scorch')) this.still = false
        this.wear.setY(i, now)
        this.wear.setZ(i, heat)
      }
      this.wear.needsUpdate = true
    }
    this.mesh.visible = this.size > 0 || !this.ready
  }

  /** The material is shared: whoever made it frees it. */
  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.dispose()
  }
}
