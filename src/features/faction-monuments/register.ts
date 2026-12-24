// Faction monuments: a landmark on the plaza of each faction's walkable city, and the blessing it gives for the next duel
// or defense. See README.md.
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { BaseHero } from '../../bases/hero/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { stage2 } from '../../bases/integration/stage2/index.ts'
import { BaseWalker } from '../../bases/walker/index.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { BLESSINGS, Book, type Store } from './blessings.ts'
import { CityMonument } from './city.ts'
import { Fights, PRACTICE } from './fights.ts'
import { Notice } from './notice.ts'

interface Running { book: Book; city: CityMonument; fights: Fights; notice: Notice }

let on: Running | null = null

function storage(): Store | null {
  try {
    return localStorage
  } catch {
    return null
  }
}

/** Is this the base's own siege, with the player behind its walls? */
function defending(): boolean {
  const what = stage2.info().fight?.what
  return what?.kind === 'siege' && what.side === 'defender'
}

function start(ctx: FeatureContext): Running {
  const book = new Book(storage())
  const notice = new Notice()
  const say = (f: FactionId, text: string, fight: boolean): void => notice.say(`${BLESSINGS[f].name}:`, text, FACTION_TOKENS[f].hud.accent, fight)
  const city = new CityMonument({
    held: () => book.held,
    reduceMotion: () => getSettings().reduceMotion,
    ask(f) {
      const { heroLine, wallLine } = BLESSINGS[f]
      const taken = book.take(f)
      if (taken) city.refresh(true)
      say(f, `${taken ? '' : 'you carry it already. '}In your next duel ${heroLine}. If you defend first, ${wallLine}.`, false)
    },
  })
  const fights = new Fights(stage2, book, {
    match() {
      const { mode, setup } = ctx.hook<{ mode: string; setup: { duel?: { dojo: string | null } } }>('snapshot')
      return { mode: setup.duel?.dojo ? PRACTICE : mode, defending: defending() }
    },
    tell(f, line) {
      city.refresh()
      say(f, `${line}.`, true)
    },
  })
  return { book, city, fights, notice }
}

const plugin: FeaturePlugin & { readonly running: Running | null } = {
  id: 'faction-monuments',
  label: 'Faction monuments',

  mount(ctx) {
    const mine = (on = start(ctx))
    const walker = BaseWalker.prototype
    const hero = BaseHero.prototype
    const { update: walk } = walker
    const { update: pose, dispose } = hero
    const here = (): boolean => on === mine && ctx.mode === 'city'
    const walks = (walker.update = function (this: BaseWalker, dt, input): void {
      if (here()) mine.city.walks(this)
      walk.call(this, dt, input)
    })
    const poses = (hero.update = function (this: BaseHero, dt, level = 0): void {
      if (here()) mine.city.poses(this, dt)
      pose.call(this, dt, level)
    })
    const gone = (hero.dispose = function (this: BaseHero): void {
      mine.city.gone(this)
      dispose.call(this)
    })
    return () => {
      if (on === mine) on = null
      mine.city.leave()
      mine.fights.dispose()
      mine.notice.dispose()
      // (somebody may have wrapped them again after us: theirs stay, and ours only pass on)
      if (walker.update === walks) walker.update = walk
      if (hero.update === poses) hero.update = pose
      if (hero.dispose === gone) hero.dispose = dispose
    }
  },

  update(ctx, dt) {
    if (!on) return
    on.notice.update(dt)
    const { mode } = ctx
    if (mode === 'city') on.fights.defense(ctx.hook<CityDefense | null>('cityRaid'))
    else if (mode !== 'menu') on.fights.match(ctx.phase)
  },

  onModeChange(_ctx, mode) {
    if (!on) return
    on.notice.hush()
    if (mode !== 'city') {
      on.fights.defense(null)
      on.city.leave()
    }
    if (mode === 'menu') on.fights.end()
  },

  /** What runs now, for checks. */
  get running() {
    return on
  },
}

export default plugin
