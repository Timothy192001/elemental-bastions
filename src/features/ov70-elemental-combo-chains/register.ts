// Short elemental combo chains: three different attack moves, each cast just as the one before lets go, go off stronger, give
// breath back and end in a finisher. With the move buttons there are; no new one, nothing on the page. See README.md.
import { AudioBus } from '../../game/audio.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { follow, swap } from '../arena-combat-balance/listen.ts'
import { MoveRunner } from '../charged-techniques/seam.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Casts } from './casts.ts'
import { ChainRing } from './ring.ts'

/** Every match in which the player has the move buttons. */
export const MODES: readonly string[] = ['duel', 'depth', 'trial', 'trial2', 'siege', 'conquest', 'stand', 'assault']

/** The game's own sound, with its mute, sliders and limiter: no hook hands it out, but one asks it for its mixer. */
function audioOf(ctx: FeatureContext): AudioBus | null {
  let found: AudioBus | null = null
  const stop = follow(AudioBus.prototype, 'getMixer', (self) => void (found = self))
  try {
    ctx.hook('audioDebug')
  } catch {
    // (then it is silent)
  } finally {
    stop()
  }
  return found
}

export interface ComboChains extends FeaturePlugin {
  /** for checks */
  readonly now: { readonly casts: Casts; readonly ring: ChainRing } | null
}

export function createComboChains(): ComboChains {
  let now: { casts: Casts; ring: ChainRing } | null = null
  let calm = false
  let failed = false

  const turn = (on: boolean): void => {
    if (!now || now.casts.on === on) return
    now.casts.reset()
    now.casts.on = on
    now.ring.clear()
  }

  return {
    id: 'ov70-elemental-combo-chains',
    label: 'Elemental combo chains: casts in time',
    modes: MODES,

    mount(ctx) {
      let audio: AudioBus | null = null
      const ring = new ChainRing(ctx.scene)
      const casts = new Casts(ring, () => (audio ??= audioOf(ctx)))
      now = { casts, ring }
      failed = false
      const read = (): void => void (calm = getSettings().reduceMotion)
      read()
      const offs = [
        onSettingsChange(read),
        swap(MoveRunner.prototype, 'drive', (own) => function (this: MoveRunner, a, stick, live, dt) {
          const d = own.call(this, a, stick, live, dt)
          // (this runs inside the game's own call: what goes wrong here must not stop it)
          if (casts.on && stick) try {
            casts.after(this, a, live, dt, d.started)
          } catch (e) {
            turn(false)
            casts.on = false
            failed = true
            console.error('ov70-elemental-combo-chains is switched off', e)
          }
          return d
        }),
      ]
      return () => {
        turn(false)
        for (const off of offs.reverse()) off()
        ring.dispose()
        now = null
      }
    },

    update(ctx, dt) {
      if (!now) return
      turn(!failed && MODES.includes(ctx.mode) && ctx.phase === 'play')
      if (now.casts.on && !ctx.paused) now.casts.draw(dt, calm)
    },

    onModeChange() {
      turn(false)
    },

    get now() {
      return now
    },
  }
}

export default createComboChains()
