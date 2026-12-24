// Faction atmosphere: the day and night of `src/art/faction-tokens.ts` on the walkable city and its Defend, and the
// settings drawer's Shadows and Particles made to work, there and in a match. See README.md.
import type { TimeOfDay } from '../../bases/city-details/lighting-atmosphere/presets.ts'
import type { FactionId } from '../../bases/core/types.ts'
import { plumes } from '../../game/plumes.ts'
import type { FeaturePlugin } from '../types.ts'
import { FactionAtmosphere } from './runtime.ts'

let on: FactionAtmosphere | null = null

const plugin: FeaturePlugin = {
  id: 'faction-atmosphere',
  label: 'Faction atmosphere',

  mount(ctx) {
    let button: HTMLElement | null = null
    const mine = (on = new FactionAtmosphere(ctx, {
      owns: (r) => !!r.domElement.parentElement?.classList.contains('ebct-root'),
      label() {
        if (!button?.isConnected) button = document.querySelector('.ebct-top [data-do="time"]')
        return button?.textContent ?? null
      },
      hour: () => ctx.hook<{ faction: FactionId; time: TimeOfDay } | null>('cityInfo'),
    }, plumes))
    let gone = false
    let stop: (() => void) | null = null
    // (the drawer's one store; it comes in the drawer's own download)
    import('../../bases/city-expansion/graphics-settings-menu/index.ts').then(({ PARTICLE_SHARE, baseSettings }) => {
      if (gone) return
      const tell = (): void => {
        const { shadows, particles } = baseSettings.get()
        mine.wish({ shadows, particles: PARTICLE_SHARE[particles] })
      }
      stop = baseSettings.onChange((_now, changed) => {
        if (changed.includes('shadows') || changed.includes('particles')) tell()
      })
      tell()
    }).catch((e) => console.error('faction atmosphere: no settings', e))
    return () => {
      gone = true
      stop?.()
      mine.dispose()
      if (on === mine) on = null
    }
  },

  update() {
    on?.update()
  },

  onModeChange(_ctx, mode) {
    on?.enter(mode === 'city')
  },
}

export default plugin
