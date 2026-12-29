// Sculpted fighter gear: layered pauldrons, a war belt with its crest buckle, bracers with splints and straps, rolled boot
// cuffs, a stand-up collar and a short sheathed blade across the small of the back, fitted to each fighter's own body
// and bound to its bones, in the base and in every match. Looks only: no button, no bone or clip is touched. README.md.
import type * as THREE from 'three'
import { CaptainAnimator, CaptainLod, type CaptainState } from '../../game/captain.ts'
import { getSettings, onSettingsChange, type Settings } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Armoury, type Stage } from './wear.ts'

let on: Armoury | null = null

const plugin: FeaturePlugin & { readonly armoury: Armoury | null } = {
  id: 'astra-sculpted-fighter-gear',
  label: 'Sculpted fighter gear',

  mount() {
    const mine = (on = new Armoury())
    const settings = (s: Settings): void => {
      if (mine.quality === s.quality) return
      mine.quality = s.quality
      mine.refresh()
    }
    settings(getSettings())
    const unsubscribe = onSettingsChange(settings)
    // Every fighter is met where its animator steps (its root and element) and where its level of detail is set (in a
    // match by the game, in the base by the hero itself). Neither allocates.
    const anim = CaptainAnimator.prototype
    const lod = CaptainLod.prototype
    const { update } = anim
    const { set } = lod
    const stepped = (anim.update = function (this: CaptainAnimator, dt: number, s: CaptainState): void {
      if (on === mine) mine.meet((this as unknown as { root: THREE.Object3D }).root, this.element)
      update.call(this, dt, s)
    })
    const levelled = (lod.set = function (this: CaptainLod, level: number) {
      set.call(this, level)
      if (on === mine) mine.level(this)
    })
    return () => {
      if (on === mine) on = null
      unsubscribe()
      // (somebody may have wrapped them again after us: theirs stay, and ours only pass on)
      if (anim.update === stepped) anim.update = update
      if (lod.set === levelled) lod.set = set
      mine.dispose()
    }
  },

  update(ctx: FeatureContext, dt: number) {
    if (!on) return
    stage.renderer = ctx.renderer
    stage.camera = ctx.camera
    stage.scene = ctx.scene
    on.tick(dt, stage)
  },

  /** Who wears what, for checks. */
  get armoury() {
    return on
  },
}

const stage: Stage = { renderer: null, camera: null, scene: null }

export default plugin
