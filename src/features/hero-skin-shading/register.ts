// Skin that looks like skin on the hero's face, neck and hands: warm where the blood is near, uneven, thin at the ears, and
// in soft shade under hood, brow, nose, chin, collar and cuffs. See README.md.
import * as THREE from 'three'
import { BaseHero } from '../../bases/hero/index.ts'
import type { FeaturePlugin } from '../types.ts'
import { SkinWearers } from './wearers.ts'

let on: SkinWearers<BaseHero> | null = null

/** The screens without a fighter of the player's on the match field. */
const OFF_FIELD: ReadonlySet<string> = new Set(['menu', 'city', 'visit', 'base'])

/** Calls `tell` before each picture of this one scene, and whoever listened there (or on every scene) as before. */
function beforePicture(scene: THREE.Scene, tell: () => void): () => void {
  const own = Object.hasOwn(scene, 'onBeforeRender') ? scene.onBeforeRender : null
  const mine: THREE.Scene['onBeforeRender'] = function (this: THREE.Object3D, ...args) {
    ;(own ?? THREE.Scene.prototype.onBeforeRender).apply(scene, args)
    tell()
  }
  scene.onBeforeRender = mine
  return () => {
    if (scene.onBeforeRender !== mine) return
    if (own) scene.onBeforeRender = own
    else delete (scene as Partial<THREE.Scene>).onBeforeRender
  }
}

const plugin: FeaturePlugin & { readonly wearers: SkinWearers<BaseHero> | null } = {
  id: 'hero-skin-shading',
  label: 'Hero skin shading',

  mount(ctx) {
    const mine = (on = new SkinWearers<BaseHero>())
    const unhook = beforePicture(ctx.scene, () => mine.drawn())
    const proto = BaseHero.prototype
    const { update, dispose } = proto
    const posed = (proto.update = function (this: BaseHero, dt: number, level = 0): void {
      update.call(this, dt, level)
      if (on === mine) mine.meet(this, dt)
    })
    const gone = (proto.dispose = function (this: BaseHero): void {
      mine.leave(this)
      dispose.call(this)
    })
    return () => {
      if (on === mine) on = null
      unhook()
      // (somebody may have wrapped them again after us: theirs stay, and ours only pass on)
      if (proto.update === posed) proto.update = update
      if (proto.dispose === gone) proto.dispose = dispose
      mine.dispose()
    }
  },

  update(ctx, dt) {
    if (!on || OFF_FIELD.has(ctx.mode)) return
    on.match(ctx.scene, ctx.player(), dt)
  },

  onModeChange(_ctx, mode) {
    if (OFF_FIELD.has(mode)) on?.leaveMatch()
  },

  /** Who is shaded, for checks. */
  get wearers() {
    return on
  },
}

export default plugin
