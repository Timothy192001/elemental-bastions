import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'surface-reentry',
  label: 'Keep field shaders intact across map changes',

  mount({ scene }) {
    // Three r170 reuses one child event per operation across all parents.
    // Building a canal or lava mesh inside a scene listener adds to another
    // group and clears the outer event's child before shimmer can read it.
    // Give each match scene notification its own copy, including nested ones.
    const own = Object.hasOwn(scene, 'dispatchEvent')
    const dispatch = scene.dispatchEvent
    const notify: typeof dispatch = function (this: typeof scene, event) {
      const child = event.type === 'childadded' || event.type === 'childremoved'
      dispatch.call(this, child ? { ...event } : event)
    }
    scene.dispatchEvent = notify
    return () => {
      if (scene.dispatchEvent !== notify) return
      if (own) scene.dispatchEvent = dispatch
      else delete (scene as Partial<typeof scene>).dispatchEvent
    }
  },
}

export default plugin
