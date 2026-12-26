// Personal bests: the fastest duel, the longest ladder streak, the longest defense and the fastest siege of this device's
// player, carved into a wooden plaque at the starter base's training yard. No button, nothing on any HUD. See README.md.
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import teams from '../arena-team-modes/register.ts'
import championship from '../arena-tournament-ladder/register.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { Plaque } from './plaque.ts'
import { Book, afterBout, afterDefend, afterDuel, afterSiege, type Records, type Store } from './rules.ts'
import { FightWatch } from './watch.ts'

interface Running { book: Book; watch: FightWatch; plaque: Plaque | null }

let on: Running | null = null

function storage(): Store | null {
  try {
    return localStorage
  } catch {
    return null
  }
}

/** Every walkable base is met as it has been built: behind its loading page, before the walker is told what is solid and
 *  before the shaders are compiled. */
function meetBases(ctx: FeatureContext, mine: Running): () => void {
  const proto = CityWorld.prototype
  const { build } = proto
  const failed = (e: unknown): null => {
    // (the base opens without it)
    console.warn('base-training-leaderboard', e)
    return null
  }
  const furnished: CityWorld['build'] = async function (this: CityWorld, rest) {
    // (somebody else's base has no place for the player's records)
    const ready = on === mine && ctx.mode !== 'visit' ? import('./plaque.ts').catch(failed) : null
    const [whole, made] = await Promise.all([build.call(this, rest), ready])
    // (closed while it was being built: its scene is empty)
    if (whole && made && on === mine && this.scene.children.length) {
      mine.plaque?.dispose()
      mine.plaque = null
      try {
        const plaque: Plaque = (mine.plaque = new made.Plaque(this, mine.book.read(), () => {
          if (mine.plaque === plaque) mine.plaque = null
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
  id: 'base-training-leaderboard',
  label: 'Personal bests',

  mount(ctx) {
    const book = new Book(storage())
    const enter = (by: (r: Records) => Records): void => {
      if (book.change(by)) mine.plaque?.show(book.read())
    }
    const watch = new FightWatch({
      duel: (d) => enter((r) => afterDuel(r, d)),
      bout: (won) => enter((r) => afterBout(r, won)),
      defend: (d) => enter((r) => afterDefend(r, d)),
      siege: (s) => enter((r) => afterSiege(r, s)),
    }, {
      size: () => teams.doors?.size ?? 1,
      bout: () => championship.ladder?.run?.what ?? null,
    })
    const mine: Running = (on = { book, watch, plaque: null })
    const part = meetBases(ctx, mine)
    return () => {
      if (on === mine) on = null
      part()
      mine.plaque?.dispose()
    }
  },

  update(ctx, dt) {
    on?.watch.update(ctx, dt)
  },

  /** What runs now, for checks. */
  get running() {
    return on
  },
}

export default plugin
