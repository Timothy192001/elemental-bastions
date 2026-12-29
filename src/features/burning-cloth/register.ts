// A fighter hit by fire burns: their cloth chars in patches with glowing, creeping edges. The whole coat used to turn one flat
// neon red, whatever its colour, for as long as they burned. Looks only. See README.md.
import { Material, type BufferGeometry, type MeshStandardMaterial, type SkinnedMesh } from 'three'
import { CaptainLod } from '../../game/captain.ts'
import type { FeaturePlugin } from '../types.ts'
import { tick, uvPerMetre } from './rules.ts'
import { burn } from './shading.ts'

const KEY = '|burning-cloth'
const time = { value: 0 }
let live = false
const fitted = new Map<Material, () => void>()

function fit(mesh: SkinnedMesh, geo: BufferGeometry, m: MeshStandardMaterial): void {
  if (fitted.has(m)) return
  const { onBeforeCompile: before, customProgramCacheKey: oldKey } = m
  // (three.js names a material's shader by the text of its patch unless told otherwise)
  const base = oldKey === Material.prototype.customProgramCacheKey ? before.toString() : null
  const metre = { value: 1 / uvPerMetre(mesh, geo) }
  let on = true
  const compile: Material['onBeforeCompile'] = (sh, renderer) => {
    before.call(m, sh, renderer)
    if (on) burn(sh, time, metre)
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
  id: 'burning-cloth',
  label: 'Cloth that burns',
  mount() {
    live = true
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
        if (part) fit(part.mesh, part.geo, coat)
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
  update(ctx, dt) {
    if (!ctx.paused) time.value = tick(time.value, dt)
  },
}

export default plugin
