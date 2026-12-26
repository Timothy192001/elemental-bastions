// Siege relics: an Attack that is won, or walls that are held, bring one of eight relics home. They stand on carved
// pedestals beside the starter base's War Gate, each with a small perk for the sieges after it, and the War Gate says what
// they add up to. No button, nothing on any HUD. See README.md.
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { RAIDERS } from '../../bases/integration/city-defense/index.ts'
import { stage2 } from '../../bases/integration/stage2/index.ts'
import { layEdge } from '../hero-skill-tree/fights.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Fights, siegeNow } from './fights.ts'
import { Vault, bonusOf, type Store } from './rules.ts'
import { Words } from './words.ts'
import type { RelicYard } from './yard.ts'

interface Running { vault: Vault; fights: Fights; words: Words; yard: RelicYard | null }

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
    // (the base opens without them)
    console.warn('siege relics', e)
    return null
  }
  const furnished: CityWorld['build'] = async function (this: CityWorld, rest) {
    // (in somebody else's base the player's relics have no place)
    const ready = on === mine && ctx.mode !== 'visit' ? import('./yard.ts').catch(failed) : null
    const [whole, made] = await Promise.all([build.call(this, rest), ready])
    // (closed while it was being built: its scene is empty)
    if (whole && made && on === mine && this.scene.children.length) {
      mine.yard?.dispose()
      mine.yard = null
      try {
        const yard: RelicYard = (mine.yard = new made.RelicYard(this, mine.vault.won(), () => {
          if (mine.yard === yard) mine.yard = null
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

const NONE = bonusOf([])

const plugin: FeaturePlugin & { readonly running: Running | null } = {
  id: 'siege-loot-relics',
  label: 'Siege relics',

  mount(ctx) {
    const vault = new Vault(storage())
    const words = new Words(() => vault.won())
    const fights = new Fights({
      raiders: RAIDERS,
      bonus: () => bonusOf(vault.won()),
      won(deed, beaten) {
        const relic = vault.take(deed, beaten)
        if (!relic) return
        words.tell(relic)
        mine.yard?.show(vault.won())
      },
    })
    const mine: Running = (on = { vault, fights, words, yard: null })
    // in a base siege only: duels and the menu's matches are as they were
    const undo = [meetBases(ctx, mine), layEdge(stage2, () => (siegeNow(ctx) ? bonusOf(vault.won()) : NONE))]
    return () => {
      if (on === mine) on = null
      for (const off of undo.reverse()) off()
      mine.yard?.dispose()
      words.dispose()
    }
  },

  update(ctx) {
    if (!on) return
    on.fights.update(ctx)
    on.words.update()
    if (ctx.phase === 'intro') on.words.hush()
  },

  onModeChange(_ctx, mode) {
    // (the base's own screens lie over a raid's end card that is still there)
    if (mode !== 'base') on?.words.hush()
  },

  /** What runs now, for checks. */
  get running() {
    return on
  },
}

export default plugin
