import type { BalanceState } from '../../game/balance.ts'
import { CombatRunner } from '../../game/combat-run.ts'
import { GUARD } from '../../game/guard.ts'
import { KitRunner, type KitUnit } from '../../game/kit-run.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { listen } from '../duel-footwork-camera/fight.ts'
import { HeroFace } from '../hero-facial-expressions/hero-face.ts'
import { FACE, type BodyState } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

type Fighter = KitUnit & { hitsN: number; figure?: { anim?: { root: HeroFace['root'] } } }
type Recoil = { fighter: Fighter; fight: CombatRunner; bar: BalanceState; hits: number; duration: number }

const plugin: FeaturePlugin = {
  id: 'parried-striker-focus',
  label: 'Regain eye contact after a melee parry',
  mount(ctx) {
    let live = true, quiet = getSettings().reduceMotion
    let kit: KitRunner | undefined
    let recoils = new WeakMap<HeroFace['root'], Recoil>()
    const views = new WeakMap<BodyState, BodyState>()
    const off = onSettingsChange(s => {
      quiet = s.reduceMotion
      if (quiet) recoils = new WeakMap()
    })
    const forget = listen(KitRunner.prototype, 'clear', runner => {
      if (!live) return
      kit = runner
      recoils = new WeakMap()
    })

    // Only a melee parry carries a striker. Find their model once at
    // contact, before the shared pose input is reused for either fighter.
    const detach = listen(CombatRunner.prototype, 'balanceParry', (fight, [, attacker, perfect]) => {
      if (!live || !kit || !attacker || !fight.depth || quiet || ctx.paused || ctx.phase !== 'play') return
      const bar = fight.bal.get(attacker.id)
      if (!bar || bar.flurryT !== 0 || bar.brokenT > 0) return
      const units = kit['host'].units() as readonly Fighter[]
      for (let i = 0; i < units.length; i++) {
        const fighter = units[i]
        if (fighter.id !== attacker.id) continue
        const root = fighter.figure?.anim?.root
        const duration = perfect ? GUARD.perfectStagger : GUARD.parryStagger
        if (root) recoils.set(root, { fighter, fight, bar, hits: fighter.hitsN, duration })
        break
      }
    })

    const update = HeroFace.prototype.update
    const recover = HeroFace.prototype.update = function (this: HeroFace, dt, s, cue, show) {
      const recoil = live && dt > 0 ? recoils.get(this.root) : undefined
      if (recoil && !ctx.paused) {
        const { fighter, fight, bar, hits, duration } = recoil
        // Both timers start together. Further pressure resets only 'since'.
        // A new round replaces the bar, even if the same fighter returns.
        if (ctx.phase !== 'play' || !fight.depth || !s.stunned || !s.alive || s.hurt || s.staggered || s.downT >= 0 || cue?.won
          || fighter.figure?.anim?.root !== this.root || fighter.hitsN !== hits || fight.bal.get(fighter.id) !== bar
          || bar.brokenT > 0 || bar.since !== bar.flurryT || bar.flurryT > duration + 1e-6) {
          recoils.delete(this.root)
        } else if (bar.flurryT >= FACE.flinch / 2) {
          // Keep the impact squeeze, then let the existing lids and gaze
          // ease back to focus. The body still serves its full stun.
          let view = views.get(s)
          if (!view) {
            view = Object.create(s, { stunned: { value: false } }) as BodyState
            views.set(s, view)
          }
          return update.call(this, dt, view, cue, show)
        }
      }
      update.call(this, dt, s, cue, show)
    }
    return () => {
      live = false
      kit = undefined
      off()
      detach()
      forget()
      if (HeroFace.prototype.update === recover) HeroFace.prototype.update = update
    }
  },
}

export default plugin
