// Combat feel: a short hold on heavy blows and parries, a flash where a parry meets the blow, the elements at the picture's
// edge, and words over the fight. One-on-one matches and the raid on the walkable city ("Defend"). See README.md.
import type { FactionId } from '../../bases/core/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { GameFeel } from '../../game/feel.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { around } from '../arena-combat-balance/listen.ts'
import { beside } from '../elemental-surge-ult/beside.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { DuelReader, isDuel } from './duel.ts'
import { Feel } from './feel.ts'
import { Holder } from './hold.ts'
import { holds } from './meter.ts'
import { Overlay } from './overlay.ts'
import { RaidReader } from './raid.ts'

interface Running {
  readonly overlay: Overlay
  readonly feel: Feel
  readonly match: Holder
  readonly city: Holder
  readonly deaf: () => void
  duel: DuelReader | null
  raid: RaidReader | null
}

let on: Running | null = null

function end(r: Running): void {
  r.raid?.dispose()
  r.duel = r.raid = null
  r.feel.clock.clear()
  holds.start(false)
  r.match.set(false)
  r.city.set(false)
  r.overlay.clear()
  r.overlay.attach(null)
}

/** The raid that is being fought, or null. */
const raidOf = (ctx: FeatureContext): CityDefense | null => {
  const raid = ctx.mode === 'city' ? ctx.hook<CityDefense | null>('cityRaid') : null
  return raid?.group.parent ? raid : null
}

function fight(r: Running, ctx: FeatureContext, dt: number): void {
  const raid = raidOf(ctx)
  if (raid) {
    if (r.raid?.raid !== raid) {
      end(r)
      r.raid = new RaidReader(raid, ctx.hook<{ faction: FactionId }>('cityInfo').faction, r.feel)
      r.overlay.raid = true
      r.overlay.attach(document.querySelector<HTMLElement>('.ebct-root') ?? document.body)
    }
    r.raid.update(dt)
    return
  }
  if (isDuel(ctx.mode) && ctx.phase === 'play') {
    if (!r.duel) {
      end(r)
      r.duel = new DuelReader(ctx, r.feel)
      holds.start(true)
      r.overlay.raid = false
      r.overlay.attach(document.body)
    }
    if (!ctx.paused) r.duel.update(dt)
    return
  }
  if (r.duel || r.raid) end(r)
}

const plugin: FeaturePlugin = {
  id: 'combat-feel-hitstop',
  label: 'Combat feel',

  mount() {
    const overlay = new Overlay()
    const feel = new Feel(overlay)
    const hooks = (window as unknown as { __bastions?: Record<string, unknown> }).__bastions
    const read = (): void => {
      const s = getSettings()
      overlay.calm = s.reduceMotion
      overlay.wordsOn = s.damageNumbers
      feel.colors = s.teamColors
    }
    read()
    const mine: Running = (on = { overlay, feel, match: new Holder(hooks, 'freezeSim'), city: new Holder(hooks, 'cityHold'), deaf: onSettingsChange(read), duel: null, raid: null })
    // every hold of the match goes by one meter, whoever asks for it
    const undo = [
      around(GameFeel.prototype, 'hitStop', (own) => (self, [s]) => own(self, [holds.grant(s)])),
      beside(GameFeel.prototype, 'apply', (self, dt: number) => {
        if (holds.on) holds.step(dt, holds.still || self.timeScale() < 1)
      }),
    ]
    return () => {
      for (const off of undo) off()
      end(mine)
      mine.deaf()
      mine.match.dispose()
      mine.city.dispose()
      overlay.dispose()
      if (on === mine) on = null
    }
  },

  update(ctx, dt) {
    if (!on) return
    const { feel, match, city } = on
    feel.now = performance.now()
    feel.clock.step(dt)
    fight(on, ctx, dt)
    // (the feature is run before the fight's own step: what landed in the last frame is held from this one on)
    const held = feel.clock.left > 0
    match.set((holds.still = held && !!on.duel))
    city.set(held && !!on.raid)
  },

  onModeChange() {
    if (on) end(on)
  },
}

export default plugin

/** For scripts and tests. */
export const feeling = (): { feel: Feel; overlay: Overlay; holding: boolean; fight: 'duel' | 'raid' | null } | null =>
  on && { feel: on.feel, overlay: on.overlay, holding: on.feel.clock.left > 0, fight: on.duel ? 'duel' : on.raid ? 'raid' : null }
