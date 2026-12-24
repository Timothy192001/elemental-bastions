// Upper-wall tactics: an aiming arc for throws and cannons, ladders and grappling lines to blast off the wall, and a leap
// between the ramparts and the ground, over the raid on the walkable city ("Defend"). Until there is a raid this file is
// all that is loaded. See README.md.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { UpperWallTactics } from './tactics.ts'

let Tactics: typeof UpperWallTactics | null = null
let loading = false
let now: UpperWallTactics | null = null
/** a raid it could not be laid over: left alone, not tried again each frame */
let given: CityDefense | null = null

function end(): void {
  now?.dispose()
  now = null
}

/** What runs now, for scripts. */
export const running = (): UpperWallTactics | null => now

const raidOf = (ctx: FeatureContext): CityDefense | null => (ctx.mode === 'city' ? ctx.hook<CityDefense | null>('cityRaid') : null)

const plugin: FeaturePlugin = {
  id: 'upper-wall-tactics',
  label: 'Upper-wall tactics',

  mount() {
    return () => {
      end()
      given = null
    }
  },

  update(ctx) {
    const raid = raidOf(ctx)
    if (now && now.defense !== raid) end()
    if (!raid?.group.parent || now || raid === given) return
    if (Tactics) {
      try {
        now = new Tactics(raid)
      } catch (e) {
        given = raid
        console.warn('upper-wall-tactics is off for this raid.', e)
      }
    } else if (!loading) {
      loading = true
      import('./tactics.ts').then((m) => (Tactics = m.UpperWallTactics)).catch((e) => {
        given = raid
        console.warn('upper-wall-tactics could not be loaded:', e)
      }).finally(() => (loading = false))
    }
  },

  onModeChange(_ctx, mode) {
    if (mode !== 'city') end()
  },
}

export default plugin
