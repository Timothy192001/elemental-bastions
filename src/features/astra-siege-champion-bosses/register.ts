import type { FeaturePlugin } from '../types.ts'
import { busOf } from '../warrior-audio/runtime.ts'
import { nameChampions } from './names.ts'

let load: (() => void) | undefined

const plugin: FeaturePlugin = {
  id: 'astra-siege-champion-bosses',
  label: 'Sculpted faction siege champions',
  mount(ctx) {
    const restore = nameChampions()
    let live = true
    let remove: (() => void) | undefined
    const begin = () => {
      load = undefined
      import('./layer.ts').then(({ install }) => {
        if (live) remove = install(busOf(ctx))
      }).catch(error => {
        if (live) load = begin
        console.warn('Siege champion armor unavailable', error)
      })
    }
    load = begin
    return () => {
      live = false
      load = undefined
      remove?.()
      restore()
    }
  },
  onModeChange(_ctx, mode) {
    if (mode === 'base' || mode === 'city' || mode === 'siege') load?.()
  },
}

export default plugin
