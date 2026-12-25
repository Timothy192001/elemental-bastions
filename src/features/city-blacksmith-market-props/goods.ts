// The goods as they are drawn: four InstancedMeshes, each a pool for two kinds of goods, on one material and one shader
// program. A fifth mesh casts all their shadows: plain blocks a little smaller than what they stand for, which only the
// sun's shadow map ever sees. So it is five draw calls at most, and four on a phone, where the city has no sun shadows.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { createTheme } from '../../bases/city-details/street-props/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { paintGrain, SIZE } from './paint.ts'
import { FOOT, KINDS, type Kind, type Placed } from './place.ts'
import { PAIRS, pairGeometry } from './shapes.ts'

/** Most of a pair's goods in one view. */
export const POOL = 24
export const DRAW_CALLS = PAIRS.length + 1

/** The dyes of the cloth, the shields and the jars' covers. */
export function dyesOf(faction: FactionId, seed: number): THREE.Color[] {
  const { colors, spices } = createTheme(faction, seed)
  return [colors.clothA, spices[0], spices[2], colors.trim].map((c, i) => new THREE.Color(c).multiplyScalar(i ? 0.85 : 1))
}

const swap = (text: string, line: string, by: string): string => {
  if (!text.includes(line)) throw new Error(`no ${line} in the shader`)
  return text.replace(line, by)
}

export function goodsShader(s: { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> }, uniforms: Record<string, THREE.IUniform>): void {
  Object.assign(s.uniforms, uniforms)
  s.vertexShader = swap(s.vertexShader, '#include <common>', `#include <common>
attribute vec4 aFinish;
attribute vec2 aPart;
attribute vec4 aGoods;
varying vec4 vYgFinish;
varying vec3 vYgUv;`)
  s.vertexShader = swap(s.vertexShader, '#include <color_vertex>', `#include <color_vertex>
vColor.rgb *= mix(vec3(1.0), aGoods.rgb, aPart.y);
vYgFinish = aFinish;
vYgUv = vec3(uv, instanceMatrix[3].x + instanceMatrix[3].z);`)
  // the other kind of the pair folds into one point, and nothing of it is drawn
  s.vertexShader = swap(s.vertexShader, '#include <begin_vertex>', `#include <begin_vertex>
transformed *= 1.0 - step(0.5, abs(aPart.x - aGoods.w));`)
  s.fragmentShader = swap(s.fragmentShader, '#include <common>', `#include <common>
varying vec4 vYgFinish;
varying vec3 vYgUv;
uniform sampler2D uYgGrain;
uniform float uYgTime;`)
  s.fragmentShader = swap(s.fragmentShader, '#include <color_fragment>', `#include <color_fragment>
vec4 ygAll = texture2D(uYgGrain, vYgUv.xy);
float ygKind = floor(vYgFinish.w + 0.5);
float ygGrain = ygKind < 0.5 ? ygAll.r : ygKind < 1.5 ? ygAll.g : ygKind < 2.5 ? ygAll.b : ygAll.a;
diffuseColor.rgb *= 0.62 + 0.72 * ygGrain;`)
  s.fragmentShader = swap(s.fragmentShader, '#include <roughnessmap_fragment>', `float roughnessFactor = clamp(vYgFinish.x + (0.55 - ygGrain) * 0.38, 0.12, 1.0);`)
  s.fragmentShader = swap(s.fragmentShader, '#include <metalnessmap_fragment>', `float metalnessFactor = vYgFinish.y;`)
  // coals breathe, each patch in its own time; ash lies where the grain is dark
  s.fragmentShader = swap(s.fragmentShader, '#include <emissivemap_fragment>', `#include <emissivemap_fragment>
if (vYgFinish.z > 0.0) {
  float ygBreath = 0.86 + 0.14 * sin(uYgTime * 1.7 + vYgUv.x * 9.0 + vYgUv.z * 5.0) * sin(uYgTime * 0.83 + vYgUv.y * 7.0);
  float ygHeat = clamp(vYgFinish.z * ygBreath * smoothstep(0.24, 0.74, ygGrain), 0.0, 1.6);
  totalEmissiveRadiance += mix(vec3(0.3, 0.012, 0.0), vec3(1.3, 0.24, 0.02), min(1.0, ygHeat)) * ygHeat;
}`)
}

const KEY = 'city-yard-goods'

/** Nearly as big as what it stands for, so no face that is lit lies in its own shadow. */
function shadowOf(kind: Kind): THREE.BufferGeometry[] {
  const [hx, hz, h] = FOOT[kind]
  const box = (w: number, y0: number, y1: number, d: number, x = 0, z = 0): THREE.BufferGeometry => new THREE.BoxGeometry(w, y1 - y0, d).translate(x, (y0 + y1) / 2, z)
  const drum = (r: number, y0: number, y1: number, x = 0, z = 0): THREE.BufferGeometry => new THREE.CylinderGeometry(r, r, y1 - y0, 9).translate(x, (y0 + y1) / 2, z)
  if (kind === 'coals') return [drum(0.33, 0.56, 0.8), ...[0, 1, 2].map((i) => drum(0.02, 0, 0.6, Math.sin(i * 2.094 + 0.5) * 0.33, Math.cos(i * 2.094 + 0.5) * 0.33))]
  if (kind === 'barrel') return [drum(0.27, 0, h - 0.09)]
  if (kind === 'amphorae') return [drum(0.12, 0.05, 0.74, -0.27, -0.06), drum(0.1, 0.05, 0.62, 0.08, 0.08), drum(0.08, 0.05, 0.52, 0.34, -0.1)]
  if (kind === 'crates') return [box(0.56, 0, 0.55, 0.56, -0.33), box(0.5, 0, 0.44, 0.5, 0.37, 0.02), box(0.4, 0.56, 1, 0.4, -0.31, -0.02)]
  if (kind === 'tools') return [box(hx * 1.8, 0.74, 0.79, hz * 1.7), box(0.06, 0, 0.76, 0.34, -0.44), box(0.06, 0, 0.76, 0.34, 0.44)]
  if (kind === 'cloth') return [box(1, 0.35, 0.72, 0.4, 0, 0.06), box(0.8, 0.1, 0.9, 0.08, 0, -0.2), box(0.05, 0, 0.36, 0.5, -0.42), box(0.05, 0, 0.36, 0.5, 0.42)]
  if (kind === 'shields') return [-0.51, 0, 0.51].map((x) => box(0.4, 0.14, 0.62, 0.04, x, 0.03)).concat(box(1.5, 0.69, 0.75, 0.04, 0, -0.2))
  return [
    box(1.4, 1.02, 1.1, 0.04, 0, -0.08), box(1.3, 0.02, 0.14, 0.16, 0, 0.08),
    ...[-0.72, 0.72].map((x) => box(0.07, 0, 1.2, 0.07, x, -0.08)),
    ...[-0.6, -0.36, -0.12, 0.12, 0.36, 0.6].map((x, i) => box(i === 0 || i === 5 ? 0.03 : 0.05, 0.15, i === 0 || i === 5 ? 1.7 : 1.1, 0.02, x, 0.02)),
  ]
}

const at = new THREE.Vector3()
const turn = new THREE.Quaternion()
const size = new THREE.Vector3()
const UP = new THREE.Vector3(0, 1, 0)
const matrixOf = (p: Placed, m: THREE.Matrix4): THREE.Matrix4 => m.compose(at.set(p.x, 0, p.z), turn.setFromAxisAngle(UP, p.yaw), size.setScalar(p.scale))

export class YardGoods {
  readonly group = new THREE.Group()
  readonly pools: readonly THREE.InstancedMesh[]
  private readonly caster: THREE.InstancedMesh | null = null
  private readonly blocks: Readonly<Record<Kind, THREE.BufferGeometry>> | null = null
  private readonly material: THREE.MeshStandardMaterial
  private readonly grain: THREE.DataTexture
  private readonly uniforms: { uYgGrain: THREE.IUniform<THREE.Texture>; uYgTime: THREE.IUniform<number> }
  private readonly dyes: readonly THREE.Color[]
  private readonly calm: boolean
  private gone = false

  constructor(faction: FactionId, seed: number, o: { shadows: boolean; calm: boolean }) {
    this.calm = o.calm
    this.dyes = dyesOf(faction, seed)
    this.group.name = KEY
    const grain = (this.grain = new THREE.DataTexture(paintGrain(), SIZE, SIZE))
    grain.wrapS = grain.wrapT = THREE.RepeatWrapping
    grain.magFilter = THREE.LinearFilter
    grain.minFilter = THREE.LinearMipmapLinearFilter
    grain.generateMipmaps = true
    grain.anisotropy = o.shadows ? 4 : 1
    grain.needsUpdate = true
    this.uniforms = { uYgGrain: { value: grain }, uYgTime: { value: 0 } }
    const material = (this.material = new THREE.MeshStandardMaterial({ name: KEY, vertexColors: true }))
    material.onBeforeCompile = (s) => goodsShader(s, this.uniforms)
    material.customProgramCacheKey = () => KEY
    const { colors } = createTheme(faction, seed)
    this.pools = PAIRS.map((pair) => {
      const mesh = new THREE.InstancedMesh(pairGeometry(pair, colors), material, POOL)
      mesh.name = `${KEY}-${pair.join('-')}`
      mesh.geometry.setAttribute('aGoods', new THREE.InstancedBufferAttribute(new Float32Array(POOL * 4), 4))
      mesh.count = 0
      mesh.receiveShadow = o.shadows
      this.group.add(mesh)
      return mesh
    })
    if (!o.shadows) return
    this.blocks = Object.fromEntries(KINDS.map((k) => {
      const parts = shadowOf(k)
      const g = mergeGeometries(parts)
      for (const one of parts) one.dispose()
      return [k, g]
    })) as Record<Kind, THREE.BufferGeometry>
    const caster = (this.caster = new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ name: `${KEY}-shadow`, colorWrite: false, depthWrite: false }), 1))
    caster.name = `${KEY}-shadow`
    caster.setMatrixAt(0, new THREE.Matrix4())
    caster.castShadow = true
    // no copies for the picture, one for the shadow map (three.js makes no draw call for none)
    caster.count = 0
    caster.onBeforeShadow = () => void (caster.count = 1)
    caster.onAfterShadow = () => void (caster.count = 0)
    this.group.add(caster)
  }

  /** Other goods in the same pools: another view of the city. */
  set(goods: readonly Placed[]): void {
    const m = new THREE.Matrix4()
    this.pools.forEach((mesh, i) => {
      const [first, second] = PAIRS[i]
      const look = mesh.geometry.getAttribute('aGoods') as THREE.InstancedBufferAttribute
      let n = 0
      for (const p of goods) {
        if ((p.kind !== first && p.kind !== second) || n === POOL) continue
        const dye = this.dyes[p.dye % this.dyes.length]
        mesh.setMatrixAt(n, matrixOf(p, m))
        look.setXYZW(n++, dye.r, dye.g, dye.b, p.kind === first ? 0 : 1)
      }
      mesh.count = n
      // (nothing of a pair in this view: no draw call)
      mesh.visible = n > 0
      mesh.instanceMatrix.needsUpdate = look.needsUpdate = true
      mesh.computeBoundingSphere()
    })
    const { caster, blocks } = this
    if (!caster || !blocks) return
    caster.geometry.dispose()
    caster.visible = goods.length > 0
    if (!goods.length) return
    const parts = goods.map((p) => blocks[p.kind].clone().applyMatrix4(matrixOf(p, m)))
    caster.geometry = mergeGeometries(parts)
    for (const one of parts) one.dispose()
    caster.count = 1
    caster.computeBoundingSphere()
    caster.count = 0
  }

  update(dt: number): void {
    // (wrapped: a phone's floats are short)
    if (!this.calm) this.uniforms.uYgTime.value = (this.uniforms.uYgTime.value + dt) % 7391
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.group.removeFromParent()
    for (const mesh of this.pools) {
      mesh.geometry.dispose()
      mesh.dispose()
    }
    this.material.dispose()
    this.grain.dispose()
    if (!this.caster) return
    this.caster.geometry.dispose()
    ;(this.caster.material as THREE.Material).dispose()
    this.caster.dispose()
    for (const g of Object.values(this.blocks!)) g.dispose()
  }
}
