import { BaseHero } from '../../bases/hero/index.ts'
import type { FeaturePlugin } from '../types.ts'
import { LivingMotion } from './living-motion.ts'
import { finishHero } from './materials.ts'

function enhance(hero: BaseHero) {
  const motion = new LivingMotion(hero)
  const finish = finishHero(hero, motion.face.eyes)
  return {
    motion,
    step(dt: number, defense: boolean) {
      motion.apply(dt, defense)
      const tint = hero.look.skinTint
      finish?.tint.setRGB(tint[0], tint[1], tint[2])
    },
    dispose(leaving = false) {
      motion.restore()
      finish?.finishes.dispose(leaving)
    },
  }
}

// The walker is a direct child of the city scene. Other BaseHeroes include
// merchants, preview rooms and the source models for the army bake.
function district(hero: BaseHero): string | undefined {
  const siblings = hero.root.parent?.children
  if (!siblings) return
  for (const o of siblings) {
    if (o.visible && (o.name === 'outpost' || o.name === 'city' || o.name === 'defend')) return o.name
  }
}

const plugin: FeaturePlugin = {
  id: 'astra-character-realism',
  label: 'Character realism',
  mount(ctx) {
    const proto = BaseHero.prototype
    const { update, dispose } = proto
    const actors = new Map<BaseHero, ReturnType<typeof enhance>>()
    let active = true
    const posed = proto.update = function (this: BaseHero, dt: number, level = 0) {
      if (!active || !(dt > 0)) return update.call(this, dt, level)
      let actor = actors.get(this)
      actor?.motion.restore()
      update.call(this, dt, level)
      if (ctx.mode !== 'city' || level > 1) return
      const view = district(this)
      if (!view) return
      if (!actor) {
        actor = enhance(this)
        actors.set(this, actor)
      }
      actor.step(dt, view === 'defend')
    }
    const gone = proto.dispose = function (this: BaseHero) {
      actors.get(this)?.dispose(true)
      actors.delete(this)
      dispose.call(this)
    }
    return () => {
      active = false
      for (const actor of actors.values()) actor.dispose()
      actors.clear()
      if (proto.update === posed) proto.update = update
      if (proto.dispose === gone) proto.dispose = dispose
    }
  },
}

export default plugin
