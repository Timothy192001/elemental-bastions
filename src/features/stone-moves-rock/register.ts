// Stone's walls, slabs, boulders and spikes look like rock: they glittered black and white like sequins, with gold stripes.
// Looks only: no mesh, light or picture is added, nothing runs in a frame, and nothing is on the page. README.md.
import { Material, type Mesh, type MeshStandardMaterial, type Object3D } from 'three'
import { rockMaterial } from '../../game/earth-visuals.ts'
import type { FeaturePlugin } from '../types.ts'
import { settle } from './shading.ts'

const KEY = '|stone-moves-rock'
type Compile = Material['onBeforeCompile']
type Key = Material['customProgramCacheKey']

/** Lays the changes over the game's rock and every copy of it, those that are made later too, until `undo`. */
export function layRock(scene: Object3D): { undo: () => void; fitted: ReadonlySet<Material> } {
  const rock = rockMaterial()
  let live = true
  const fitted = new Set<Material>()
  const undo: (() => void)[] = []

  const over = (m: Material, before: Compile): Compile => (sh, renderer) => {
    before.call(m, sh, renderer)
    if (live) settle(sh)
  }
  // (three.js names a material's shader by the text of its patch unless told otherwise)
  const nameOf = (m: Material, key: Key, before: Compile): string => (key === Material.prototype.customProgramCacheKey ? before.toString() : key.call(m)) + (live ? KEY : '')

  /** A material whose look is finished. */
  const fit = (m: Material): void => {
    if (fitted.has(m)) return
    fitted.add(m)
    const { onBeforeCompile: before, customProgramCacheKey: oldKey } = m
    const compile = over(m, before)
    const key: Key = () => nameOf(m, oldKey, before)
    m.onBeforeCompile = compile
    m.customProgramCacheKey = key
    m.needsUpdate = true
    undo.push(() => {
      // (whoever has patched it since keeps their patch, and ours only passes on)
      if (m.onBeforeCompile === compile) m.onBeforeCompile = before
      if (m.customProgramCacheKey === key) m.customProgramCacheKey = oldKey
      m.needsUpdate = true
    })
  }

  /** A fresh copy: whoever made it is about to give it a look of its own, so ours goes round whatever it is given. */
  const follow = (m: Material): void => {
    let before: Compile = m.onBeforeCompile
    let compile = over(m, before)
    let oldKey: Key = m.customProgramCacheKey
    Object.defineProperties(m, {
      onBeforeCompile: { configurable: true, enumerable: true, get: () => compile, set: (f: Compile) => { before = f; compile = over(m, f) } },
      customProgramCacheKey: { configurable: true, enumerable: true, get: (): Key => () => nameOf(m, oldKey, before), set: (f: Key) => { oldKey = f } },
    })
  }

  fit(rock)
  // the copies that were made before the features came: they wear the same scan
  scene.traverse((o) => {
    const worn = (o as Mesh).material
    if (!worn) return
    for (const m of Array.isArray(worn) ? worn : [worn]) if ((m as MeshStandardMaterial).map === rock.map) fit(m)
  })
  const clone = function (this: Material): Material {
    const copy = (Object.getPrototypeOf(rock) as Material).clone.call(this)
    if (live) follow(copy)
    return copy
  }
  Object.defineProperty(rock, 'clone', { configurable: true, enumerable: false, writable: true, value: clone })

  return {
    fitted,
    undo: () => {
      live = false
      if (Object.hasOwn(rock, 'clone') && rock.clone === clone) delete (rock as { clone?: unknown }).clone
      for (const f of undo.reverse()) f()
      fitted.clear()
    },
  }
}

const plugin: FeaturePlugin = {
  id: 'stone-moves-rock',
  label: 'Stone’s rock looks like rock',
  mount: (ctx) => layRock(ctx.scene).undo,
}

export default plugin
