import type { CaptainState } from '../../game/captain.ts'
import { COMBOS, type ComboState } from '../../game/combo.ts'
import { KitRunner, type KitHost, type KitUnit } from '../../game/kit-run.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { heightAt } from '../../game/terrain.ts'
import { landsAt, type Body } from '../combat-dodge-counter/incoming.ts'
import { HeroFace } from '../hero-facial-expressions/hero-face.ts'
import type { FeaturePlugin } from '../types.ts'

type Fighter = KitUnit & Body & { combo: ComboState; figure?: { anim?: { root: HeroFace['root'] } } }

// Match the visible wind-up in duel-eye-elevation. Only check the roster
// when a blink is due. The same pose input can serve either face.
function incoming(host: KitHost, root: HeroFace['root'], s: CaptainState): boolean {
  if (!s.grounded || s.calm || s.dodging || s.flying || Math.abs(s.lookYaw) >= 1.5) return false
  const pair = host.units() as readonly Fighter[]
  if (pair.length !== 2) return false
  const a = pair[0], b = pair[1]
  const me = a.figure?.anim?.root === root ? a : b.figure?.anim?.root === root ? b : null
  if (!me) return false
  const foe = me === a ? b : a
  if (!foe.alive || !(foe.swing >= 0) || foe.stunT > 0 || s.foeDist > foe.reach + me.radius) return false

  // The player's opening hit uses its element's timing even at step zero.
  const player = foe.role === 'player'
  const time = player ? foe.combo.t : foe.swing
  const at = player ? COMBOS[foe.faction][foe.combo.step]?.hitAt : landsAt(foe)
  if (!(time >= 0 && time < at && at - time <= 0.16)) return false
  const toward = (me.x - foe.x) * Math.sin(foe.yaw) + (me.z - foe.z) * Math.cos(foe.yaw)
  return toward > 0.35 * Math.max(0.1, s.foeDist)
    && Math.abs(heightAt(foe.x, foe.z) + foe.mv.y - s.baseY - s.height) <= 1.1
}

const plugin: FeaturePlugin = {
  id: 'duel-incoming-blink',
  label: 'Watch an incoming strike until contact',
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
      if (host && !quiet && dt > 0 && clock['blinkT'] < 0 && clock['nextBlink'] <= dt
        && ctx.phase === 'play' && !ctx.paused && (ctx.mode === 'duel' || ctx.mode === 'trial' || ctx.mode === 'trial2')
        && s.alive && !s.stunned && !s.staggered && s.downT < 0 && !cue?.won
        && !s.blocking && s.comboStep < 0 && !s.charging && !s.cast
        && incoming(host, this.root, s as CaptainState)) {
        // Keep the blink due on the first clear frame. A fresh hit can
        // still reset the timer inside the clock and startle immediately.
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
