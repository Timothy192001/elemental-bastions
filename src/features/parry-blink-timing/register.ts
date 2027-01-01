import type { GuardState } from '../../game/guard.ts'
import { KitRunner, type KitHost, type KitUnit } from '../../game/kit-run.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { HeroFace } from '../hero-facial-expressions/hero-face.ts'
import type { FeaturePlugin } from '../types.ts'

type Fighter = KitUnit & {
  figure?: { anim?: { root: HeroFace['root'] } }
  grd?: GuardState
}

// The pose is shared by successive fighters. Only look up the current
// wearer when a blink falls due, using the live window even on rapid taps.
function canParry(host: KitHost, root: HeroFace['root']): boolean {
  const units: readonly Fighter[] = host.units()
  for (let i = 0; i < units.length; i++) {
    const unit = units[i]
    if (unit.figure?.anim?.root !== root) continue
    const guard = unit.grd
    return !!guard && guard.holding && guard.parryT > 0
  }
  return false
}

const plugin: FeaturePlugin = {
  id: 'parry-blink-timing',
  label: 'Watch the incoming blow during a timed guard',
  mount(ctx) {
    let live = true, quiet = getSettings().reduceMotion
    const off = onSettingsChange(s => { quiet = s.reduceMotion })
    let host: KitHost | undefined
    const clear = KitRunner.prototype.clear
    const capture = KitRunner.prototype.clear = function (this: KitRunner) {
      clear.call(this)
      if (live) host = this['host']
    }

    const update = HeroFace.prototype.update
    const watch = HeroFace.prototype.update = function (this: HeroFace, dt, s, cue, show) {
      const clock = this.clock
      if (host && !quiet && dt > 0 && s.blocking && clock['blinkT'] < 0 && clock['nextBlink'] <= dt
        && ctx.phase === 'play' && s.alive && !s.stunned && !s.staggered && s.downT < 0
        && !cue?.won && canParry(host, this.root)) {
        // Keep a positive remainder after this step. A hit can still
        // trigger a startle inside the clock, and release spends the blink.
        clock['nextBlink'] = dt + Number.EPSILON
      }
      update.call(this, dt, s, cue, show)
    }
    return () => {
      live = false
      host = undefined
      off()
      if (HeroFace.prototype.update === watch) HeroFace.prototype.update = update
      if (KitRunner.prototype.clear === capture) KitRunner.prototype.clear = clear
    }
  },
}

export default plugin
