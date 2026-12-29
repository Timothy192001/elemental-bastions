// The traps on the roads of a base siege (War Gate, Attack and Defend), drawn as what they are: a pit of slag, slabs with
// spikes through them, a sheet of ice, a whirl in the dust. Until now each was a flat disc with two crossed cards of flame.
// Looks only: when they go off, whom they hurt and how far they reach is the siege's. See README.md.
import { joinSieges, type SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { SiegeWorld } from '../../bases/integration/stage3/siege-world.ts'
import type { Trap, TrapLook } from '../../bases/siege/defense/traps/index.ts'
import { plumes } from '../../game/plumes.ts'
import { getSettings } from '../../game/settings.ts'
import { surfaceAt } from '../../game/terrain.ts'
import type { FeaturePlugin } from '../types.ts'
import { TrapLooks } from './looks.ts'

/** What is used of the siege's world that is private there (the test says so if it goes). */
interface World {
  match: SiegeMatch
  time: number
  showTraps(): void
  trap(t: Trap, look: Readonly<TrapLook>, mine: boolean): void
}

let siege: { match: SiegeMatch; looks: TrapLooks; time: number } | null = null

function end(): void {
  siege?.looks.dispose()
  siege = null
}

/** Something is wrong in here: the siege draws its traps as before. */
function giveUp(e: unknown): void {
  console.warn('siege-trap-looks is off for this siege.', e)
  end()
}

/** Lays itself over the two methods; what it returns takes it off again. */
export function overWorld(proto: World): () => void {
  const { showTraps, trap } = proto
  if (typeof showTraps !== 'function' || typeof trap !== 'function') throw new Error('siege-trap-looks: the siege draws no traps')
  proto.showTraps = function (this: World): void {
    const mine = siege?.match === this.match ? siege : null
    if (!mine) return showTraps.call(this)
    try {
      mine.looks.begin(Math.min(0.1, Math.max(0, this.time - mine.time)))
      mine.time = this.time
    } catch (e) {
      giveUp(e)
    }
    // (it goes through all traps and calls `trap` for each)
    showTraps.call(this)
    if (siege === mine) mine.looks.end()
  }
  proto.trap = function (this: World, t, look, own): void {
    if (siege?.match !== this.match) return trap.call(this, t, look, own)
    try {
      siege.looks.draw(t, look, own)
    } catch (e) {
      giveUp(e)
      trap.call(this, t, look, own)
    }
  }
  return () => {
    proto.showTraps = showTraps
    proto.trap = trap
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-trap-looks',
  label: 'Siege trap looks',
  modes: ['siege', 'base', 'menu'],

  mount(ctx) {
    const off = overWorld(SiegeWorld.prototype as unknown as World)
    // (asked as a siege is set up, so the programs are made behind its loading screen)
    const leave = joinSieges((match) => {
      end()
      try {
        siege = { match, time: 0, looks: new TrapLooks({ scene: ctx.scene, ground: surfaceAt, cards: plumes, calm: () => getSettings().reduceMotion }) }
      } catch (e) {
        giveUp(e)
      }
      return null
    })
    return () => {
      leave()
      off()
      end()
    }
  },

  update(ctx) {
    // (a base screen may lie over a siege that is still there)
    if (siege && ctx.hook('siegeMatch') !== siege.match) end()
  },
}

export default plugin
