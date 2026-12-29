// The weathered stone in a running game: finds the arenas' stone as the world is built (before its shaders are compiled
// behind the loading screen), carves the tile once in short slices, and each frame eases the layers to what the arena,
// the weather and the hour ask for. Per frame it only writes numbers into uniforms that already exist.
import * as THREE from 'three'
import { currentMap } from '../../game/maps.ts'
import { getSettings, onSettingsChange, type Settings } from '../../game/settings.ts'
import { heightAt } from '../../game/terrain.ts'
import { WET } from '../../game/weather.ts'
import { carver, type StoneTile } from './carve.ts'
import { aimFor, copyLayers, KINDS, kindOf, newLayers, qualityOf, stepLayers, tileSize, type Layers, type StoneKind } from './rules.ts'
import { dress, FOOT, type SharedUniforms } from './shader.ts'

/** Milliseconds of carving a slice, and rows tried per slice before the clock is read again. */
const SLICE_MS = 6
const SLICE_ROWS = 8
/** How often the weather and the hour are asked again, seconds (they change seldom; a mode change asks at once). */
const ASK_EVERY = 1
/** Geometry larger than this gets no damp-foot heights (it would hold up the load). */
const FOOT_MOST = 240_000

function flatPicture(r: number, g: number, b: number, a: number): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.needsUpdate = true
  return t
}

/** The carved tile as two mipmapped, repeating pictures (data, not colour: they are read as numbers). */
export function tilePictures(tile: StoneTile, anisotropy: number): { a: THREE.DataTexture; b: THREE.DataTexture } {
  const make = (data: Uint8Array<ArrayBuffer>): THREE.DataTexture => {
    const t = new THREE.DataTexture(data, tile.size, tile.size, THREE.RGBAFormat, THREE.UnsignedByteType)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.magFilter = THREE.LinearFilter
    t.minFilter = THREE.LinearMipmapLinearFilter
    t.generateMipmaps = true
    t.anisotropy = anisotropy
    t.colorSpace = THREE.NoColorSpace
    t.needsUpdate = true
    return t
  }
  return { a: make(tile.colour), b: make(tile.surface) }
}

export interface StoneHost {
  readonly scene: THREE.Scene
  readonly renderer: THREE.WebGLRenderer | null
  readonly mode: string
  readonly phase: string
  hook<T = unknown>(name: string, ...args: unknown[]): T
}

export class StoneWeathering {
  readonly shared: SharedUniforms
  readonly kinds: Record<StoneKind, THREE.IUniform<THREE.Vector4>>
  /** the materials dressed now, and what takes each one's stone off again */
  readonly dressed = new Map<THREE.Material, () => void>()
  readonly now = newLayers()
  readonly aim = newLayers()
  /** the size carved last (or being carved) */
  size = 0
  private readonly flatA = flatPicture(128, 128, 128, 255)
  private readonly flatB = flatPicture(128, 128, 204, 128)
  private pictures: { a: THREE.DataTexture; b: THREE.DataTexture } | null = null
  private carving: ReturnType<typeof carver> | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private readonly watched = new Set<THREE.Object3D>()
  private settings: Settings = getSettings()
  private readonly stopSettings: () => void
  private mode = ''
  private phase = ''
  private map = ''
  private weather = 'clear'
  private hour = 'gold'
  private tier: string | undefined
  private askT = 0
  private disposed = false
  /** lab only: the stone as it was without this feature, to compare */
  private off = false
  private forced: Partial<Layers> | null = null

  constructor(private readonly host: StoneHost) {
    this.shared = {
      tLpsA: { value: this.flatA },
      tLpsB: { value: this.flatB },
      uLpsLayer: { value: new THREE.Vector4() },
      uLpsLife: { value: new THREE.Vector4(0, 0, 0, 1) },
      uLpsFar: { value: 40 },
    }
    const kind = (k: StoneKind): THREE.IUniform<THREE.Vector4> => {
      const l = KINDS[k]
      return { value: new THREE.Vector4(l.tile, l.colour, l.relief, l.layers) }
    }
    this.kinds = { dressed: kind('dressed'), small: kind('small'), rubble: kind('rubble') }
    this.stopSettings = onSettingsChange((s: Settings) => {
      this.settings = s
      this.carve()
    })
    this.carve()
    this.watch(host.scene)
  }

  // ---------------- finding the stone ----------------

  private watch(parent: THREE.Object3D): void {
    if (this.watched.has(parent)) return
    this.watched.add(parent)
    parent.addEventListener('childadded', this.added)
    parent.addEventListener('childremoved', this.removed)
    for (const child of parent.children) this.inspect(child, parent === this.host.scene)
  }

  private readonly added = (e: { child: THREE.Object3D; target: THREE.Object3D }): void => {
    this.inspect(e.child, e.target === this.host.scene)
  }

  private readonly removed = (e: { child: THREE.Object3D }): void => {
    e.child.traverse(this.unwatch)
  }

  private readonly unwatch = (o: THREE.Object3D): void => {
    if (!this.watched.has(o) || o === this.host.scene) return
    this.watched.delete(o)
    o.removeEventListener('childadded', this.added)
    o.removeEventListener('childremoved', this.removed)
  }

  /** A new part of the scene: dress its stone; a group straight under the scene is watched, for it may fill later. */
  private inspect(o: THREE.Object3D, top: boolean): void {
    if (this.disposed) return
    if (top && !(o instanceof THREE.Mesh) && o.type === 'Group') this.watch(o)
    o.traverse(this.look)
  }

  private readonly look = (o: THREE.Object3D): void => {
    if (!(o instanceof THREE.Mesh)) return
    const m = o.material
    if (!(m instanceof THREE.MeshStandardMaterial) || this.dressed.has(m)) return
    const kind = kindOf(m.customProgramCacheKey(), o.name)
    if (!kind) return
    if (!(o instanceof THREE.InstancedMesh)) footHeights(o)
    this.dressed.set(m, dress(m, this.shared, this.kinds[kind]))
    m.addEventListener('dispose', this.forget)
  }

  private readonly forget = (e: { target: THREE.Material }): void => {
    e.target.removeEventListener('dispose', this.forget)
    this.dressed.delete(e.target)
  }

  // ---------------- the tile ----------------

  /** Carves the tile at the size the quality asks for, unless it has that size already. */
  private carve(): void {
    if (this.disposed) return
    const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
    const size = tileSize(this.settings.quality, touch)
    if (size === this.size) return
    this.size = size
    this.carving = carver(size)
    if (this.timer === null) this.timer = setTimeout(this.slice, 0)
  }

  private readonly slice = (): void => {
    this.timer = null
    const c = this.carving
    if (!c || this.disposed) return
    const start = typeof performance === 'object' ? performance.now() : Date.now()
    let tile: StoneTile | null = null
    for (;;) {
      tile = c.next(SLICE_ROWS)
      const t = typeof performance === 'object' ? performance.now() : Date.now()
      if (tile || t - start > SLICE_MS) break
    }
    if (!tile) {
      this.timer = setTimeout(this.slice, 0)
      return
    }
    this.carving = null
    this.use(tile)
  }

  private use(tile: StoneTile): void {
    const r = this.host.renderer
    const aniso = r?.capabilities ? Math.min(8, r.capabilities.getMaxAnisotropy()) : 1
    const p = tilePictures(tile, aniso)
    // sent to the card now, while it is still the loading screen's time, not in the first frame that draws a stone
    try {
      r?.initTexture?.(p.a)
      r?.initTexture?.(p.b)
    } catch {
      // a lost context: three.js sends them when they are first drawn
    }
    this.pictures?.a.dispose()
    this.pictures?.b.dispose()
    this.pictures = p
    if (this.off) return
    this.shared.tLpsA.value = p.a
    this.shared.tLpsB.value = p.b
  }

  /** Lab pictures: the stone without (false) and with (true) this feature, with no new program either way. */
  compare(on: boolean): void {
    this.off = !on
    this.shared.tLpsA.value = on && this.pictures ? this.pictures.a : this.flatA
    this.shared.tLpsB.value = on && this.pictures ? this.pictures.b : this.flatB
  }

  /** Lab pictures: lay one set of layers at once, as a weather would (null: back to the arena's own). */
  force(layers: Partial<Layers> | null): void {
    this.forced = layers
    this.askT = ASK_EVERY
    this.map = '' // taken at once, as a new arena's look is
  }

  /** Whether the carved tile is in use (not the flat stand-ins). */
  get ready(): boolean {
    return this.pictures !== null && this.carving === null
  }

  /** Carves what is left at once (tests, tools). */
  finishNow(): void {
    const c = this.carving
    if (!c) return
    let tile: StoneTile | null = null
    while (!tile) tile = c.next(1 << 16)
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
    this.carving = null
    this.use(tile)
  }

  // ---------------- each frame ----------------

  frame(dt: number): void {
    const h = this.host
    const changed = h.mode !== this.mode || h.phase !== this.phase
    this.askT += dt
    if (changed || this.askT >= ASK_EVERY) this.ask(changed)
    stepLayers(this.now, this.aim, WET.value, dt)
    if (this.off) {
      this.shared.uLpsLayer.value.set(0, 0, 0, 0)
      this.shared.uLpsLife.value.set(0, 0, 0, 0)
      return
    }
    const n = this.now
    this.shared.uLpsLayer.value.set(n.wet, n.snow, n.scorch, n.dust)
    const q = qualityOf(this.settings.quality, this.tier)
    this.shared.uLpsLife.value.set(n.moss, n.wear, n.foot, q.tri)
    this.shared.uLpsFar.value = q.far
  }

  /** Reads the arena, the weather and the hour again; a new arena takes its look at once. */
  private ask(changed: boolean): void {
    const h = this.host
    this.askT = 0
    this.mode = h.mode
    this.phase = h.phase
    const def = currentMap()
    const map = def.id
    this.weather = this.read('weather', this.weather)
    this.hour = this.read('timeOfDay', this.settings.timeOfDay)
    if (changed) {
      const info = this.read<{ tier?: string } | null>('perfInfo', null)
      this.tier = info?.tier
    }
    aimFor(this.aim, map, this.weather, this.hour, def.court ?? null)
    if (this.forced) {
      Object.assign(this.aim, this.forced)
      copyLayers(this.now, this.aim)
    }
    if (map !== this.map) {
      this.map = map
      copyLayers(this.now, this.aim)
      this.now.wet = Math.max(this.aim.wet, WET.value)
    }
  }

  private read<T>(name: string, fallback: T): T {
    try {
      const v = this.host.hook<T>(name)
      return v === undefined ? fallback : v
    } catch {
      return fallback
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.stopSettings()
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
    this.carving = null
    for (const o of this.watched) {
      o.removeEventListener('childadded', this.added)
      o.removeEventListener('childremoved', this.removed)
    }
    this.watched.clear()
    for (const [m, undo] of this.dressed) {
      m.removeEventListener('dispose', this.forget)
      undo()
    }
    this.dressed.clear()
    this.pictures?.a.dispose()
    this.pictures?.b.dispose()
    this.pictures = null
    this.flatA.dispose()
    this.flatB.dispose()
  }
}

/** Each vertex's height above the ground under it, for the damp foot; done once a geometry, as it is first dressed. */
export function footHeights(mesh: THREE.Mesh): void {
  const g = mesh.geometry
  if (!(g instanceof THREE.BufferGeometry) || g.getAttribute(FOOT)) return
  const pos = g.getAttribute('position')
  if (!pos || pos.count > FOOT_MOST) return
  mesh.updateWorldMatrix(true, false)
  const e = mesh.matrixWorld.elements
  const out = new Float32Array(pos.count)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    const wx = e[0] * x + e[4] * y + e[8] * z + e[12]
    const wy = e[1] * x + e[5] * y + e[9] * z + e[13]
    const wz = e[2] * x + e[6] * y + e[10] * z + e[14]
    const above = Math.max(0, wy - heightAt(wx, wz))
    out[i] = 1 / (1 + above)
  }
  g.setAttribute(FOOT, new THREE.BufferAttribute(out, 1))
}
