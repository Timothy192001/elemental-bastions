// Fire stands on the ground: every tall flame used to end in a straight line above it, so a burning fighter's shins were bare and a
// fireball hung in the air on a flat edge. In every match, and in the raid on the walkable base. Looks only: nothing runs in
// a frame. README.md.
import type { ShaderMaterial } from 'three'
import { Plumes } from '../../game/plume-visuals.ts'
import { plumes } from '../../game/plumes.ts'
import type { FeaturePlugin } from '../types.ts'
import { plant } from './shading.ts'

const plugin: FeaturePlugin = {
  id: 'rooted-flames',
  label: 'Fire that stands on the ground',

  mount() {
    const met = new WeakSet<Plumes>()
    const undo: (() => void)[] = []
    let on = true
    const meet = (cards: Plumes): void => {
      met.add(cards)
      const mat = (cards as unknown as { pool?: { mesh?: { material?: ShaderMaterial } } }).pool?.mesh?.material
      const back = mat?.isShaderMaterial ? plant(mat) : null
      if (back) undo.push(back)
      else console.warn('rooted-flames: the shader of the fire has changed; it stays as it is')
    }
    // the field's own, behind the loading screen, before its shader is made
    const field = plumes()
    if (field) meet(field)
    // the raid on the walkable base makes itself another, and tells it at once how many cards it may have
    const proto = Plumes.prototype
    const { setTier } = proto
    const mine: typeof setTier = function (this: Plumes, tier) {
      if (on && !met.has(this)) meet(this)
      setTier.call(this, tier)
    }
    proto.setTier = mine
    return () => {
      on = false
      // (somebody may have wrapped it again since: theirs stays, and ours only passes on)
      if (proto.setTier === mine) proto.setTier = setTier
      for (const back of undo.splice(0)) back()
    }
  },
}

export default plugin
