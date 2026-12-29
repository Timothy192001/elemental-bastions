// Who wears the sculpted gear, and how much of it shows. A fighter is met twice: where its animator steps (root and
// element) and where its level of detail is set (register.ts). The gear is built a fighter a frame at most, shared by
// every body of a kind, and from then on only a level is compared each frame: nothing is made per frame.
import * as THREE from 'three'
import { STARTER_OUTFITS } from '../../bases/hero/starter.ts'
import { dressGear } from '../../game/captain.ts'
import { BodyShape } from '../../game/gear-shape.ts'
import { sculpt, type Sculpted } from './build.ts'
import { FACTION_ELEMENT, FORGET, RECHECK, WAIT_MOST, WAIT_RETRY, SURFACE, SLOTS, anyPiece, castsShadow, detailFor, planFor, planKey, readDesign, type Detail, type GearElement } from './rules.ts'

/** What is needed of a `CaptainLod`. */
export interface LodLike {
  level: number
  parts(): { mesh: THREE.SkinnedMesh; geo: THREE.BufferGeometry }[]
}

/** Where a fighter is drawn: the game's renderer, camera and match field (a walkable base has a renderer of its own). */
export interface Stage {
  renderer: THREE.WebGLRenderer | null
  camera: THREE.Camera | null
  scene: THREE.Scene | null
}

interface Dressed {
  lod: LodLike
  root: THREE.Object3D
  body: THREE.SkinnedMesh
  mesh: THREE.SkinnedMesh
  mat: THREE.MeshStandardMaterial
  built: Sculpted
  /** the designer's gear key it was built for */
  design: string
  el: GearElement
  level: number
  detail: Detail
  ready: boolean
  /** seconds out of every scene */
  away: number
}

/** One 4 x 1 picture of roughness (green) and metalness (blue), one texel a surface. */
export function surfaceMap(): THREE.DataTexture {
  const data = new Uint8Array(SLOTS * 4)
  for (let i = 0; i < SLOTS; i++) {
    data[i * 4] = 255
    data[i * 4 + 1] = Math.round(SURFACE[i][0] * 255)
    data[i * 4 + 2] = Math.round(SURFACE[i][1] * 255)
    data[i * 4 + 3] = 255
  }
  const t = new THREE.DataTexture(data, SLOTS, 1, THREE.RGBAFormat)
  t.magFilter = t.minFilter = THREE.NearestFilter
  t.generateMipmaps = false
  t.needsUpdate = true
  return t
}

const designOf = (root: THREE.Object3D): string => ((root.userData.gear as { info?: { key?: string } } | undefined)?.info?.key ?? '')

/** The topmost object a thing hangs under. */
function topOf(o: THREE.Object3D): THREE.Object3D {
  let p = o
  while (p.parent) p = p.parent
  return p
}

export class Armoury {
  quality = 'auto'
  /** what is built, by kind of body, element and plan */
  private readonly made = new Map<string, Sculpted>()
  private readonly worn = new WeakMap<object, Dressed>()
  private readonly seen = new WeakSet<object>()
  private readonly elementOf = new WeakMap<THREE.Object3D, GearElement>()
  private readonly list: Dressed[] = []
  private readonly pending: LodLike[] = []
  /** fighters whose animator has not stepped yet (a body being measured or baked may never be one) */
  private readonly waiting: LodLike[] = []
  private readonly since = new WeakMap<object, number>()
  private clock = 0
  private retry = 0
  private readonly map = surfaceMap()
  private wait = 0
  /** bodies that gear cannot be fitted to, by their first geometry */
  private readonly unfit = new WeakSet<THREE.BufferGeometry>()
  failed = 0

  /** From the animator's step: this root is a fighter of this element. */
  meet(root: THREE.Object3D, element: string): void {
    const el = (element === 'earth' || element === 'water' || element === 'fire' || element === 'air' ? element : 'earth') as GearElement
    if (this.elementOf.get(root) !== el) this.elementOf.set(root, el)
  }

  /** From the level being set: the first time a fighter is seen it waits to be dressed; after that, its level shows. */
  level(lod: LodLike): void {
    const d = this.worn.get(lod)
    if (d) {
      if (d.level !== lod.level) this.show(d)
      return
    }
    if (this.seen.has(lod)) return
    this.seen.add(lod)
    this.pending.push(lod)
  }

  /** Every frame: dress at most one fighter, look again at designs now and then, let go of who has gone. */
  tick(dt: number, stage: Stage): void {
    this.clock += dt
    if (this.pending.length) this.next(stage)
    if ((this.retry -= dt) <= 0 && this.waiting.length) {
      this.retry = WAIT_RETRY
      for (let i = this.waiting.length - 1; i >= 0; i--) {
        const lod = this.waiting[i]
        if (this.clock - (this.since.get(lod) ?? 0) > WAIT_MOST) this.waiting.splice(i, 1)
        else if (this.hasRoot(lod)) {
          this.waiting.splice(i, 1)
          this.pending.push(lod)
        }
      }
    }
    if ((this.wait -= dt) > 0) return
    this.wait = RECHECK
    for (let i = this.list.length - 1; i >= 0; i--) {
      const d = this.list[i]
      const top = topOf(d.root)
      d.away = (top as THREE.Scene).isScene ? 0 : d.away + RECHECK
      if (d.away > FORGET) {
        this.undress(d)
        this.list.splice(i, 1)
        continue
      }
      // (the designer put something on or took it off, or the Harmonist's black went on)
      if (designOf(d.root) !== d.design || (d.root.userData.harmDone && d.el !== 'black')) {
        this.undress(d)
        this.list.splice(i, 1)
        this.worn.delete(d.lod)
        this.pending.push(d.lod)
      }
    }
  }

  /** Quality or shadows changed: every fighter shows what it now should. */
  refresh(): void {
    for (let i = 0; i < this.list.length; i++) {
      const d = this.list[i]
      d.mesh.castShadow = castsShadow(this.quality)
      d.level = -9
      this.show(d)
    }
  }

  private next(stage: Stage): void {
    while (this.pending.length) {
      const lod = this.pending.shift()!
      const r = this.tryDress(lod, stage)
      if (r === 'wait') {
        if (!this.since.has(lod)) this.since.set(lod, this.clock)
        this.waiting.push(lod)
      }
      if (r === 'done') return
    }
  }

  private hasRoot(lod: LodLike): boolean {
    const m = (lod as unknown as { meshes?: { mesh: THREE.Object3D }[] }).meshes?.[0]?.mesh
    let o: THREE.Object3D | null = m ?? null
    while (o && !this.elementOf.has(o)) o = o.parent
    return !!o
  }

  private tryDress(lod: LodLike, stage: Stage): 'done' | 'wait' | 'never' {
    const parts = lod.parts()
    if (!parts.length) return 'wait'
    const first = parts.reduce((a, b) => (b.mesh.skeleton.bones.length > a.mesh.skeleton.bones.length ? b : a))
    if (this.unfit.has(first.geo) || !first.mesh.parent) return this.unfit.has(first.geo) ? 'never' : 'wait'
    let root: THREE.Object3D | null = first.mesh
    while (root && !this.elementOf.has(root)) root = root.parent
    if (!root) return 'wait'
    try {
      const base = root.parent?.name.startsWith('base-hero-') ? root.parent.name.slice(10) : null
      const el: GearElement = root.userData.harmDone ? 'black' : base && FACTION_ELEMENT[base] ? FACTION_ELEMENT[base] : this.elementOf.get(root)!
      const design = designOf(root)
      const off = new Set<string>(base ? (STARTER_OUTFITS[base as keyof typeof STARTER_OUTFITS]?.leaveOff ?? []) : [])
      for (const h of ((root.userData.gear as { info?: { hidden?: string[] } } | undefined)?.info?.hidden ?? [])) off.add(h)
      const shape = new BodyShape(parts)
      if (off.size) for (let i = shape.skin.length - 1; i >= 0; i--) if (off.has(shape.skin[i].part)) shape.skin.splice(i, 1)
      const names = new Set<string>()
      for (const s of shape.skin) names.add(s.part)
      const plan = planFor(names, readDesign(design))
      const key = `${first.geo.uuid}|${el}|${planKey(plan)}|${[...off].sort().join(',')}`
      let built = this.made.get(key)
      if (!built) {
        const b = anyPiece(plan) ? sculpt(shape, el, plan, first.mesh.skeleton.bones.map((x) => x.name)) : null
        if (!b) {
          this.unfit.add(first.geo)
          return 'never'
        }
        this.made.set(key, (built = b))
      }
      this.wear(lod, root, first.mesh, built, design, el, stage)
      return 'done'
    } catch (e) {
      this.failed++
      console.warn('The sculpted gear could not be fitted:', e)
      this.unfit.add(first.geo)
      return 'never'
    }
  }

  private wear(lod: LodLike, root: THREE.Object3D, body: THREE.SkinnedMesh, built: Sculpted, design: string, el: GearElement, stage: Stage): void {
    const mat = new THREE.MeshStandardMaterial({ name: 'armour_sculpted', vertexColors: true, roughness: 1, metalness: 1, roughnessMap: this.map, metalnessMap: this.map, envMapIntensity: 0.85 })
    dressGear(root, [mat])
    const mesh = new THREE.SkinnedMesh(built.full, mat)
    mesh.name = 'sculpted-gear'
    mesh.castShadow = castsShadow(this.quality)
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    mesh.position.copy(body.position)
    mesh.quaternion.copy(body.quaternion)
    mesh.scale.copy(body.scale)
    body.parent!.add(mesh)
    mesh.bind(body.skeleton, body.bindMatrix)
    const d: Dressed = { lod, root, body, mesh, mat, built, design, el, level: -9, detail: 'none', ready: true, away: 0 }
    this.worn.set(lod, d)
    this.list.push(d)
    // (in a match the program is made off the main thread, while the gear waits unseen; a base draws with its own renderer)
    const { renderer, camera, scene } = stage
    if (renderer && camera && scene && topOf(root) === scene && renderer.compileAsync) {
      d.ready = false
      mesh.visible = false
      renderer.compileAsync(mesh, camera, scene).catch(() => undefined).then(() => {
        d.ready = true
        d.level = -9
        this.show(d)
      })
    }
    this.show(d)
  }

  private show(d: Dressed): void {
    d.level = d.lod.level
    const detail = d.ready ? detailFor(this.quality, d.level) : 'none'
    if (detail === d.detail) return
    d.detail = detail
    d.mesh.visible = detail !== 'none'
    if (detail !== 'none') d.mesh.geometry = detail === 'full' ? d.built.full : d.built.lite
  }

  private undress(d: Dressed): void {
    d.mesh.removeFromParent()
    d.mat.dispose()
  }

  /** Everything off, every shape freed. */
  dispose(): void {
    for (const d of this.list) this.undress(d)
    this.list.length = 0
    this.pending.length = 0
    this.waiting.length = 0
    for (const b of this.made.values()) {
      b.full.dispose()
      b.lite.dispose()
    }
    this.made.clear()
    this.map.dispose()
  }

  /** For checks. */
  info(): { fighters: number; pending: number; kinds: number; failed: number; worn: { el: string; detail: Detail; visible: boolean; triangles: { full: number; lite: number }; pieces: string[]; costs: Record<string, { full: number; lite: number }> }[] } {
    return {
      fighters: this.list.length,
      pending: this.pending.length + this.waiting.length,
      kinds: this.made.size,
      failed: this.failed,
      worn: this.list.map((d) => ({ el: d.el, detail: d.detail, visible: d.mesh.visible, triangles: d.built.triangles, pieces: d.built.pieces, costs: d.built.costs })),
    }
  }

  /** For pictures with and without it. */
  shown(on: boolean): void {
    for (const d of this.list) d.mesh.visible = on && d.detail !== 'none'
  }
}
