// The country round a base siege's field, drawn: the land in the field's own ground (its material, its painting carried on past
// the edge), and its woods. Made once, behind the loading screen; nothing here moves or is stepped.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { FactionId } from '../../bases/core/index.ts'
import { farHaze } from '../../game/backdrop.ts'
import type { RockDetail } from '../../game/skyline.ts'
import { valueNoise } from '../../game/terrain.ts'
import { COUNTRY, SHARE, TREES, landHeight, outside, plantWoods, rimPoint, sectorOf, wooded, type Out, type Tree } from './plan.ts'

export type Tier = keyof typeof SHARE
type HeightAt = (x: number, z: number) => number
type Patch = THREE.Material['onBeforeCompile']

/** The far haze, for things the scene's own light falls on: they need no dimming at night, as the unlit far hills do. */
const LIT = { value: 1 }
function hazed<T extends THREE.Material>(mat: T): Patch {
  farHaze(mat, COUNTRY.hazeFrom)
  const haze = mat.onBeforeCompile
  return (sh, gl) => {
    haze.call(mat, sh, gl)
    sh.uniforms.uFarDim = LIT
  }
}

/** The painting of the field goes on past its edge as in a mirror. `v` in metres from the middle, -> 0..1 */
export function foldUv(v: number): number {
  const H = COUNTRY.half
  const t = (((v + H) % (4 * H)) + 4 * H) % (4 * H)
  return (t <= 2 * H ? t : 4 * H - t) / (2 * H)
}

/** The field's ground material with the far haze past its edge. */
export function landMaterial(ground: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ map: ground.map, roughness: ground.roughness, metalness: ground.metalness, vertexColors: true })
  const haze = hazed(mat)
  const own: Patch = ground.onBeforeCompile
  // (the ground's patch hands over its own uniforms: pictures that arrive late, cloud shadows and rain are the field's)
  mat.onBeforeCompile = (sh, gl) => {
    own.call(ground, sh, gl)
    haze(sh, gl)
  }
  const key = `${ground.customProgramCacheKey()} eb-siege-country`
  mat.customProgramCacheKey = () => key
  mat.userData.solid = true
  return mat
}

/** The leaves of the game's trees with the far haze too: near trees in white fog before clear hills look like ghosts. */
export function crownMaterial(own: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial().copy(own)
  // (against a low sun every leaf's edge shone white)
  mat.roughness = 1
  const haze = hazed(mat)
  const patch: Patch = own.onBeforeCompile
  mat.onBeforeCompile = (sh, gl) => {
    patch.call(own, sh, gl)
    haze(sh, gl)
  }
  const key = `${own.customProgramCacheKey()} eb-siege-crowns`
  mat.customProgramCacheKey = () => key
  return mat
}

/** One sector of the land. */
export function landGeometry(sector: number, faction: FactionId, heightAt: HeightAt): THREE.BufferGeometry {
  const { rings, around, sectors } = COUNTRY
  const n = around + 1
  const count = rings.length * n
  const pos = new Float32Array(count * 3)
  const nor = new Float32Array(count * 3)
  const uv = new Float32Array(count * 2)
  const col = new Float32Array(count * 3)
  const o: Out = { e: 0, south: 0 }
  const { meadow, floor } = TREES[faction]
  const h = (x: number, z: number): number => landHeight(x, z, heightAt(x, z))
  const v = new THREE.Vector3()
  for (let r = 0; r < rings.length; r++) {
    for (let k = 0; k < n; k++) {
      const i = r * n + k
      const [x, z] = rimPoint((sector + k / around) / sectors, rings[r])
      const y = h(x, z)
      pos.set([x, y, z], i * 3)
      const d = 1.5
      v.set(h(x - d, z) - h(x + d, z), 2 * d, h(x, z - d) - h(x, z + d)).normalize()
      nor.set([v.x, v.y, v.z], i * 3)
      uv.set([foldUv(x), 1 - foldUv(z)], i * 2)
      // the meadows a little their own colour the further one looks, and the floor of the woods dark
      outside(x, z, o)
      const far = Math.min(1, o.e / 60)
      const wood = Math.min(1, wooded(x, z, o) * 1.1) * Math.min(1, Math.max(0, (o.e - 30) / 60))
      const tone = 1 + valueNoise(x / 33 + 1.9, z / 33) * 0.13 * far
      for (let c = 0; c < 3; c++) {
        const open = (1 + (meadow[c] - 1) * far) * tone
        col[i * 3 + c] = open + (floor[c] - open) * wood
      }
    }
  }
  const idx: number[] = []
  for (let r = 0; r < rings.length - 1; r++) for (let k = 0; k < around; k++) {
    const a = r * n + k
    const b = a + n
    idx.push(a, b, a + 1, a + 1, b, b + 1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.setIndex(idx)
  g.computeBoundingSphere()
  return g
}

interface Shape { pos: Float32Array; nor: Float32Array; shade: Float32Array; idx: ArrayLike<number> }

/** A tree 1 m high and 2 m wide, foot at 0: crown (light on top, dark beneath) and trunk (shade below 0: bark). */
function shape(parts: { g: THREE.BufferGeometry; bark?: boolean; lump?: number }[]): Shape {
  const list = parts.map(({ g, bark, lump = 0 }) => {
    const whole = g.index ? g : g.setIndex([...Array(g.getAttribute('position').count).keys()])
    whole.deleteAttribute('uv')
    const p = whole.getAttribute('position')
    const s = new Float32Array(p.count)
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i)
      if (lump) {
        const k = 1 + valueNoise(p.getX(i) * 2.1 + 5, p.getZ(i) * 2.1 + y * 3.3) * lump
        p.setXYZ(i, p.getX(i) * k, 0.62 + (y - 0.62) * k, p.getZ(i) * k)
      }
      s[i] = bark ? -1 : 0.4 + 0.5 * Math.min(1, Math.max(0, (y - 0.2) / 0.75))
    }
    whole.setAttribute('shade', new THREE.BufferAttribute(s, 1))
    return whole
  })
  const g = mergeGeometries(list)!
  const out = { pos: g.getAttribute('position').array as Float32Array, nor: g.getAttribute('normal').array as Float32Array, shade: g.getAttribute('shade').array as Float32Array, idx: g.index!.array }
  for (const q of list) q.dispose()
  return out
}

/** A ball whose corners are shared, so it lights as one round thing. */
function ball(detail: number, y: number, r: number, tall: number): THREE.BufferGeometry {
  const raw = new THREE.IcosahedronGeometry(1, detail)
  const p = raw.getAttribute('position')
  const seen = new Map<string, number>()
  const pos: number[] = []
  const idx: number[] = []
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)} ${p.getY(i).toFixed(3)} ${p.getZ(i).toFixed(3)}`
    let at = seen.get(key)
    if (at === undefined) {
      at = pos.length / 3
      seen.set(key, at)
      pos.push(p.getX(i), p.getY(i), p.getZ(i))
    }
    idx.push(at)
  }
  raw.dispose()
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2))
  g.setIndex(idx)
  return g.scale(r, tall, r).translate(0, y, 0)
}

const trunk = (sides: number, r: number, h: number): THREE.BufferGeometry => new THREE.CylinderGeometry(r * 0.6, r, h, sides, 1, true).translate(0, h / 2 - 0.03, 0)
const cone = (sides: number, r: number, from: number, to: number): THREE.BufferGeometry => new THREE.ConeGeometry(r, to - from, sides, 1, true).translate(0, (from + to) / 2, 0)

export type TreeKind = 'round' | 'far' | 'pointed' | 'trunk'
/** The trees by kind; `far`: a round one of which only the outline is seen; `trunk`: only the wood of a tree whose leaves are the game's own. */
export function treeShapes(): Record<TreeKind, Shape> {
  return {
    round: shape([{ g: ball(1, 0.6, 0.86, 0.4), lump: 0.55 }, { g: ball(0, 0.42, 0.62, 0.24).translate(0.42, 0, 0.3), lump: 0.3 }, { g: trunk(3, 0.07, 0.4), bark: true }]),
    far: shape([{ g: ball(0, 0.58, 0.96, 0.44), lump: 0.45 }]),
    pointed: shape([{ g: cone(6, 1, 0.12, 0.62) }, { g: cone(5, 0.68, 0.42, 1) }]),
    trunk: shape([{ g: trunk(6, 0.075, 0.75), bark: true }]),
  }
}

const BARK = new THREE.Color(0x4a3a2b)

/** The woods of one sector in one shape, the trees in the order they came: the first share of them is a share of the wood. */
export function woodsGeometry(trees: readonly Tree[], shapes: Record<TreeKind, Shape>, faction: FactionId, heightAt: HeightAt): { g: THREE.BufferGeometry; ends: number[] } {
  const L = TREES[faction]
  let nv = 0
  let ni = 0
  const kind = (t: Tree): Shape => shapes[t.near ? 'trunk' : t.pointed ? 'pointed' : t.far ? 'far' : 'round']
  for (const t of trees) {
    nv += kind(t).shade.length
    ni += kind(t).idx.length
  }
  const pos = new Float32Array(nv * 3)
  const nor = new Int8Array(nv * 3)
  const col = new Uint8Array(nv * 3)
  const idx = new Uint32Array(ni)
  const ends: number[] = []
  const c = new THREE.Color()
  let v = 0
  let at = 0
  for (const t of trees) {
    const s = kind(t)
    const y = landHeight(t.x, t.z, heightAt(t.x, t.z)) - 0.25
    const cs = Math.cos(t.turn)
    const sn = Math.sin(t.turn)
    c.set(leafOf(t, L))
    for (let i = 0; i < s.shade.length; i++) {
      const px = s.pos[i * 3] * t.wide
      const pz = s.pos[i * 3 + 2] * t.wide
      const o = (v + i) * 3
      pos[o] = t.x + px * cs + pz * sn
      pos[o + 1] = y + s.pos[i * 3 + 1] * t.tall
      pos[o + 2] = t.z - px * sn + pz * cs
      const nx = s.nor[i * 3]
      const nz = s.nor[i * 3 + 2]
      nor[o] = (nx * cs + nz * sn) * 127
      nor[o + 1] = s.nor[i * 3 + 1] * 127
      nor[o + 2] = (-nx * sn + nz * cs) * 127
      const k = s.shade[i]
      const q = k < 0 ? BARK : c
      const m = Math.abs(k) * 255
      col[o] = Math.min(255, q.r * m)
      col[o + 1] = Math.min(255, q.g * m)
      col[o + 2] = Math.min(255, q.b * m)
    }
    for (let i = 0; i < s.idx.length; i++) idx[at + i] = s.idx[i] + v
    v += s.shade.length
    at += s.idx.length
    ends.push(at)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true))
  g.setAttribute('color', new THREE.BufferAttribute(col, 3, true))
  g.setIndex(new THREE.BufferAttribute(idx, 1))
  g.computeBoundingSphere()
  return { g, ends }
}

/** A tree's leaves (sRGB hex). */
export const leafOf = (t: Tree, L: (typeof TREES)[FactionId]): number => {
  const list = t.pointed ? L.needles : L.round
  return list[Math.min(list.length - 1, Math.floor(t.hue * list.length))]
}

/** Trees seen from afar: lit by the sun and the sky of the hour, broken up by a soft noise so no crown is one smooth ball. */
export function woodsMaterial(detail: RockDetail): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true })
  const haze = hazed(mat)
  mat.onBeforeCompile = (sh, gl) => {
    haze(sh, gl)
    sh.uniforms.tPatch = detail.tPatch
    sh.uniforms.tRock = detail.tRock
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLeafW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLeafW = position;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLeafW;\nuniform sampler2D tPatch;\nuniform sampler2D tRock;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 leafAt = vec2(vLeafW.x + vLeafW.z * 0.6, vLeafW.y * 1.2 - vLeafW.z * 0.3);
        float leaf = texture2D(tPatch, leafAt * 0.13).r * 0.55 + clamp(dot(texture2D(tRock, leafAt * 0.19).rgb, vec3(0.6, 1.2, 0.25)), 0.0, 1.0) * 0.45;
        diffuseColor.rgb *= 0.45 + 1.35 * smoothstep(0.28, 0.68, leaf);`)
  }
  mat.customProgramCacheKey = () => 'eb-siege-woods'
  return mat
}

/** Pieces of a crown. */
const PIECES = 6

/** The leaves of the trees by the field: the game's own crowns (`nature.ts`), more of them. One mesh for each side. */
export function leafyCrowns(own: THREE.InstancedMesh, material: THREE.Material, trees: readonly Tree[], faction: FactionId, heightAt: HeightAt): THREE.InstancedMesh | null {
  if (!trees.length) return null
  const L = TREES[faction]
  const n = trees.length * PIECES
  const g = new THREE.BufferGeometry()
  for (const [name, a] of Object.entries(own.geometry.attributes)) if (name !== 'aBroad') g.setAttribute(name, a)
  g.setIndex(own.geometry.index)
  const broad = new Float32Array(n)
  g.setAttribute('aBroad', new THREE.InstancedBufferAttribute(broad, 1))
  const mesh = new THREE.InstancedMesh(g, material, n)
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const p = new THREE.Vector3()
  const s = new THREE.Vector3()
  const c = new THREE.Color()
  let i = 0
  for (const t of trees) {
    const y = landHeight(t.x, t.z, heightAt(t.x, t.z)) - 0.25
    for (let k = 0; k < PIECES; k++) {
      const f = k / (PIECES - 1)
      const a = t.turn + k * 2.4
      // (leaves let light through: paler than the solid crowns far off)
      c.set(leafOf(t, L)).multiplyScalar(1.5).offsetHSL((((t.hue * 7 + k * 0.37) % 1) - 0.5) * 0.03, 0, (((t.hue * 13 + k * 0.61) % 1) - 0.5) * 0.07)
      if (t.pointed) {
        // (each layer sits deep in the one under it, up to a point)
        const w = t.wide * 1.1 * (1 - f * 0.78)
        p.set(t.x + Math.cos(a) * 0.15 * (1 - f), y + t.tall * (0.24 + 0.66 * f ** 0.86), t.z + Math.sin(a) * 0.15 * (1 - f))
        s.set(w, t.tall * (0.17 - f * 0.05), w)
      } else {
        const w = t.wide * (k === 0 ? 0.78 : 0.6)
        const r = k === 0 ? 0 : t.wide * 0.52
        p.set(t.x + Math.cos(a) * r, y + t.tall * (k === 0 ? 0.8 : 0.6 + 0.05 * (k % 2)), t.z + Math.sin(a) * r)
        s.set(w, w * 0.8, w)
      }
      q.setFromAxisAngle(up, a)
      mesh.setMatrixAt(i, m.compose(p, q, s))
      mesh.setColorAt(i, c)
      broad[i++] = t.pointed ? 0 : 1
    }
  }
  mesh.computeBoundingSphere()
  return mesh
}

/** What of the field's world is used, found by what it is made of. */
export interface FieldParts {
  ground: THREE.MeshStandardMaterial
  /** its shapes, vertices in the world */
  chunks: THREE.BufferGeometry[]
  /** the crowns of the game's trees; null: the near trees are drawn like the far ones */
  crowns: THREE.InstancedMesh | null
  /** the nearest ring of plain hills: a cut-out wood */
  ring: THREE.Mesh | null
  /** what grows on the field, or lies there */
  strewn: THREE.InstancedMesh[]
}

export class FarCountry {
  readonly group = new THREE.Group()
  readonly trees: Tree[]
  readonly land: THREE.Mesh[] = []
  readonly woods: { mesh: THREE.Mesh; ends: number[] }[] = []
  readonly crowns: THREE.InstancedMesh[] = []
  /** for the field's own trees as well, while the country stands */
  readonly leaf: THREE.MeshStandardMaterial | null = null
  private readonly own: { dispose(): void }[] = []

  constructor(parts: FieldParts, faction: FactionId, heightAt: HeightAt, detail: RockDetail) {
    this.group.name = 'siege-far-country'
    this.trees = plantWoods(faction)
    if (!parts.crowns) for (const t of this.trees) t.near = false
    const ground = landMaterial(parts.ground)
    const leaves = woodsMaterial(detail)
    this.own.push(ground, leaves)
    const shapes = treeShapes()
    for (let s = 0; s < COUNTRY.sectors; s++) {
      const land = new THREE.Mesh(landGeometry(s, faction, heightAt), ground)
      // (the field paints itself again, finer, while it is being fought on: the country follows)
      land.onBeforeRender = () => {
        ground.map = parts.ground.map
      }
      land.receiveShadow = true
      this.add(land)
      this.land.push(land)
      const mine = this.trees.filter((t) => sectorOf(t.x, t.z) === s)
      if (mine.length) {
        const { g, ends } = woodsGeometry(mine, shapes, faction, heightAt)
        const mesh = new THREE.Mesh(g, leaves)
        this.add(mesh)
        this.woods.push({ mesh, ends })
      }
    }
    if (parts.crowns) {
      this.leaf = crownMaterial(parts.crowns.material as THREE.MeshStandardMaterial)
      this.own.push(this.leaf)
    }
    if (parts.crowns && this.leaf) for (let side = 0; side < 4; side++) {
      const mesh = leafyCrowns(parts.crowns, this.leaf, this.trees.filter((t) => t.near && Math.floor(sectorOf(t.x, t.z) / 3) === side), faction, heightAt)
      if (!mesh) continue
      this.group.add(mesh)
      this.crowns.push(mesh)
      this.own.push(mesh)
    }
    this.group.updateMatrixWorld(true)
  }

  private add(mesh: THREE.Mesh): void {
    mesh.matrixAutoUpdate = false
    this.group.add(mesh)
    this.own.push(mesh.geometry)
  }

  /** Fewer of the far trees on a slower device. */
  setTier(tier: Tier): void {
    for (const { mesh, ends } of this.woods) mesh.geometry.setDrawRange(0, ends[Math.max(0, Math.ceil(ends.length * SHARE[tier]) - 1)])
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const o of this.own) o.dispose()
  }
}
