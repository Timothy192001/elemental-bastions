import { Mesh, Scene, type Object3D } from 'three'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import type { FeaturePlugin } from '../types.ts'
import { Contacts } from './contacts.ts'
import { Layers } from './layers.ts'

export class Polish {
  readonly scene: Scene
  private readonly layers = new Layers()
  private readonly contacts?: Contacts
  private readonly detach?: () => void
  private dirty = true
  private closed = false
  private readonly holders = new Set<Object3D>()
  private readonly added = ({ child }: { child: Object3D }) => {
    if (this.contacts) this.dirty = true
    else child?.traverse(this.visit)
  }
  private readonly removed = ({ child }: { child: Object3D }) => {
    if (this.contacts) this.dirty = true
    else if (child?.children.length) child.traverse(this.release)
  }
  private readonly release = (object: Object3D) => {
    if (this.holders.delete(object)) object.removeEventListener('childadded', this.added)
  }
  private readonly visit = (object: Object3D) => {
    if (object instanceof Mesh) this.layers.apply(object)
    if (this.contacts) this.contacts.watch(object)
    // A match figure can receive its rig later, or borrow one from the pool.
    // Watch just that holder. A new effect must not rescan the whole field.
    else if (object.name === 'body' && object.parent?.parent?.parent === this.scene) {
      this.holders.add(object.parent)
      object.parent.addEventListener('childadded', this.added)
    }
  }

  constructor(scene: Scene, city: boolean) {
    this.scene = scene
    if (city) {
      const contacts = this.contacts = new Contacts()
      scene.add(contacts.mesh)
      // Matrices are current here, including crowds posed after CityWorld.
      const prior = Object.hasOwn(scene, 'onBeforeRender') ? scene.onBeforeRender : null
      const before: Scene['onBeforeRender'] = (r, s, c, g, m, group) => {
        const parent = prior ?? Scene.prototype.onBeforeRender
        parent.call(scene, r, s, c, g, m, group)
        if (this.closed) return
        this.refresh()
        contacts.draw()
      }
      scene.onBeforeRender = before
      this.detach = () => {
        if (scene.onBeforeRender !== before) return
        if (prior) scene.onBeforeRender = prior
        else delete (scene as Partial<Scene>).onBeforeRender
      }
    }
    scene.addEventListener('childadded', this.added)
    scene.addEventListener('childremoved', this.removed)
    this.refresh()
  }

  refresh(force = false): void {
    if (this.closed || (!force && !this.dirty)) return
    this.dirty = false
    this.contacts?.reset()
    this.scene.traverse(this.visit)
  }

  dispose(): void {
    if (this.closed) return
    this.closed = true
    this.scene.removeEventListener('childadded', this.added)
    this.scene.removeEventListener('childremoved', this.removed)
    this.holders.forEach(this.release)
    this.detach?.()
    this.contacts?.dispose()
    this.layers.dispose()
  }
}

let active: Polish | undefined
let phase = ''
const cityMode = (mode: string) => mode === 'city' || mode === 'visit'
function clear(): void {
  active?.dispose()
  active = undefined
}

const plugin: FeaturePlugin = {
  id: 'astra-art-polish-v3',
  label: 'Character and courtyard material detail',
  mount(ctx) {
    // The first city step follows dressing and precedes shader warm-up.
    const proto = CityWorld.prototype
    const { update, dispose } = proto
    let live = true
    const step: CityWorld['update'] = function (this: CityWorld, dt, player, camera, renderer) {
      update.call(this, dt, player, camera, renderer)
      if (!live || !cityMode(ctx.mode)) return
      if (active?.scene !== this.scene) {
        clear()
        active = new Polish(this.scene, true)
      } else active.refresh()
    }
    const close = function (this: CityWorld) {
      if (live && active?.scene === this.scene) clear()
      dispose.call(this)
    }
    proto.update = step
    proto.dispose = close
    return () => {
      live = false
      if (proto.update === step) proto.update = update
      if (proto.dispose === close) proto.dispose = dispose
      clear()
    }
  },
  onModeChange(ctx, mode) {
    clear()
    phase = ctx.phase
    // Match fighters already have contact shadows on the field.
    if (!cityMode(mode) && mode !== 'menu' && mode !== 'base') active = new Polish(ctx.scene, false)
  },
  update(ctx) {
    if (active?.scene === ctx.scene) active.refresh(phase !== ctx.phase)
    phase = ctx.phase
  },
}
export default plugin
