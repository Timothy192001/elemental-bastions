// The outfit saved in the Wardrobe on the hero who walks the city and holds its walls. The city keeps that hero to itself,
// so they are met where they are posed: `BaseHero.update` and `dispose` are wrapped while this feature is on. See README.md.
import { BaseHero } from '../../bases/hero/index.ts'
import type { FeaturePlugin } from '../types.ts'
import { Wearer, standsInCity, tailored, type Clothes } from './wearer.ts'

/** The wardrobe's code, fetched with the first walk. */
async function wardrobe(): Promise<Clothes<BaseHero>> {
  const [w, night] = await Promise.all([
    import('../../bases/city-expansion/hero-outfit-wardrobe/index.ts'),
    import('../../bases/city-expansion/night-lighting-plus/index.ts'),
  ])
  return {
    saved: w.loadOutfit,
    same: w.sameOutfit,
    plain: w.PLAIN_OUTFIT,
    dresser(hero) {
      const restore = tailored(hero.captain.lod.parts().flatMap((p) => p.mesh.material))
      const dresser = new w.HeroDresser(hero)
      return {
        apply: (outfit) => dresser.apply(outfit),
        dispose() {
          dresser.dispose()
          restore()
        },
      }
    },
    // (the moon's edge the body has already; a material that has it is passed over)
    light: (root) => void night.addMoonRimTo(root),
  }
}

/** `load`: where the clothes come from (the tests bring their own). */
export function createHeroWardrobeFeature(load: () => Promise<Clothes<BaseHero>> = wardrobe): FeaturePlugin & { readonly wearer: Wearer<BaseHero> | null } {
  let wearer: Wearer<BaseHero> | null = null
  let loading = false

  return {
    id: 'hero-wardrobe',
    label: 'Hero wardrobe',

    mount(ctx) {
      const mine = (wearer = new Wearer<BaseHero>())
      const proto = BaseHero.prototype
      const { update, dispose } = proto
      const posed = (proto.update = function (this: BaseHero, dt: number, level = 0): void {
        if (wearer === mine && ctx.mode === 'city' && standsInCity(this.root)) mine.meet(this)
        update.call(this, dt, level)
      })
      const gone = (proto.dispose = function (this: BaseHero): void {
        mine.leave(this)
        dispose.call(this)
      })
      return () => {
        wearer = null
        mine.undress()
        // (somebody may have wrapped it again after us: theirs stays, and ours only passes on)
        if (proto.update === posed) proto.update = update
        if (proto.dispose === gone) proto.dispose = dispose
      }
    },

    update(_ctx, dt) {
      wearer?.tick(dt)
    },

    onModeChange(_ctx, mode) {
      if (mode !== 'city' || loading || !wearer || wearer.clothes) return
      loading = true
      load().then((c) => {
        if (wearer) wearer.clothes = c
      }).catch((e) => console.warn('The wardrobe did not come:', e)) // (asked for again with the next walk)
        .finally(() => { loading = false })
    },

    /** Who wears what, for checks. */
    get wearer() {
      return wearer
    },
  }
}

export default createHeroWardrobeFeature()
