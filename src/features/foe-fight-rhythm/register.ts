// How the computer's fighters fight you: each faction shows its blows in its own way and keeps its own time. In the Duel a
// sign under the opponent and its footwork; at the War Gate the enemy hero; on the city's gate road the raiders' blades.
// No buttons, nothing on the page. See README.md.
import type { FactionId } from '../../bases/core/index.ts'
import { RAIDERS, type CityDefense } from '../../bases/integration/city-defense/index.ts'
import { joinSieges, Stage3 } from '../../bases/integration/stage3/index.ts'
import { AudioBus } from '../../game/audio.ts'
import type { Cue } from '../../game/element-sfx.ts'
import { KitRunner } from '../../game/kit-run.ts'
import { getSettings } from '../../game/settings.ts'
import { TellVisuals } from '../../game/tell-visuals.ts'
import { heightAt, surfaceAt } from '../../game/terrain.ts'
import { follow, swap } from '../arena-combat-balance/listen.ts'
import { beside } from '../elemental-surge-ult/beside.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { DuelRhythm, type Field } from './duel.ts'
import { RaidTurns } from './raid-turns.ts'
import { DUEL_SIGN, RAID_TURNS, SIGN_CUE } from './rhythm.ts'
import { SiegeRhythm } from './siege.ts'
import { Signs } from './signs.ts'

/** What is used of a raid that it keeps to itself: gone one day, the raid is as it was before this feature. */
interface Inside {
  hero?: { x: number; z: number } | null
  time?: number
  o?: { faction: FactionId; onSound?: (s: { by: 'element'; cue: Cue; size: number }, at: { x: number; z: number }) => void }
}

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

/** How high the gate road's stones are drawn at most (m, `city-details/floor.ts`): a sign lies over them, off the road too. */
const ROAD = 0.1

/** The raid being fought: its signs lie in its own scene. */
class RaidRhythm {
  readonly raid: CityDefense
  readonly turns: RaidTurns
  readonly signs: Signs
  private readonly inside: Inside
  private time: number

  constructor(raid: CityDefense) {
    this.raid = raid
    const inside = (this.inside = raid as unknown as Inside)
    this.time = inside.time ?? 0
    const foes = RAIDERS[inside.o?.faction ?? 'stone']
    const signs = (this.signs = new Signs(raid.group, () => ROAD))
    this.turns = new RaidTurns(raid.raid, foes, () => inside.hero ?? null, {
      sign: (slot, r, seconds, half, second) => {
        signs.show(slot, foes, foes, seconds, RAID_TURNS.reach, half, false, 0.85)
        signs.aim(slot, r.x, r.z, r.yaw)
        if (!second) inside.o?.onSound?.({ by: 'element', cue: SIGN_CUE[foes], size: 0.35 }, r)
      },
      over: (slot, landed) => signs.end(slot, !landed),
    })
  }

  update(dt: number, calm: boolean): void {
    const { signs, turns } = this
    const now = this.inside.time ?? 0
    const gone = Math.min(0.1, Math.max(0, now - this.time))
    this.time = now
    if (gone > 0) {
      turns.step(gone)
      signs.step(gone)
    }
    for (let i = 0; i < turns.turns.length; i++) {
      const r = turns.turns[i].who
      if (r) signs.aim(i, r.x, r.z, r.yaw)
    }
    signs.draw(dt, calm)
  }

  dispose(): void {
    this.turns.dispose()
    this.signs.dispose()
  }
}

export interface FoeRhythm extends FeaturePlugin {
  /** for checks */
  info(): Record<string, unknown> | null
}

interface Snapshot { setup?: { difficulty?: string; duel?: { dojo?: string | null } } }

export function createFoeRhythm(): FoeRhythm {
  let signs: Signs | null = null
  let duel: DuelRhythm | null = null
  let siege: SiegeRhythm | null = null
  let raid: RaidRhythm | null = null
  let audio: AudioBus | null = null
  let ctx: FeatureContext | null = null
  const spot = { x: 0, y: 0, z: 0 }

  const sound = (cue: Cue, size: number, x: number, z: number): void => {
    audio ??= ctx && audioOf(ctx)
    spot.x = x
    spot.y = heightAt(x, z) + 1
    spot.z = z
    audio?.element(cue, size, spot)
  }
  const noSiege = (): void => {
    siege?.dispose()
    siege = null
  }
  const noRaid = (): void => {
    raid?.dispose()
    raid = null
  }
  /** Ours runs inside the game's own calls: it must never stop them. */
  const off = (e: unknown): void => {
    duel?.end()
    noSiege()
    noRaid()
    ctx = null
    console.error('foe-fight-rhythm is switched off', e)
  }

  return {
    id: 'foe-fight-rhythm',
    label: 'Foe fight rhythm',
    modes: ['duel', 'siege', 'city'],

    mount(c) {
      ctx = c
      signs = new Signs(c.scene, surfaceAt)
      const mine = (duel = new DuelRhythm(signs, (faction, f) => sound(SIGN_CUE[faction], DUEL_SIGN.loud, f.x, f.z)))
      const offs = [
        joinSieges((m) => {
          noSiege()
          if (!ctx || !m.o.player) return null
          return (siege = new SiegeRhythm(m, signs!, sound))
        }),
        swap(Stage3.prototype, 'strike', (own) => function (this: Stage3, t, damage, knock, x, z, stun = 0) {
          const k = siege && siege.match === this.match ? siege.takes(typeof t === 'number' ? t : t.id, x, z) : 1
          if (k === 1) return own.call(this, t, damage, knock, x, z, stun)
          siege!.glanced()
          return own.call(this, t, damage * k, knock * k, x, z, 0)
        }),
        swap(TellVisuals.prototype, 'add', (own) => function (this: TellVisuals, id, kind, element, hitIn, time) {
          own.call(this, id, kind, element, hitIn, time)
          if (!mine.on) return
          try {
            mine.told(id, kind, element, hitIn)
          } catch (e) {
            off(e)
          }
        }),
        beside(TellVisuals.prototype, 'feint', (_s, id: number) => mine.feint(id)),
        beside(KitRunner.prototype, 'update', (self, dt: number) => {
          if (!mine.on) return
          try {
            mine.field = (self as unknown as { host?: Field }).host ?? null
            mine.step(dt)
          } catch (e) {
            off(e)
          }
        }),
      ]
      return () => {
        for (const undo of offs.reverse()) undo()
        mine.end()
        noSiege()
        noRaid()
        signs?.dispose()
        signs = duel = audio = ctx = null
      }
    },

    update(c, dt) {
      if (!ctx || !signs || !duel) return
      const calm = getSettings().reduceMotion
      const fight = c.mode === 'duel' && c.phase === 'play'
      if (fight !== duel.on) {
        if (fight) {
          // (null where there is no whole game behind the hooks: then it is a plain fight)
          const setup = c.hook<Snapshot | null>('snapshot')?.setup
          duel.begin(setup?.difficulty ?? 'samurai', !!setup?.duel?.dojo)
        } else duel.end()
      }
      if (siege && c.hook('siegeMatch') !== siege.match) noSiege()
      const now = c.mode === 'city' ? c.hook<CityDefense | null>('cityRaid') : null
      const live = now?.group.parent ? now : null
      if ((raid?.raid ?? null) !== live) {
        noRaid()
        if (live) raid = new RaidRhythm(live)
      }
      try {
        if (raid) raid.update(dt, calm)
        else signs.draw(dt, calm)
      } catch (e) {
        off(e)
      }
    },

    info: () => {
      if (!signs) return null
      return {
        signs: signs.live, made: signs.made, duel: duel?.on, apart: duel?.feet.apart, siege: siege?.info() ?? null,
        raid: raid && { signs: raid.signs.live, shown: raid.turns.shown, landed: raid.turns.landed, missed: raid.turns.missed, waited: raid.turns.waited },
      }
    },
  }
}

export default createFoeRhythm()
