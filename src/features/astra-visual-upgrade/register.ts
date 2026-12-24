import * as THREE from 'three'
import { Surfaces } from '../../art/astra-3d/surfaces.ts'
import { toFaction, type FactionId } from '../../bases/core/index.ts'
import type { ElementId } from '../../game/elements.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { menuBackdrop } from './backdrop.ts'
import { finish } from './finish.ts'

type Undo = () => void

// Showcase swaps the fighter under the turntable. Defense adds a group to
// the city without changing feature mode. Respond to those two changes only.
function watch(ctx: FeatureContext, scene: THREE.Scene, maps: Surfaces, menu: boolean): Undo {
  if (menu) {
    const table = scene.children.find(o => o.children.some(child => child instanceof THREE.Mesh &&
      child.geometry instanceof THREE.CylinderGeometry && child.geometry.parameters.radiusTop === 0.77))
    if (!table) return () => {}
    let restore: Undo | undefined
    const clear = () => {
      restore?.()
      restore = undefined
    }
    const dress = () => {
      clear()
      const el = ctx.hook<{ fighter?: { el: ElementId } }>('hubInfo')?.fighter?.el ?? ctx.element
      restore = finish(table, toFaction(el), maps, true)
    }
    dress()
    table.addEventListener('childadded', dress)
    // Restore the original plinth map before Showcase disposes its assets.
    table.addEventListener('childremoved', clear)
    return () => {
      table.removeEventListener('childadded', dress)
      table.removeEventListener('childremoved', clear)
      clear()
    }
  }
  const faction = ctx.hook<{ faction: FactionId } | null>('cityInfo')?.faction ?? toFaction(ctx.element)
  const restore = finish(scene, faction, maps)
  let raid: Undo | undefined
  const added = ({ child }: { child: THREE.Object3D }) => {
    if (child.name !== 'city-defense') return
    raid?.()
    raid = finish(child, faction, maps)
  }
  const removed = ({ child }: { child: THREE.Object3D }) => {
    if (child.name !== 'city-defense') return
    raid?.()
    raid = undefined
  }
  for (const child of scene.children) added({ child })
  scene.addEventListener('childadded', added)
  scene.addEventListener('childremoved', removed)
  return () => {
    scene.removeEventListener('childadded', added)
    scene.removeEventListener('childremoved', removed)
    raid?.()
    restore()
  }
}

function mount(ctx: FeatureContext) {
  const backdrop = typeof document === 'undefined' ? null : menuBackdrop()
  const maps = new Surfaces()
  let mode = ''
  let warm: number | undefined
  let current: THREE.Scene | undefined
  let restore: Undo | undefined
  // Neither the city nor the turntable uses the field renderer. Chain the
  // Three scene callback, including any previously installed observers.
  const proto = THREE.Scene.prototype
  const own = Object.hasOwn(proto, 'onBeforeRender')
  const before = proto.onBeforeRender
  const observe: THREE.Scene['onBeforeRender'] = function (this: THREE.Scene, renderer, scene, camera, geometry, material, group) {
    before.call(this, renderer, scene, camera, geometry, material, group)
    if (scene === current || renderer === ctx.renderer || (mode !== 'city' && mode !== 'menu')) return
    const menu = mode === 'menu'
    if (!renderer.domElement.closest?.(menu ? '.ebhub-stage' : '.ebct-root')) return
    if (!menu && !scene.children.some(o => o.name === 'outpost')) return
    if (menu && !scene.children.some(o => o instanceof THREE.HemisphereLight)) return
    restore?.()
    current = scene
    restore = watch(ctx, scene, maps, menu)
  }
  proto.onBeforeRender = observe
  function enter(next: string) {
    if (mode === next) return
    restore?.()
    restore = current = undefined
    mode = next
    backdrop?.show(mode === 'menu')
    // Paint a tile at a time during loading. First draw can always fall
    // back to the same cache if a frame arrives before its idle callbacks.
    if (warm !== undefined) cancelIdleCallback(warm)
    warm = undefined
    if ((mode === 'city' || mode === 'menu') && typeof requestIdleCallback === 'function') {
      const city = mode === 'city'
      const faction = city ? ctx.hook<{ faction: FactionId } | null>('cityInfo')?.faction : toFaction(ctx.element)
      let tile = 0
      function prepare() {
        warm = undefined
        if (tile === 0) maps.weave()
        else if (faction) maps.get(faction, tile === 1 ? 0 : 1)
        if (faction && ++tile <= (city ? 2 : 1)) warm = requestIdleCallback(prepare)
      }
      warm = requestIdleCallback(prepare)
    }
  }
  function unhook() {
    if (proto.onBeforeRender !== observe) return
    if (own) proto.onBeforeRender = before
    else delete (proto as Partial<THREE.Scene>).onBeforeRender
  }
  return {
    enter,
    dispose() {
      enter('')
      // Later features can still hold the chain until their own disposal.
      if (proto.onBeforeRender === observe) unhook()
      else queueMicrotask(unhook)
      backdrop?.dispose()
      maps.dispose()
    },
  }
}

let live: ReturnType<typeof mount> | null = null
const plugin: FeaturePlugin = {
  id: 'astra-visual-upgrade',
  label: 'Faction materials and fortress backdrop',
  mount(ctx) {
    const instance = live = mount(ctx)
    return () => {
      instance.dispose()
      if (live === instance) live = null
    }
  },
  onModeChange(_ctx, mode) {
    live?.enter(mode)
  },
  update() {
    // Event driven. No polling, material edits or light changes per frame.
  },
}

export default plugin
