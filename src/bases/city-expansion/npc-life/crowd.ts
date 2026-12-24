// Draws the people of one city: everybody in the same outfit is one instanced draw a material. Each person's bones are
// blended here from the kept acts (a few thousand numbers), their head turned to whom they look at, and handed to the
// card in one small texture, a row a person.
import * as THREE from 'three'
import { makeRng } from '../../core/index.ts'
import type { BakedAct, Body, BodyPart, Quality } from './bodies.ts'
import type { ActId } from './types.ts'

/** Something only some wear, or hold while they are at one act, as a shape on their body's bones. */
export interface Extra {
  shape: THREE.BufferGeometry
  rows: readonly number[]
  during?: ActId
}

export interface Look {
  skin: readonly [number, number, number]
  hair: readonly [number, number, number]
  cloth: readonly [number, number, number]
  sash: readonly [number, number, number]
  tall: number
}

export interface Shown {
  x: number
  y: number
  z: number
  yaw: number
  act: ActId
  time: number
  speed: number
  look: number
  /** Metres to whoever looks. */
  far: number
}

export const CROWD = {
  /** At most this many people are drawn with all their triangles, and only this near (m). */
  near: { low: 3, high: 6 } as Readonly<Record<Quality, number>>,
  nearFrom: { low: 7, high: 14 } as Readonly<Record<Quality, number>>,
  /** Seconds one act flows into the next. */
  blend: 0.38,
} as const

const HEAD = /* glsl */ `
uniform highp sampler2D uPeople;
attribute vec4 aBone;
attribute vec4 aWeight;
attribute float aUnder;
attribute float aWho;
mat4 npcBone(float b) {
  int x = int(b + 0.5) * 3;
  int y = int(aWho + 0.5);
  vec4 r0 = texelFetch(uPeople, ivec2(x, y), 0);
  vec4 r1 = texelFetch(uPeople, ivec2(x + 1, y), 0);
  vec4 r2 = texelFetch(uPeople, ivec2(x + 2, y), 0);
  return mat4(r0.x, r1.x, r2.x, 0.0, r0.y, r1.y, r2.y, 0.0, r0.z, r1.z, r2.z, 0.0, r0.w, r1.w, r2.w, 1.0);
}
`
const SKIN = /* glsl */ `
  mat4 npcSkin = npcBone(aBone.x) * aWeight.x;
  if (aWeight.y > 0.0) npcSkin += npcBone(aBone.y) * aWeight.y;
  if (aWeight.z > 0.0) npcSkin += npcBone(aBone.z) * aWeight.z;
  if (aWeight.w > 0.0) npcSkin += npcBone(aBone.w) * aWeight.w;
`

function onBones(mat: THREE.Material, people: { value: THREE.Texture }, under: boolean): void {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uPeople = people
    sh.vertexShader = HEAD + sh.vertexShader
      .replace('void main() {', `void main() {\n${SKIN}`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(mat3(npcSkin) * normal);')
      .replace('#include <begin_vertex>', 'vec3 transformed = (npcSkin * vec4(position, 1.0)).xyz;')
    if (under) sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
  if (aUnder > 0.0) {
    vec4 npcBack = projectionMatrix * vec4(mvPosition.xyz * (1.0 + aUnder * 0.1 / max(0.2, length(mvPosition.xyz))), 1.0);
    gl_Position.z = npcBack.z / npcBack.w * gl_Position.w;
  }`)
  }
  mat.customProgramCacheKey = () => (under ? 'eb-npc-under' : 'eb-npc')
}

interface Mover {
  act: ActId
  time: number
  was: ActId
  wasTime: number
  blend: number
}

/** Which people a set of draws shows: their places and rows. */
class List {
  readonly matrix: THREE.InstancedBufferAttribute
  readonly who: THREE.InstancedBufferAttribute
  rows: number[] = []

  constructor(most: number) {
    this.matrix = new THREE.InstancedBufferAttribute(new Float32Array(most * 16), 16).setUsage(THREE.DynamicDrawUsage)
    this.who = new THREE.InstancedBufferAttribute(new Float32Array(most), 1).setUsage(THREE.DynamicDrawUsage)
  }
}

interface Draw {
  mesh: THREE.InstancedMesh
  list: List
  tint: 'skin' | 'hair' | 'cloth' | 'sash' | null
}

const tintOf = (name: string): Draw['tint'] => name === 'skin' ? 'skin' : name === 'hair' ? 'hair' : name === 'coat' ? 'cloth' : name === 'wrap' || name === 'under' ? 'sash' : null
/** Too small to be missed from across the street. */
const SMALL = /^(eyes|metal|trim)/

export class Crowd {
  readonly group = new THREE.Group()
  private readonly body: Body
  private readonly looks: readonly Look[]
  private readonly quality: Quality
  private readonly palette: Float32Array<ArrayBuffer>
  private readonly texture: THREE.DataTexture
  private readonly near: List
  private readonly away: List
  private readonly worn: { list: List; rows: readonly number[]; during?: ActId }[] = []
  private readonly draws: Draw[] = []
  private readonly movers: Mover[]
  private readonly shapes: THREE.BufferGeometry[] = []
  private readonly materials: THREE.Material[] = []
  private readonly depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
  private readonly place = new Float32Array(16)

  constructor(body: Body, looks: readonly Look[], extras: readonly Extra[], trade: THREE.MeshStandardMaterial, quality: Quality, shadows: boolean) {
    this.body = body
    this.looks = looks
    this.quality = quality
    this.group.name = 'npc-crowd'
    const n = Math.max(1, looks.length)
    this.palette = new Float32Array(body.bones * 12 * n)
    this.texture = new THREE.DataTexture(this.palette, body.bones * 3, n, THREE.RGBAFormat, THREE.FloatType)
    const people = { value: this.texture }
    this.near = new List(n)
    this.away = new List(n)
    this.movers = looks.map(() => ({ act: 'idle', time: 0, was: 'idle', wasTime: 0, blend: 1 }))
    onBones(this.depth, people, false)
    this.materials.push(this.depth)

    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, list: List, tint: Draw['tint'], shadow: boolean, name: string): void => {
      const mesh = new THREE.InstancedMesh(geometry, material, n)
      mesh.name = `npc-${name}`
      mesh.instanceMatrix = list.matrix
      if (tint) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3)
      mesh.count = 0
      mesh.visible = false
      mesh.castShadow = shadows && shadow
      mesh.receiveShadow = true
      mesh.customDepthMaterial = this.depth
      // (they walk all over the city, and there are few draws: always sent)
      mesh.frustumCulled = false
      this.group.add(mesh)
      this.draws.push({ mesh, list, tint })
    }
    /** Its own copy of the attribute lists, sharing the numbers, with the list's rows beside them. */
    const shaped = (g: THREE.BufferGeometry, list: List): THREE.BufferGeometry => {
      const out = new THREE.BufferGeometry()
      out.setIndex(g.index)
      for (const [k, a] of Object.entries(g.attributes)) out.setAttribute(k, a)
      out.setAttribute('aWho', list.who)
      this.shapes.push(out)
      return out
    }
    for (const part of body.parts) {
      const mat = this.cloth(part, people)
      const tint = tintOf(part.name)
      const casts = !/^(eyes|hair|metal|trim)/.test(part.name)
      add(shaped(part.near, this.near), mat, this.near, tint, casts, part.name)
      if (!SMALL.test(part.name)) add(shaped(part.far, this.away), mat, this.away, tint, casts, `${part.name}-far`)
    }
    if (extras.length) {
      const mat = trade.clone()
      onBones(mat, people, false)
      this.materials.push(mat)
      for (const x of extras) {
        const list = new List(n)
        this.worn.push({ list, rows: x.rows, during: x.during })
        add(shaped(x.shape, list), mat, list, null, true, 'worn')
        x.shape.dispose()
      }
    }
  }

  private cloth(part: BodyPart, people: { value: THREE.Texture }): THREE.Material {
    const from = part.source
    const mat = new THREE.MeshStandardMaterial({
      name: `npc-${part.name}`,
      color: from.color, map: from.map,
      normalMap: from.normalMap, normalScale: from.normalScale,
      roughness: from.roughness, roughnessMap: from.roughnessMap,
      metalness: from.metalness, metalnessMap: from.metalnessMap,
      alphaTest: from.alphaTest, side: from.side,
    })
    onBones(mat, people, part.under)
    this.materials.push(mat)
    return mat
  }

  /** Once a frame, one entry a look, in the same order. */
  update(dt: number, people: readonly Shown[]): void {
    const order = people.map((_, i) => i).sort((a, b) => people[a].far - people[b].far)
    const near: number[] = []
    const away: number[] = []
    for (const i of order) {
      // (somebody who is near already stays so a little longer)
      const edge = CROWD.nearFrom[this.quality] * (this.near.rows.includes(i) ? 1.1 : 1)
      if (near.length < CROWD.near[this.quality] && people[i].far < edge) near.push(i)
      else away.push(i)
    }
    near.sort((a, b) => a - b)
    away.sort((a, b) => a - b)
    people.forEach((p, i) => this.pose(i, p, dt))
    this.fill(this.near, near, people)
    this.fill(this.away, away, people)
    const busy = (i: number): ActId => { const m = this.movers[i]; return m.blend < 0.5 ? m.was : m.act }
    for (const w of this.worn) this.fill(w.list, w.during ? w.rows.filter((i) => busy(i) === w.during) : w.rows, people)
    for (const { mesh, list } of this.draws) {
      mesh.count = list.rows.length
      mesh.visible = mesh.count > 0
    }
    this.texture.needsUpdate = true
  }

  private fill(list: List, rows: readonly number[], people: readonly Shown[]): void {
    const e = this.place
    rows.forEach((i, k) => {
      const p = people[i]
      const { tall } = this.looks[i]
      const s = Math.sin(p.yaw) * tall
      const c = Math.cos(p.yaw) * tall
      e.fill(0)
      e[0] = c; e[2] = -s; e[5] = tall; e[8] = s; e[10] = c
      e[12] = p.x; e[13] = p.y; e[14] = p.z; e[15] = 1
      list.matrix.array.set(e, k * 16)
    })
    list.matrix.needsUpdate = true
    if (rows.length === list.rows.length && rows.every((r, k) => r === list.rows[k])) return
    list.rows = [...rows]
    rows.forEach((i, k) => list.who.setX(k, i))
    list.who.needsUpdate = true
    for (const { mesh, list: l, tint } of this.draws) {
      if (l !== list || !tint || !mesh.instanceColor) continue
      rows.forEach((i, k) => mesh.instanceColor!.setXYZ(k, ...this.looks[i][tint]))
      mesh.instanceColor.needsUpdate = true
    }
  }

  private pose(i: number, p: Shown, dt: number): void {
    const { body } = this
    const m = this.movers[i]
    if (m.act !== p.act) {
      Object.assign(m, { was: m.act, wasTime: m.time, act: p.act, time: p.time, blend: 0 })
    }
    m.blend = Math.min(1, m.blend + dt / CROWD.blend)
    const pace = (a: BakedAct): number => (a.speed > 0.3 ? Math.min(1.7, Math.max(0.35, p.speed / a.speed / this.looks[i].tall)) : 1)
    // (a walk goes by the ground it covers; everything else by its own clock)
    m.time = body.acts[m.act].speed > 0 ? m.time + dt * pace(body.acts[m.act]) : p.time
    m.wasTime += dt
    const n = body.bones * 12
    const at = i * n
    lay(this.palette, at, n, body.acts[m.act], m.time, 1)
    if (m.blend < 1) {
      const k = m.blend * m.blend * (3 - 2 * m.blend)
      lay(this.palette, at, n, body.acts[m.was], m.wasTime, 1 - k)
    }
    if (Math.abs(p.look) > 0.01) {
      this.turn(at, body.neck.bone, body.neck.at, [body.neck.bone, ...body.head.with], p.look * 0.38)
      this.turn(at, body.head.bone, body.head.at, body.head.with, p.look * 0.62)
    }
  }

  /** Turn some bones about the upright through a joint. */
  private turn(at: number, joint: number, rest: THREE.Vector3, bones: readonly number[], yaw: number): void {
    const a = this.palette
    const j = at + joint * 12
    const x = a[j] * rest.x + a[j + 1] * rest.y + a[j + 2] * rest.z + a[j + 3]
    const z = a[j + 8] * rest.x + a[j + 9] * rest.y + a[j + 10] * rest.z + a[j + 11]
    const c = Math.cos(yaw)
    const s = Math.sin(yaw)
    for (const b of bones) {
      const o = at + b * 12
      a[o + 3] -= x
      a[o + 11] -= z
      for (let k = 0; k < 4; k++) {
        const vx = a[o + k]
        const vz = a[o + 8 + k]
        a[o + k] = c * vx + s * vz
        a[o + 8 + k] = c * vz - s * vx
      }
      a[o + 3] += x
      a[o + 11] += z
    }
  }

  info(): { draws: number; triangles: number } {
    let draws = 0
    let triangles = 0
    for (const { mesh } of this.draws) {
      if (!mesh.visible) continue
      draws++
      triangles += (mesh.geometry.index!.count / 3) * mesh.count
    }
    return { draws, triangles }
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const { mesh } of this.draws) mesh.dispose()
    for (const g of this.shapes) g.dispose()
    for (const m of this.materials) m.dispose()
    this.texture.dispose()
  }
}

/** Mix an act's bones at `t` over what is there, by `w` (1 replaces). */
export function lay(out: Float32Array, at: number, n: number, c: BakedAct, t: number, w: number): void {
  let u = t / c.seconds
  u = c.loop ? u - Math.floor(u) : Math.min(1, Math.max(0, u))
  const x = u * (c.frames - 1)
  const f = Math.min(c.frames - 2, Math.floor(x))
  const k = x - f
  const a = f * n
  const b = a + n
  const src = c.bones
  if (w >= 1) for (let i = 0; i < n; i++) out[at + i] = src[a + i] + (src[b + i] - src[a + i]) * k
  else for (let i = 0; i < n; i++) out[at + i] += (src[a + i] + (src[b + i] - src[a + i]) * k - out[at + i]) * w
}

const SKINS = [[1, 1, 1], [0.93, 0.87, 0.81], [0.8, 0.7, 0.62], [0.62, 0.5, 0.42], [1.03, 0.98, 0.95]] as const
const HAIRS = [[1, 1, 1], [0.55, 0.5, 0.48], [1.3, 1.02, 0.8], [2.4, 2.3, 2.2], [1.8, 1.25, 0.8]] as const
/** Washed, mended, dyed at home: over the faction's own cloth. */
const CLOTHS = [[1, 1, 1], [0.78, 0.76, 0.74], [0.95, 0.86, 0.74], [0.72, 0.8, 0.84], [1.08, 1.04, 0.96], [0.86, 0.74, 0.68], [0.76, 0.84, 0.72]] as const
const SASHES = [[1, 1, 1], [1.35, 0.8, 0.62], [0.7, 0.92, 1.2], [1.25, 1.1, 0.62], [0.75, 1.05, 0.72]] as const

/** No two neighbours alike; the same seed, the same people. */
export function looksFor(seed: number, count: number): Look[] {
  const rng = makeRng(Math.imul(seed | 0, 37) + 11)
  const first = CLOTHS.map(() => rng())
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rng() * list.length)]
  return Array.from({ length: count }, (_, i) => {
    const worn = 0.92 + rng() * 0.14
    const c = CLOTHS[(i + Math.floor(first[0] * CLOTHS.length)) % CLOTHS.length]
    return { skin: pick(SKINS), hair: pick(HAIRS), cloth: [c[0] * worn, c[1] * worn, c[2] * worn], sash: pick(SASHES), tall: 0.945 + rng() * 0.085 }
  })
}
