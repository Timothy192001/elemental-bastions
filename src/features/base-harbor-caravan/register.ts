// The base's harbor: every few minutes an allied supply skiff comes in over the ramparts and lets a load of crates down on
// a landing outside the War Gate. After a siege it comes at once and brings a small bundle of gold, essence and stone.
// No button, nothing that stays on the page. See README.md.
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { HOUSING, baseLevel } from '../../bases/integration/stage2/profile.ts'
import { earn } from '../../bases/integration/stage2/rules.ts'
import { stage2 } from '../../bases/integration/stage2/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { getSettings } from '../../game/settings.ts'
import { changeProfile } from '../one-player-loop-rewards/save.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { Harbor } from './harbor.ts'
import { Note } from './note.ts'
import { Ledger, SiegeWatch, loadOf, words, type Bundle, type RaidParts, type SiegeParts, type Store } from './rules.ts'

interface Running { ledger: Ledger; watch: SiegeWatch; note: Note; harbor: Harbor | null }

let on: Running | null = null

function storage(): Store | null {
  try {
    return localStorage
  } catch {
    return null
  }
}

/** Everything owed goes into the purse, as far as there is room, and is told. What finds no room at all waits. */
export function pay(ledger: Ledger, tell: (got: Bundle, asked: Bundle) => void): void {
  const owed = ledger.owed()
  if (!owed.length) return
  const got = { gold: 0, essence: 0, stone: 0 }
  let asked: Bundle = got
  changeProfile((p) => {
    asked = loadOf(baseLevel(p), owed)
    const paid = earn(p, asked, 'Supply skiff')
    const stone = Math.min(HOUSING.mostStone, p.stone + asked.stone)
    Object.assign(got, paid.added, { stone: stone - p.stone })
    return got.gold + got.essence + got.stone > 0 ? { ...paid.profile, stone } : p
  })
  if (got.gold + got.essence + got.stone > 0) ledger.clear()
  tell(got, asked)
}

function meetBases(ctx: FeatureContext, mine: Running): () => void {
  const proto = CityWorld.prototype
  const { build } = proto
  const failed = (e: unknown): null => {
    // (the base opens without it)
    console.warn('base harbor', e)
    return null
  }
  const furnished: CityWorld['build'] = async function (this: CityWorld, rest) {
    // (somebody else's base has its own supplies)
    const ready = on === mine && ctx.mode !== 'visit' ? import('./harbor.ts').catch(failed) : null
    const [whole, made] = await Promise.all([build.call(this, rest), ready])
    // (closed while it was being built: its scene is empty)
    if (whole && made && on === mine && this.scene.children.length) {
      mine.harbor?.dispose()
      mine.harbor = null
      const faction: FactionId = this.plan.faction
      try {
        const harbor: Harbor = (mine.harbor = new made.Harbor(this, {
          calm: getSettings().reduceMotion,
          owed: () => mine.ledger.owed().length > 0,
          landed: () => pay(mine.ledger, (got, asked) => mine.note.say(faction, words(faction, got, asked))),
          ended: () => {
            if (mine.harbor === harbor) mine.harbor = null
          },
        }))
      } catch (e) {
        failed(e)
      }
    }
    return whole
  }
  proto.build = furnished
  return () => {
    if (proto.build === furnished) proto.build = build
  }
}

const plugin: FeaturePlugin & { readonly running: Running | null } = {
  id: 'base-harbor-caravan',
  label: 'Base harbor caravan',

  mount(ctx) {
    const ledger = new Ledger(storage())
    const watch = new SiegeWatch((won) => {
      ledger.add(won)
      mine.harbor?.voyage.soon()
    })
    const mine: Running = (on = { ledger, watch, note: new Note(), harbor: null })
    const off = meetBases(ctx, mine)
    return () => {
      if (on === mine) on = null
      off()
      mine.harbor?.dispose()
      mine.note.dispose()
    }
  },

  update(ctx, dt) {
    if (!on) return
    const { mode } = ctx
    on.watch.match(ctx.hook<SiegeParts | null>('siegeMatch'))
    if (mode === 'city') {
      on.watch.raid(ctx.hook<RaidParts | null>('cityRaid'))
      if (!stage2.isOpen) on.note.update(dt)
    } else if (mode !== 'base') on.watch.raid(null)
  },

  onModeChange(_ctx, mode) {
    // (a screen of the base may lie over the walk: what it says would lie over that)
    if (mode !== 'city') on?.note.hush()
  },

  /** What runs now, for checks. */
  get running() {
    return on
  },
}

export default plugin
