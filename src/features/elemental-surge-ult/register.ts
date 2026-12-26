// Elemental surge finisher: combos and parries fill a thin line on the stamina bar in Duel, Trial and the sieges. Full, the
// next move that is held to its full charge takes the faction's finisher along: Tide Maelstrom, Stone Quake, Flame Nova, Gale
// Cyclone. No button. See README.md.
import { toElement, type FactionId } from '../../bases/core/index.ts'
import { AudioBus } from '../../game/audio.ts'
import type { ComboCount } from '../../game/combo-count.ts'
import { ComboHud } from '../../game/combo-hud.ts'
import type { Cue } from '../../game/element-sfx.ts'
import { GuardWalls } from '../../game/guard-wall.ts'
import { chargeElement, chargeNow } from '../../game/hold-charge.ts'
import { getSettings } from '../../game/settings.ts'
import { surfaceAt } from '../../game/terrain.ts'
import { follow } from '../arena-combat-balance/listen.ts'
import { FieldWays, MoveRunner, inside } from '../charged-techniques/seam.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { beside } from './beside.ts'
import { Finisher, type Kit, type Told } from './finisher.ts'
import { SurgeLine } from './line.ts'
import { FinisherLooks, type Tier } from './looks.ts'
import { FINISHER, FINISHERS, MODES, Surge } from './rules.ts'

/** What is heard besides the game's own charge and finish of the element: as the blow lands, and as it lets go. */
const SOUND: Readonly<Record<FactionId, readonly [Cue, Cue]>> = { tide: ['pull', 'wave'], stone: ['quake', 'crumble'], flame: ['boom', 'flame'], gale: ['rustle', 'thump'] }

/** The game's own sound, and with it its mute, its sliders and its limiter: no hook hands it out, but one asks it for its mixer. */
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

const loadKit = (): Promise<Kit> => import('../../bases/city-expansion/elemental-ultimate-surge/index.ts')

export interface SurgeUlt extends FeaturePlugin {
  /** for checks */
  readonly now: { readonly surge: Surge; readonly finisher: Finisher; readonly looks: FinisherLooks | null; thrown: number }
}

export function createSurgeUlt(load: () => Promise<Kit> = loadKit): SurgeUlt {
  const surge = new Surge()
  const finisher = new Finisher()
  const ways = new FieldWays()
  const aim = { yaw: 0, far: -1 }
  const view = chargeNow.match
  let kit: Kit | null = null
  let looks: FinisherLooks | null = null
  let line: SurgeLine | null = null
  let audio: AudioBus | null = null
  let ctx: FeatureContext | null = null
  let loading = false
  let tierT = 0
  let calm = false
  /** the last blow of the row that was counted, and the last throw that was looked at */
  let since = 99
  let throws = 0
  let blows = 0
  /** seconds until hits count again after a finisher */
  let quiet = 0
  let thrown = 0

  const told: Told = {
    burst(f) {
      looks?.burst(f, kit!)
      audio?.element(SOUND[f.el][0], 1.8)
      audio?.comboFinish(toElement(f.el))
    },
    flung(f) {
      looks?.flung(f)
      audio?.element(SOUND[f.el][1], 1.8)
    },
  }
  const forget = (): void => {
    surge.clear()
    finisher.stop()
    looks?.clear()
    since = 99
    quiet = 0
    throws = view.throws
    blows = view.blows
  }
  const off = (e: unknown): void => {
    ctx = null
    forget()
    line?.hide()
    console.error('elemental-surge-ult is switched off', e)
  }
  /** These run inside the game's own calls: they must never stop them. */
  const safe = (run: () => void): void => {
    if (!ctx || !MODES.has(ctx.mode)) return
    try {
      run()
    } catch (e) {
      off(e)
    }
  }

  /** The looks come with the first fight and are ready long before the first finisher. */
  const fetch = (c: FeatureContext): void => {
    loading = true
    load().then(async (k) => {
      if (ctx !== c) return
      const made = new FinisherLooks(k, c.scene, surfaceAt)
      kit = k
      looks = made
      await made.warm(c.renderer, c.camera, c.scene)
    }).catch((e) => {
      console.warn('elemental-surge-ult: the finishers could not be loaded', e)
      loading = false // (no network: the next match asks again)
      if (kit) off(e)
    })
  }

  return {
    id: 'elemental-surge-ult',
    label: 'Elemental surge finisher',

    mount(c) {
      ctx = c
      line = new SurgeLine()
      audio = audioOf(c)
      forget()
      const undo = [
        follow(MoveRunner.prototype, 'beginOpen', forget),
        beside(MoveRunner.prototype, 'drive', (self, _f, _stick, live) => {
          // (a charged move has gone off: its blow, not the start of the throw)
          if (view.blows === blows) return
          blows = view.blows
          if (view.throws === throws) return
          throws = view.throws
          safe(() => {
            if (!live || !looks?.ready || finisher.on || !ways.at(self) || !surge.release(view.thrown)) return
            ways.move = inside(self).sides[0].f.state.id ?? 'ground-pound'
            ways.aim(aim)
            finisher.begin(ways, view.thrownEl, aim.yaw, aim.far)
            thrown++
            audio?.charge(toElement(view.thrownEl))
            line?.tell(FINISHERS[view.thrownEl].name)
          })
        }),
        beside(MoveRunner.prototype, 'step', (self, dt: number) => {
          ways.at(self) // (who the player is, once a tick)
          surge.step(dt)
          quiet = finisher.on ? FINISHER.after : Math.max(0, quiet - dt)
          if (!finisher.on) return
          safe(() => {
            if (kit && ways.me && ctx!.phase === 'play') finisher.step(dt, ways, kit, told)
            else finisher.stop()
          })
        }),
        // the game's own count of blows in a row, as it is drawn each frame
        beside(ComboHud.prototype, 'draw', (_self, count: ComboCount) => {
          const landed = count.over < 0 && count.since < since
          since = count.since
          if (landed && quiet <= 0) safe(() => surge.landed(count.hits, count.finisher))
        }),
        follow(GuardWalls.prototype, 'struck', (_self, [id, parried]) => {
          if (parried) safe(() => id === ways.me?.id && surge.parried())
        }),
      ]
      return () => {
        ctx = null
        for (const u of undo.reverse()) u()
        forget()
        line?.dispose()
        looks?.dispose()
        kit = looks = line = audio = null
        loading = false
      }
    },

    update(c, dt) {
      if (!ctx) return
      if (!MODES.has(c.mode) || (c.phase !== 'play' && c.phase !== 'ending')) return line?.hide()
      if (!loading) fetch(c)
      if (c.paused) return
      // (once a second is enough: each look at the settings makes a copy of them)
      tierT -= dt
      if (tierT <= 0) {
        tierT = 1
        calm = getSettings().reduceMotion
        looks?.setTier(calm ? 'low' : c.hook<{ tier: Tier }>('perfInfo').tier)
      }
      line?.update(dt, surge.share, FINISHERS[chargeElement(c.element)].name, calm)
      if (!looks?.out(finisher)) return
      const p = c.player()
      if (p) looks.update(dt, finisher, p.x, surfaceAt(p.x, p.z) + p.y, p.z, c.renderer, c.camera, calm)
    },

    onModeChange(_c, mode) {
      forget()
      if (!MODES.has(mode)) line?.hide()
    },

    get now() {
      return { surge, finisher, looks, thrown }
    },
  }
}

export default createSurgeUlt()
