import type { FactionId } from '../../bases/core/index.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { swap } from '../arena-combat-balance/listen.ts'
import { SurgeLine } from '../elemental-surge-ult/line.ts'
import surge, { type SurgeUlt } from '../elemental-surge-ult/register.ts'
import { FINISHER, FINISHERS, MODES } from '../elemental-surge-ult/rules.ts'
import type { FeaturePlugin } from '../types.ts'
import { SurgeEffects } from './effects.ts'

export const NAMES: Record<FactionId, string> = {
  flame: 'Inferno Tornado + Slam',
  stone: 'Tectonic Fissure & Boulder Surge',
  gale: 'Cyclone Vortex',
  tide: 'Crashing Tsunami Surge',
}

// The existing finisher owns the full-meter release, audio, cover and all field hits
// (including gates and towers). Listen on that single instance, never on other fighters.
export function createUltimates(source: SurgeUlt = surge): FeaturePlugin {
  const { finisher } = source.now
  let fx: SurgeEffects | null = null
  return {
    id: 'astra-elemental-surge-ultimates',
    label: 'Elemental Surge Ultimates',
    mount(ctx) {
      const effects = fx = new SurgeEffects(ctx.scene)
      effects.calm = getSettings().reduceMotion
      const settings = onSettingsChange(s => { effects.calm = s.reduceMotion })
      // Keep the existing status line. The ready prompt has room for the instruction
      // and the release has room for the full name, even on a narrow phone.
      const line = swap(SurgeLine.prototype, 'tell', original => function (this: SurgeLine, text) {
        if (finisher.on && text === FINISHERS[finisher.el].name) text = NAMES[finisher.el]
        else if (text.endsWith(' ready: hold a move to full')) text = 'Surge ready · Hold a move to full'
        original.call(this, text)
      })
      const stop = swap(finisher, 'step', original => function (this: typeof finisher, dt, ways, kit, told) {
        const starting = this.age === -FINISHER.gather
        original.call(this, dt, ways, kit, told)
        if (starting && this.on && ways.me) effects.cast(this, ways.me, kit)
      })
      return () => {
        stop()
        line()
        settings()
        effects.dispose()
        fx = null
      }
    },
    update(ctx, dt) {
      if (!fx?.active) return
      if (!MODES.has(ctx.mode) || ctx.phase !== 'play') fx.clear()
      else if (!ctx.paused) fx.update(finisher, dt)
    },
    onModeChange() {
      fx?.clear()
    },
  }
}

export default createUltimates()
