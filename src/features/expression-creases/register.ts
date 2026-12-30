// Skin that folds where a face moves: lines between knitted brows, over a forehead in pain, at the corners of narrowed eyes
// and beside a smile or bared teeth. The face's shape already moved (hero-facial-expressions and the layers over it), under
// skin that stayed as smooth as at rest. Only follows what is shown: no clock, mood or timing of its own.
//  - rules.ts: how deep each fold is; shading.ts: what it looks like.
//  - every fighter with a sculpted face, in the walkable base and in a match. Each body has a skin material of its own.
//  - one program from the warm-up on. A smooth face, and one too far off to see folds on, skips the sums.
import { Material, MeshStandardMaterial } from 'three'
import { CaptainLod } from '../../game/captain.ts'
import { HeroFace } from '../hero-facial-expressions/hero-face.ts'
import type { FeaturePlugin } from '../types.ts'
import { Creases } from './rules.ts'
import { crease, on } from './shading.ts'

const KEY = '|expression-creases'
/** (not in `userData`: a copy of a material would take a dead copy of it along) */
const folds = new WeakMap<Material, Creases>()

function fit(m: Material): void {
  if (!(m instanceof MeshStandardMaterial) || !m.userData.heroSkin || !m.map || folds.has(m)) return
  const own = new Creases()
  folds.set(m, own)
  const { onBeforeCompile: before, customProgramCacheKey: oldKey } = m
  const base = oldKey === Material.prototype.customProgramCacheKey ? before.toString() : null
  m.onBeforeCompile = (sh, renderer) => {
    before.call(m, sh, renderer)
    crease(sh, own.depth)
  }
  m.customProgramCacheKey = () => (base ?? oldKey.call(m)) + KEY
  m.needsUpdate = true
}

const plugin: FeaturePlugin = {
  id: 'expression-creases',
  label: 'Skin that folds with the face',
  mount() {
    let live = true
    on.value = 1
    // every renderer gets its captains' meshes through `parts` in its warm-up, or `set` as they are first shown
    const seen = new WeakSet<CaptainLod>()
    const lod = CaptainLod.prototype
    const { parts, set } = lod
    const read = (lod.parts = function (this: CaptainLod) {
      const all = parts.call(this)
      if (live && !seen.has(this)) {
        seen.add(this)
        for (const { mesh } of all) fit(mesh.material as Material)
      }
      return all
    })
    const level = (lod.set = function (this: CaptainLod, n) {
      if (live && !seen.has(this)) read.call(this)
      set.call(this, n)
    })

    // the mesh of a face whose skin folds; its material is asked for anew, for a wardrobe may change it
    type Worn = HeroFace['worn'][number]
    const skins = new WeakMap<HeroFace, Worn>()
    const find = (face: HeroFace): Worn | undefined => {
      const worn = face['worn'].find((w) => (w.mesh.material as Material).userData?.heroSkin)
      if (worn) skins.set(face, worn)
      return worn
    }
    const face = HeroFace.prototype
    const { update, dispose } = face
    const show = (face.update = function (this: HeroFace, dt, s, cue, near) {
      update.call(this, dt, s, cue, near)
      if (!live) return
      const worn = skins.get(this) ?? find(this)
      if (worn) folds.get(worn.mesh.material as Material)?.step(dt, worn.shown)
    })
    // (a body whose face was taken off has the shared one again, at rest)
    const leave = (face.dispose = function (this: HeroFace) {
      const worn = skins.get(this)
      if (worn) folds.get(worn.mesh.material as Material)?.clear()
      dispose.call(this)
    })

    return () => {
      live = false
      on.value = 0 // (the programs stay and draw smooth skin)
      if (lod.parts === read) lod.parts = parts
      if (lod.set === level) lod.set = set
      if (face.update === show) face.update = update
      if (face.dispose === leave) face.dispose = dispose
    }
  },
}

export default plugin
