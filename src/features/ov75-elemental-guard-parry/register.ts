// Elemental guard timing (OV-75): every faction's guard keeps a time of its own, and a short bar at the player's feet shows
// how a press on Block was timed against the blow. Block is the one there is: no button, nothing on the page. See README.md.
import { toElement } from '../../bases/core/index.ts'
import { teamHex, type TeamColors } from '../../game/palette.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { surfaceAt } from '../../game/terrain.ts'
import { MoveRunner } from '../charged-techniques/seam.ts'
import type { FeaturePlugin } from '../types.ts'
import { TimingBar } from './bar.ts'
import { GuardWatch, type Me, type Runner } from './watch.ts'

/** Every match one player fights in. */
export const MODES: readonly string[] = ['duel', 'depth', 'trial', 'trial2', 'siege', 'conquest', 'stand', 'assault']

/** Gale's own colour is nearly white, as the notch and the line are: on the bar it is the green of its wind. */
const GALE = 0x7fcfc4

type Drive = typeof MoveRunner.prototype.drive

export interface GuardParry extends FeaturePlugin {
  /** for checks */
  readonly now: { readonly watch: GuardWatch; readonly bar: TimingBar } | null
}

export function createGuardParry(): GuardParry {
  let now: { watch: GuardWatch; bar: TimingBar } | null = null
  let on = false
  let broken = false
  let shown = 0
  // (asking for the settings makes a copy of them: once a change, not once a frame)
  let calm = false
  let numbers = true
  let colors: TeamColors = 'element'

  const stop = (): void => {
    on = false
    now?.watch.reset()
    now?.bar.clear()
  }

  return {
    id: 'ov75-elemental-guard-parry',
    label: 'Elemental guard timing',
    modes: MODES,

    mount(ctx) {
      const watch = new GuardWatch()
      const bar = new TimingBar(ctx.scene)
      now = { watch, bar }
      broken = false
      shown = 0
      const read = (): void => void ({ reduceMotion: calm, damageNumbers: numbers, teamColors: colors } = getSettings())
      read()
      const unheard = onSettingsChange(read)
      // No hook hands out the player's guard, so it is met where the match's runner passes it by, once a tick. This runs
      // inside the game's own tick: what goes wrong here must not stop that.
      const fail = (e: unknown): void => {
        broken = true
        stop()
        console.error('ov75-elemental-guard-parry is switched off', e)
      }
      const own = MoveRunner.prototype.drive
      const mine: Drive = function (this: MoveRunner, a, stick, live, dt) {
        const ours = on && stick !== null
        if (ours) try {
          watch.before(this as unknown as Runner, a as unknown as Me, live, dt)
        } catch (e) {
          fail(e)
        }
        const d = own.call(this, a, stick, live, dt)
        if (ours && on) try {
          watch.after(this as unknown as Runner)
        } catch (e) {
          fail(e)
        }
        return d
      }
      MoveRunner.prototype.drive = mine
      return () => {
        stop()
        unheard()
        // (somebody who has wrapped it after us goes on calling ours, which then only passes on)
        if (MoveRunner.prototype.drive === mine) MoveRunner.prototype.drive = own
        bar.dispose()
        now = null
      }
    },

    update(ctx, dt) {
      if (!now || broken) return
      const go = MODES.includes(ctx.mode) && ctx.phase === 'play'
      if (go !== on) {
        stop()
        on = go
      }
      if (!on || ctx.paused) return
      const { watch, bar } = now
      watch.idle += dt
      const { me, read } = watch
      if (read.n !== shown) {
        shown = read.n
        // (a reading of the fight like the damage numbers, so it goes with that setting)
        if (numbers) bar.show(read, watch.faction === 'gale' && colors === 'element' ? GALE : teamHex(toElement(watch.faction), colors))
      }
      if (!bar.live) return
      if (!me?.alive) bar.clear()
      else bar.update(dt, me.x, surfaceAt(me.x, me.z) + me.mv.y, me.z, calm)
    },

    onModeChange() {
      stop()
    },

    get now() {
      return now
    },
  }
}

export default createGuardParry()
