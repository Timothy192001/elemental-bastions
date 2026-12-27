// Fights that reward timing instead of a hammered button: Punch in time with the blows carries a flow of three, hammering it
// makes the hands slow and weak, Punch held down charges a blow of the element that breaks guards, and a strike, a guard-break
// and a guard beat one another in turn. The buttons there are; no new one, nothing on the page. See README.md.
import { AudioBus } from '../../game/audio.ts'
import { TACTICAL } from '../../game/combat/tactical-combat.ts'
import { GameFeel } from '../../game/feel.ts'
import { Input } from '../../game/input.ts'
import { KitRunner } from '../../game/kit-run.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { TellVisuals } from '../../game/tell-visuals.ts'
import { surfaceAt } from '../../game/terrain.ts'
import { follow, swap } from '../arena-combat-balance/listen.ts'
import { MoveRunner } from '../charged-techniques/seam.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Fight, type Drive, type Fighter } from './fight.ts'
import { FlowRing } from './ring.ts'

/** Every match in which the player has a fighter of their own. */
export const MODES: readonly string[] = ['duel', 'depth', 'trial', 'trial2', 'siege', 'conquest', 'stand', 'assault']

/** The game counts blows in a row itself and marks down the third, in time or not; here the third in time is the best one. */
const COUNTS = TACTICAL.flow as { spamFrom: number }
const NEVER = 99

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

export interface NonSpamCombat extends FeaturePlugin {
  /** for checks */
  readonly now: { readonly fight: Fight; readonly ring: FlowRing } | null
}

export function createNonSpamCombat(): NonSpamCombat {
  let now: { fight: Fight; ring: FlowRing } | null = null
  let calm = false
  let from = COUNTS.spamFrom
  let failed = false

  /** The rules hold, or the game is as it was. */
  const turn = (on: boolean): void => {
    if (!now || now.fight.on === on) return
    now.fight.reset()
    now.fight.on = on
    if (on) {
      from = COUNTS.spamFrom
      COUNTS.spamFrom = NEVER
    } else {
      COUNTS.spamFrom = from
      now.ring.clear()
    }
  }

  return {
    id: 'non-spam-elemental-combat',
    label: 'Timed strikes, charged strikes and guard-breaks',
    modes: MODES,

    mount(ctx) {
      let audio: AudioBus | null = null
      const ring = new FlowRing(ctx.scene, surfaceAt)
      const fight = new Fight(ring, () => (audio ??= audioOf(ctx)))
      now = { fight, ring }
      const read = (): void => void (calm = getSettings().reduceMotion)
      read()
      /** Ours runs inside the game's own calls: what goes wrong here must not stop them. */
      const fail = (e: unknown): void => {
        turn(false)
        fight.on = false
        failed = true
        console.error('non-spam-elemental-combat is switched off', e)
      }

      const offs = [
        onSettingsChange(read),
        swap(Input.prototype, 'sample', (own) => function (this: Input) {
          own.call(this)
          if (fight.on) fight.sampled(this)
        }),
        swap(KitRunner.prototype, 'update', (own) => function (this: KitRunner, dt) {
          own.call(this, dt)
          if (fight.on) fight.kit(this)
        }),
        swap(GameFeel.prototype, 'hitStop', (own) => function (this: GameFeel, s) {
          own.call(this, s)
          fight.holds(this)
        }),
        swap(TellVisuals.prototype, 'add', (own) => function (this: TellVisuals, id, kind, element, hitIn, time) {
          own.call(this, id, kind, element, hitIn, time)
          if (fight.on) fight.told(id, kind, hitIn)
        }),
        swap(MoveRunner.prototype, 'drive', (own) => function (this: MoveRunner, a, stick, live, dt) {
          const d = own.call(this, a, stick, live, dt)
          if (fight.on && stick) try {
            fight.drive(this, a as unknown as Fighter, !!stick.riding, live, dt, d as unknown as Drive)
          } catch (e) {
            fail(e)
          }
          return d
        }),
        swap(MoveRunner.prototype, 'punch', (own) => function (this: MoveRunner, a, h) {
          if (!fight.on) return own.call(this, a, h)
          const was = fight.punch(a, h)
          try {
            return own.call(this, a, h)
          } finally {
            h.damage = was
          }
        }),
        swap(MoveRunner.prototype, 'step', (own) => function (this: MoveRunner, dt) {
          if (fight.on) try {
            fight.step(this)
          } catch (e) {
            fail(e)
          }
          own.call(this, dt)
        }),
      ]
      failed = false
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
      if (now.fight.on && !ctx.paused) now.fight.draw(dt, calm)
    },

    onModeChange() {
      turn(false)
    },

    get now() {
      return now
    },
  }
}

export default createNonSpamCombat()
