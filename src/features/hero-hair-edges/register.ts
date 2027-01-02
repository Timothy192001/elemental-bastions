// The edges of a fighter's hair: Flame's thin ends lie softly on the skin instead of a row of paper teeth, and Stone's cropped
// hair is stubble instead of a polished cap. Looks only: no button, nothing on the page, no bone or clip. README.md.
import { CaptainLod } from '../../game/captain.ts'
import { getSettings, onSettingsChange, type Settings } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { HairEdges, type Head } from './hair.ts'

const plugin: FeaturePlugin = {
  id: 'hero-hair-edges',
  label: 'Soft hairlines and stubble',

  mount() {
    const edges = new HairEdges()
    let on = true
    const settings = (s: Settings): void => {
      edges.soft = s.quality !== 'low'
    }
    settings(getSettings())
    const unsubscribe = onSettingsChange(settings)
    // A body's parts are asked for, or its level set, before it is first drawn: then its hair is still to be compiled.
    // (other features do their part of the hair the same way: ours goes over what is there and under what comes)
    const seen = new WeakSet<CaptainLod>()
    const lod = CaptainLod.prototype
    const { parts, set } = lod
    const read = (lod.parts = function (this: CaptainLod) {
      const all = parts.call(this)
      if (on && !seen.has(this) && all.length) {
        seen.add(this)
        edges.dress(this as unknown as Head, all)
      }
      return all
    })
    const level = (lod.set = function (this: CaptainLod, n: number) {
      if (on && !seen.has(this)) this.parts()
      set.call(this, n)
      if (on) edges.level(this as unknown as Head)
    })
    return () => {
      on = false
      unsubscribe()
      edges.dispose()
      // (somebody may have wrapped them again after us: theirs stay, and ours only pass on)
      if (lod.parts === read) lod.parts = parts
      if (lod.set === level) lod.set = set
    }
  },
}

export default plugin
