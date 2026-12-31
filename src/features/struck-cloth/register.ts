// A fighter who is hit keeps the colour and the folds of their coat: a blow lights it for a moment, ice leaves rime on it. The
// whole coat used to turn one flat peach, or one flat pale blue, whatever its colour. Looks only. See README.md.
import { Material, type MeshStandardMaterial } from 'three'
import { CaptainLod } from '../../game/captain.ts'
import { uvPerMetre } from '../burning-cloth/rules.ts'
import type { FeaturePlugin } from '../types.ts'
import { strike } from './shading.ts'

const KEY = '|struck-cloth'
const fitted = new Map<Material, () => void>()

function fit(m: MeshStandardMaterial, metre: { value: number }): void {
  if (fitted.has(m)) return
  const { onBeforeCompile: before, customProgramCacheKey: oldKey } = m
  // (three.js names a material's shader by the text of its patch unless told otherwise)
  const base = oldKey === Material.prototype.customProgramCacheKey ? before.toString() : null
  let on = true
  const compile: Material['onBeforeCompile'] = (sh, renderer) => {
    before.call(m, sh, renderer)
    if (on) strike(sh, metre)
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

const plugin: FeaturePlugin = {
  id: 'struck-cloth',
  label: 'Cloth that is struck or frosted',
  mount() {
    let live = true
    // Every renderer asks a captain for its meshes in the warm-up (`parts`), or picks a level as it first shows them (`set`):
    // both before their shaders are made.
    const seen = new WeakSet<CaptainLod>()
    const lod = CaptainLod.prototype
    const { parts, set } = lod
    const read = (lod.parts = function (this: CaptainLod) {
      const all = parts.call(this)
      if (live && !seen.has(this)) {
        seen.add(this)
        // the game lights one material of a body, its coat
        const coat = (this as unknown as { body: MeshStandardMaterial | null }).body
        const part = coat && all.find((p) => p.mesh.material === coat)
        if (part) fit(coat, { value: 1 / uvPerMetre(part.mesh, part.geo) })
      }
      return all
    })
    const level = (lod.set = function (this: CaptainLod, n) {
      if (live && !seen.has(this)) read.call(this)
      set.call(this, n)
    })
    return () => {
      live = false
      if (lod.parts === read) lod.parts = parts
      if (lod.set === level) lod.set = set
      for (const off of [...fitted.values()]) off()
    }
  },
}

export default plugin
