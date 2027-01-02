// The dust of Stone's blows and the water of Tide's lie on a fighter's clothes in patches. The game laid them over the whole
// outfit as one even film, which left a hero grey for the rest of a fight against Stone. Looks only. See README.md.
import { Material, type Mesh, type Object3D } from 'three'
import { CaptainLod } from '../../game/captain.ts'
import type { FeaturePlugin } from '../types.ts'
import { wear } from './shading.ts'

const KEY = '|war-worn-cloth'
const fitted = new Map<Material, () => void>()

function fit(m: Material): void {
  // (`captain.ts` notes on a material that it shows a fighter's marks)
  if (!m.userData.marks || fitted.has(m)) return
  const { onBeforeCompile: before, customProgramCacheKey: oldKey } = m
  // (three.js names a material's shader by the text of its patch unless told otherwise)
  const base = oldKey === Material.prototype.customProgramCacheKey ? before.toString() : null
  let on = true
  const compile: Material['onBeforeCompile'] = (sh, renderer) => {
    before.call(m, sh, renderer)
    if (on) wear(sh)
  }
  const key = (): string => (base ?? oldKey.call(m)) + (on ? KEY : '')
  const off = (): void => {
    on = false
    // (whoever has patched it since keeps their patch, and ours only passes on)
    if (m.onBeforeCompile === compile) m.onBeforeCompile = before
    if (m.customProgramCacheKey === key) m.customProgramCacheKey = oldKey
    m.removeEventListener('dispose', off)
    fitted.delete(m)
    m.needsUpdate = true
  }
  m.onBeforeCompile = compile
  m.customProgramCacheKey = key
  m.addEventListener('dispose', off)
  fitted.set(m, off)
  m.needsUpdate = true
}

function dress(o: Object3D): void {
  const { material } = o as Mesh
  if (!material) return
  if (Array.isArray(material)) material.forEach(fit)
  else fit(material)
}

const plugin: FeaturePlugin = {
  id: 'war-worn-cloth',
  label: 'Dust and damp lie on clothes in patches',
  mount(ctx) {
    let live = true
    // Every renderer asks a fighter for its meshes in the warm-up (`parts`), or picks a level as it first shows them (`set`):
    // both before their shaders are made.
    const seen = new WeakSet<CaptainLod>()
    const bodies = new WeakSet<Object3D>()
    // (armour and wraps are put on beside the body's meshes, some of them later; a body that is thrown away takes its listener along)
    const put = ({ child }: { child: Object3D }): void => { if (live) dress(child) }
    const lod = CaptainLod.prototype
    const { parts, set } = lod
    const read = (lod.parts = function (this: CaptainLod) {
      const all = parts.call(this)
      if (live && !seen.has(this)) {
        seen.add(this)
        for (const { mesh } of all) {
          dress(mesh)
          const body = mesh.parent
          if (!body || bodies.has(body)) continue
          bodies.add(body)
          body.children.forEach(dress)
          body.addEventListener('childadded', put)
        }
      }
      return all
    })
    const level = (lod.set = function (this: CaptainLod, n) {
      if (live && !seen.has(this)) read.call(this)
      set.call(this, n)
    })
    // (the hero's sash hangs in the field, not on the body; it mounts before this)
    const sash = ctx.scene?.getObjectByName('hero-waist-sash')
    if (sash) dress(sash)
    return () => {
      live = false
      if (lod.parts === read) lod.parts = parts
      if (lod.set === level) lod.set = set
      for (const off of [...fitted.values()]) off()
    }
  },
}

export default plugin
