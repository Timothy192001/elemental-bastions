import * as T from 'three'
import { FACTION_COLORS, toElement, type FactionId } from '../../bases/core/index.ts'
import type { SiegeMatch, Stage3Host } from '../../bases/integration/stage3/index.ts'
import type { Tier } from '../../bases/integration/stage3/siege-world.ts'
import { CROWD_GAIT } from '../../game/army.ts'
import { GRIPS } from '../../game/crowd.ts'
import { companies, type Rank } from './field.ts'
import { closeKit, middleKit, distantKit, trenchKit, type Bake, type Fittings } from './kit.ts'
import { distant, uniform } from './materials.ts'

const walkSpeed = CROWD_GAIT.ground.walk
const gripSize = GRIPS * 16
const stream = (size: number, count: number) =>
  new T.InstancedBufferAttribute(new Float32Array(size * count), size).setUsage(T.DynamicDrawUsage)

function batch(g: T.BufferGeometry, m: T.Material, count: number, name: string) {
  const mesh = new T.InstancedMesh(g, m, count)
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.frustumCulled = false
  mesh.name = name
  mesh.count = 0
  return mesh
}

// Three clears each range list after uploading. Reuse its entry so the
// small close batches never upload hundreds of unused matrices and grips.
class Upload {
  readonly range = { start: 0, count: 0 }
  readonly mesh: T.InstancedMesh
  readonly attr: T.InstancedBufferAttribute
  constructor(mesh: T.InstancedMesh, attr: T.InstancedBufferAttribute) {
    this.mesh = mesh
    this.attr = attr
  }
  send() {
    if (!this.mesh.count) return
    this.range.count = this.mesh.count * this.attr.itemSize
    this.attr.updateRanges[0] = this.range
    this.attr.needsUpdate = true
  }
}

class Company {
  readonly close: T.InstancedMesh | null = null
  readonly middle: T.InstancedMesh
  readonly dye: T.Color
  readonly bake?: Bake
  readonly lead: number = 0
  readonly hands: T.InstancedBufferAttribute[] = []
  readonly pose: T.InstancedBufferAttribute
  readonly march: T.InstancedBufferAttribute
  constructor(faction: FactionId, attacker: FactionId, host: Stage3Host, count: number, fit: Fittings) {
    this.dye = new T.Color(FACTION_COLORS[faction].main)
    this.middle = batch(middleKit(faction), uniform(), count, faction + ' files')
    this.march = stream(4, count)
    this.middle.geometry.setAttribute('stride', this.march)
    this.pose = stream(4, count)
    const b = (host.crowd as unknown as { els?: Map<string, Bake> }).els?.get(toElement(faction))
    if (!b?.bands[1]?.meshes[0]?.material.userData.vat || !b.grips?.length) return
    this.bake = b
    this.close = batch(closeKit(b, faction, attacker, host.scene, fit), uniform(b), count, faction + ' veterans')
    this.close.geometry.setAttribute('stride', this.pose)
    for (const key of ['hand', 'guard', 'crown']) {
      const attr = stream(3, count)
      this.hands.push(attr)
      this.close.geometry.setAttribute(key, attr)
    }
    // Which fist leads the baked strike?
    let reach = -Infinity
    const s = b.spans.punch
    for (let j = 0; j < s.frames; j++) for (let k = 0; k < 2; k++) {
      const z = b.grips[((s.start + j) * GRIPS + k) * 16 + 14]
      if (z > reach) { reach = z; this.lead = k }
    }
  }
}

function shade() {
  const mat = new T.MeshBasicMaterial({ color: 0x21182a, transparent: true, opacity: 0.51, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })
  mat.customProgramCacheKey = () => 'siege-files-contact'
  mat.onBeforeCompile = s => {
    s.vertexShader = 'varying vec2 spot;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nspot = uv - .5;')
    s.fragmentShader = 'varying vec2 spot;\n' + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.a *= 1. - smoothstep(.01,.25,dot(spot,spot));')
  }
  return mat
}

export class Ranks {
  readonly root = new T.Group()
  readonly posts: Rank[]
  readonly far: T.InstancedMesh
  private readonly march: T.InstancedBufferAttribute
  readonly contact: T.InstancedMesh
  readonly sides: Company[]
  readonly levels: Uint8Array
  private readonly uploads: Upload[] = []
  private readonly view = new T.Frustum()
  private readonly matrix = new T.Matrix4()
  private time = 0
  constructor(m: SiegeMatch, h: Stage3Host, fit: Fittings) {
    this.root.name = 'siege-bf-crowd-soldiers'
    this.posts = companies(m.ground.field, h.surfaceAt)
    const count = this.posts.length
    this.levels = new Uint8Array(count).fill(1)
    const { attacker, defender } = m.o
    this.sides = [new Company(attacker, attacker, h, count, fit), new Company(defender, attacker, h, count, fit)]
    for (const side of this.sides) {
      if (side.close) this.root.add(side.close)
      this.root.add(side.middle)
    }
    this.far = batch(distantKit(), distant(), count, 'distant ranks')
    this.march = stream(2, count)
    this.far.geometry.setAttribute('march', this.march)
    this.far.instanceColor = stream(3, count)
    this.contact = batch(new T.PlaneGeometry(1.38, 1.05).rotateX(-Math.PI / 2), shade(), count, 'contact')
    const bank = batch(trenchKit(), new T.MeshLambertMaterial({ vertexColors: true }), count, 'trench breastworks')
    for (const p of this.posts) if (p.trench) {
      const z = p.z - 1.03
      bank.setMatrixAt(bank.count++, this.matrix.makeTranslation(p.x, h.surfaceAt(p.x, z), z))
    }
    this.root.add(this.far, this.contact)
    for (const mesh of this.root.children as T.InstancedMesh[]) {
      this.uploads.push(new Upload(mesh, mesh.instanceMatrix))
      if (mesh.instanceColor) this.uploads.push(new Upload(mesh, mesh.instanceColor))
      for (const attr of Object.values(mesh.geometry.attributes)) {
        if (attr instanceof T.InstancedBufferAttribute) this.uploads.push(new Upload(mesh, attr))
      }
    }
    this.root.add(bank)
  }

  update(dt: number, camera: T.Camera, tier: Tier, still: boolean) {
    if (!still) this.time += dt
    const time = this.time
    const low = tier === 'low'
    const density = low ? 2 : tier === 'high' ? 5 : 4
    const near = low ? 9 : tier === 'high' ? 19 : 14
    const far = low ? 44 : 60
    const eye = camera.position
    const planes = this.view.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)).planes
    const children = this.root.children as T.InstancedMesh[]
    // The final batch is static earthwork.
    for (let i = 0; i < children.length - 1; i++) children[i].count = 0
    ranks: for (let i = 0; i < this.posts.length; i++) {
      const p = this.posts[i]
      if (p.density >= density) continue
      const x = p.x, dir = p.direction, size = p.scale
      const t = Math.max(0, time - p.start)
      const distance = Math.min(t * 1.24, p.travel)
      const z = p.z + dir * distance
      const index = distance * 2 | 0
      const y = p.heights[index] + (index + 1 < p.heights.length ? p.heights[index + 1] - p.heights[index] : 0) * (distance * 2 - index)
      for (let j = 0; j < 6; j++) {
        const plane = planes[j], n = plane.normal
        if (n.x*x + n.y*(y + 1.25) + n.z*z + plane.constant < -1.65) continue ranks
      }
      const dx = x - eye.x, dy = y - eye.y, dz = z - eye.z
      const d2 = dx*dx + dy*dy + dz*dz
      const side = this.sides[dir > 0 ? 0 : 1]
      const last = this.levels[i]
      const edge = near + (last === 0 ? 1.5 : 0)
      const horizon = far + (last === 2 ? -3 : 2)
      const level = this.levels[i] = d2 > horizon*horizon ? 2 : side.close && d2 < edge*edge ? 0 : 1
      const mesh = level === 2 ? this.far : level === 1 ? side.middle : side.close!
      const slot = mesh.count++, o = slot * 16
      const a = mesh.instanceMatrix.array
      a[o] = a[o + 10] = dir * size
      a[o + 5] = size
      a[o + 12] = x
      a[o + 13] = y
      a[o + 14] = z
      const b = side.bake
      const walking = t > 0 && distance < p.travel
      const length = walking ? (b ? b.dur.walk * walkSpeed : 1.45) : 0
      const phase = walking ? p.phase + distance / (length * size) : p.phase
      if (level === 2) {
        this.march.array[slot * 2] = phase
        this.march.array[slot * 2 + 1] = length
        const rgb = this.far.instanceColor!.array
        rgb[slot * 3] = side.dye.r
        rgb[slot * 3 + 1] = side.dye.g
        rgb[slot * 3 + 2] = side.dye.b
        continue
      }
      if (d2 < 26 * 26) {
        const m = this.contact.instanceMatrix.array, at = this.contact.count++ * 16
        m[at + 12] = x
        m[at + 13] = y + 0.028
        m[at + 14] = z
      }
      const cycle = (time * 0.42 + p.phase) % 1
      const strike = p.fight && cycle < 0.37
      const hit = strike ? Math.sin(cycle * 8.49) : 0
      const pitch = (p.fight ? 0.65 : 0.12) + hit * 0.83 + 0.08 * Math.sin(time * 1.8 + p.phase * 6.28)
      const k = slot * 4
      if (!b || level === 1) {
        const gait = side.march.array
        gait[k] = phase
        gait[k + 1] = length
        gait[k + 2] = hit
        gait[k + 3] = pitch
        continue
      }
      const span = walking ? b.spans.walk : strike ? b.spans.punch : b.spans.idle
      const frame = walking ? phase * span.frames : strike ? cycle / 0.37 * (span.frames - 1) :
        (time / b.dur.idle + p.phase) * span.frames
      const f = frame | 0
      const first = span.start + f % span.frames
      const next = span.start + (f + 1) % span.frames
      const mix = frame - f
      const pose = side.pose.array
      pose[k] = first
      pose[k + 1] = next
      pose[k + 2] = mix
      pose[k + 3] = pitch
      for (let j = 0; j < 3; j++) {
        const w = j === 2 ? j : j ^ side.lead
        const from = first * gripSize + w * 16 + 12
        const to = next * gripSize + w * 16 + 12
        const anchor = side.hands[j].array
        for (let d = 0; d < 3; d++) anchor[slot * 3 + d] = b.grips[from + d] * (1 - mix) + b.grips[to + d] * mix
      }
    }
    for (let j = 0; j < this.uploads.length; j++) this.uploads[j].send()
  }

  info() {
    return { id: this.root.name, total: this.posts.length, counts: this.root.children.map(o => [o.name, (o as T.InstancedMesh).count]) }
  }

  dispose() {
    this.root.removeFromParent()
    for (const mesh of this.root.children as T.InstancedMesh<T.BufferGeometry, T.MeshBasicMaterial>[]) {
      mesh.dispose()
      mesh.geometry.dispose()
      mesh.material.map?.dispose()
      mesh.material.dispose()
    }
  }
}
