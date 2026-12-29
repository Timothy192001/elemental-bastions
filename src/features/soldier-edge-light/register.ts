// Soldiers and fighters without white dots: edge light falls on a body's edges, no longer on single pixels all over it.
// A few sums in the shaders of what they wear, made with them behind the loading screen. See README.md.
import { InstancedMesh, Material, type MeshStandardMaterial, type Object3D } from 'three'
import { CaptainLod } from '../../game/captain.ts'
import type { FeaturePlugin } from '../types.ts'
import { steadyEdge } from './shading.ts'

const KEY = '|soldier-edge-light'
/** Read as three.js draws: a number, so switching it never makes a shader. */
const on = { value: 0 }
const fitted = new WeakSet<Material>()

/** A full fighter's head is smooth and seen from close by, and other features look after its light. */
const isHead = (name: string): boolean => /^(skin|hair|eyes)/.test(name)

function fit(m: MeshStandardMaterial): void {
  if (!m.isMeshStandardMaterial || fitted.has(m)) return
  fitted.add(m)
  const { onBeforeCompile: before, customProgramCacheKey: oldKey } = m
  // (three.js's own key is the text of `onBeforeCompile`, which is ours from here on)
  const base = oldKey === Material.prototype.customProgramCacheKey ? before.toString() : null
  m.onBeforeCompile = (sh, renderer) => {
    before.call(m, sh, renderer)
    steadyEdge(sh, on)
  }
  m.customProgramCacheKey = () => `${base ?? oldKey.call(m)}${KEY}`
  m.needsUpdate = true
}

/** A part of the crowd's soldiers (`crowd.ts`). */
const soldier = (o: Object3D): void => {
  if (o instanceof InstancedMesh && o.name.startsWith('crowd-')) fit(o.material as MeshStandardMaterial)
}
const joined = ({ child }: { child: Object3D }): void => soldier(child)

const plugin: FeaturePlugin = {
  id: 'soldier-edge-light',
  label: 'Clean edge light on soldiers',

  mount(ctx) {
    on.value = 1
    // the soldiers, element by element as they are baked behind the menu
    const crowd = ctx.scene.children.find((o) => o.name === 'crowd')
    crowd?.children.forEach(soldier)
    crowd?.addEventListener('childadded', joined)

    // the fighters: every renderer gets their meshes through `parts` in its warm-up, or `set` as they are first shown
    const seen = new WeakSet<CaptainLod>()
    const lod = CaptainLod.prototype
    const { parts, set } = lod
    const read = (lod.parts = function (this: CaptainLod) {
      const all = parts.call(this)
      if (on.value && !seen.has(this)) {
        seen.add(this)
        for (const { mesh } of all) {
          const m = mesh.material as MeshStandardMaterial
          if (!isHead(m.name)) fit(m)
        }
      }
      return all
    })
    const level = (lod.set = function (this: CaptainLod, n) {
      if (on.value && !seen.has(this)) read.call(this)
      set.call(this, n)
    })
    return () => {
      on.value = 0 // (everybody is drawn as before)
      crowd?.removeEventListener('childadded', joined)
      if (lod.parts === read) lod.parts = parts
      if (lod.set === level) lod.set = set
    }
  },
}

export default plugin
