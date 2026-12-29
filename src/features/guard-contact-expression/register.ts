import type { CaptainState } from '../../game/captain.ts'
import { ramp } from '../../game/motion-math.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { FaceClock } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

interface Contact {
  blocks: number
  parries: number
  age: number
  parry: boolean
}

const plugin: FeaturePlugin = {
  id: 'guard-contact-expression',
  label: 'Brace on blocks and parries',
  mount() {
    let live = true
    let quiet = getSettings().reduceMotion
    const off = onSettingsChange(s => { quiet = s.reduceMotion })
    // The match shares a state object between fighters. Only a face owns
    // its previous counters, including when first seen mid-fight.
    const contacts = new WeakMap<FaceClock, Contact>()
    const step = FaceClock.prototype.step
    const brace = FaceClock.prototype.step = function (this: FaceClock, dt, state, cue) {
      const w = step.call(this, dt, state, cue)
      if (!live || !(dt > 0)) return w
      const s = state as Partial<CaptainState>
      const blocks = s.guardHits, parries = s.parries
      if (blocks === undefined || parries === undefined) return w
      const c = contacts.get(this)
      if (!c) {
        contacts.set(this, { blocks, parries, age: Infinity, parry: false })
        return w
      }

      const reset = blocks < c.blocks || parries < c.parries
      const parry = parries > c.parries
      const struck = parry || blocks > c.blocks
      c.blocks = blocks
      c.parries = parries
      // A broken guard gets the normal flinch. Never replay contact after
      // a counterattack, a change of wearer or reduced motion.
      if (reset || quiet || this.mood !== 'focus' || state.cast || state.charging || state.comboStep >= 0) {
        c.age = Infinity
        return w
      }
      if (struck) {
        c.age = 0
        c.parry = parry
      } else c.age += dt

      // Catch some tension on the impact frame itself, then ease out.
      // A deflection carries less force and frees the face sooner.
      const end = c.parry ? 0.14 : 0.24
      if (c.age >= end) return w
      const t = c.age / end
      const effort = (c.parry ? 0.4 : 1) * (0.55 + 0.45 * ramp(t, 0, 0.2)) * (1 - ramp(t, 0.25, 1))
      const close = 0.32 * effort
      w.lid += (1 - w.lid) * close
      w.lower *= 1 - close
      w.press += (1 - w.press) * effort
      w.inner -= 0.24 * effort
      return w
    }
    return () => {
      live = false
      off()
      if (FaceClock.prototype.step === brace) FaceClock.prototype.step = step
    }
  },
}

export default plugin
