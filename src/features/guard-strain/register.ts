import { BALANCE, isBroken, share, type BalanceState } from '../../game/balance.ts'
import { CombatRunner } from '../../game/combat-run.ts'
import { KitRunner, type KitUnit } from '../../game/kit-run.ts'
import { ramp } from '../../game/motion-math.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { listen } from '../duel-footwork-camera/fight.ts'
import { HeroFace } from '../hero-facial-expressions/hero-face.ts'
import { FaceClock } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

type Fighter = KitUnit & { figure?: { anim?: { root: HeroFace['root'] } } }
type Guard = { root: HeroFace['root']; bar?: BalanceState; tension: number }

// The pose input is shared, and captains can change hands between rounds.
// Match the live body to its bar without copying the roster or polling the HUD.
function barFor(root: HeroFace['root'], kit: KitRunner, fight: CombatRunner) {
  const units = kit['host'].units() as readonly Fighter[]
  for (let i = 0; i < units.length; i++) {
    const u = units[i]
    if (u.alive && u.figure?.anim?.root === root) return fight.bal.get(u.id)
  }
}

const plugin: FeaturePlugin = {
  id: 'guard-strain',
  label: 'Show Balance pressure in a raised guard',
  mount(ctx) {
    let live = true, quiet = getSettings().reduceMotion
    const off = onSettingsChange(s => { quiet = s.reduceMotion })
    const guards = new WeakMap<FaceClock, Guard>()
    let kit: KitRunner | undefined, fight: CombatRunner | undefined
    const forgetKit = listen(KitRunner.prototype, 'clear', self => { if (live) kit = self })
    const forgetFight = listen(CombatRunner.prototype, 'clear', self => { if (live) fight = self })
    const forgetFace = listen(HeroFace, 'find', (_, _args, face) => {
      if (live && face) guards.set(face.clock, { root: face.root, tension: 0 })
    })

    const step = FaceClock.prototype.step
    const brace = FaceClock.prototype.step = function (this: FaceClock, dt, s, cue) {
      const w = step.call(this, dt, s, cue)
      if (!live || !(dt > 0)) return w
      const g = guards.get(this)
      if (!g || (!s.blocking && !g.tension)) return w
      const mode = ctx.mode
      if (quiet || ctx.paused || ctx.phase !== 'play' || (mode !== 'duel' && mode !== 'trial' && mode !== 'trial2')
        || this.mood !== 'focus' || s.comboStep >= 0 || s.cast || s.charging || !kit || !fight?.depth || !fight.bal.size) {
        g.tension = 0
        return w
      }

      const bar = barFor(g.root, kit, fight)
      if (!bar || isBroken(bar)) {
        g.tension = 0
        return w
      }
      if (bar !== g.bar) {
        g.bar = bar
        g.tension = 0
      }

      // Start above the reset level, reaching full strain at the warning.
      // Let the brief contact squeeze show through as this builds underneath.
      const target = s.blocking ? ramp(share(bar), BALANCE.reset, BALANCE.warn) : 0
      g.tension += (target - g.tension) * (1 - Math.exp(-dt / (target > g.tension ? 0.11 : 0.08)))
      if (g.tension < 0.001 && !target) {
        g.tension = 0
        return w
      }
      const k = g.tension
      w.inner += 0.48 * k
      w.stretch += (1 - w.stretch) * 0.54 * k
      w.press += (1 - w.press) * 0.65 * k
      // Lift the lower lids into the space left by the blink.
      w.lower += (1 - w.lid - w.lower) * 0.55 * k
      return w
    }
    return () => {
      live = false
      kit = fight = undefined
      off()
      forgetFace()
      forgetFight()
      forgetKit()
      if (FaceClock.prototype.step === brace) FaceClock.prototype.step = step
    }
  },
}

export default plugin
