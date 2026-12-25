// Three loadouts a faction in every save slot (outfit, aura, weapon), changed with one tap in the Wardrobe and at the War
// Gate, and the aura on the hero of the city. See README.md. The rest is fetched with the first walk or look at the base.
import { BaseHero } from '../../bases/hero/index.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { Loadouts } from './live.ts'

/** `load`: where the running part comes from (the tests bring their own). */
export function createLoadoutFeature(load: () => Promise<Pick<typeof import('./live.ts'), 'Loadouts'>> = () => import('./live.ts')): FeaturePlugin & { readonly live: Loadouts | null } {
  let mounted: object | null = null
  let live: Loadouts | null = null
  let loading = false

  const fetch = (ctx: FeatureContext): void => {
    const mine = mounted
    if (live || loading || !mine) return
    loading = true
    load().then((m) => {
      if (mounted === mine) live = new m.Loadouts(ctx)
    }).catch((e) => console.warn('The loadouts did not come:', e)) // (asked for again with the next walk)
      .finally(() => { loading = false })
  }

  return {
    id: 'hero-loadout-presets',
    label: 'Hero loadouts',

    mount(ctx) {
      const mine = (mounted = {})
      // (on the window before the city and the base's screens listen there)
      const key = (e: KeyboardEvent): void => live?.key(e)
      addEventListener('keydown', key, true)
      addEventListener('keyup', key, true)
      const proto = BaseHero.prototype
      const { update, dispose } = proto
      /** a hero whose aura failed goes on without */
      let failed: BaseHero | null = null
      const posed = (proto.update = function (this: BaseHero, dt: number, level = 0): void {
        if (mounted === mine && live && ctx.mode === 'city' && this !== failed) {
          try {
            live.auras.meet(this, dt)
          } catch (e) {
            console.warn('The aura could not be shown:', e)
            failed = this
          }
        }
        update.call(this, dt, level)
      })
      const gone = (proto.dispose = function (this: BaseHero): void {
        if (mounted === mine) live?.auras.leave(this)
        dispose.call(this)
      })
      return () => {
        if (mounted === mine) mounted = null
        removeEventListener('keydown', key, true)
        removeEventListener('keyup', key, true)
        live?.dispose()
        live = null
        // (somebody may have wrapped it again after us: theirs stays, and ours only passes on)
        if (proto.update === posed) proto.update = update
        if (proto.dispose === gone) proto.dispose = dispose
      }
    },

    update(_ctx, dt) {
      live?.frame(dt)
    },

    onModeChange(ctx, mode) {
      if (mode === 'city' || mode === 'base') fetch(ctx)
    },

    /** The running part, for checks. */
    get live() {
      return live
    },
  }
}

export default createLoadoutFeature()
