// Weak points: when a siege champion has struck and stands open, a core of its element glows at its breast and a ring on the
// ground shows its stance and the time that is left. The player's blows wear its stance down twice as fast then. In City
// Defense and in the War Gate's sieges. No button, nothing on the page. Until there is a raid or a siege this file is all
// that is loaded. See README.md.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import type { WeakPointWatch } from './watch.ts'

let mounted: object | null = null
let watch: WeakPointWatch | null = null
let raiders: typeof import('../../bases/integration/city-defense/index.ts').RAIDERS | null = null
let loading = false
/** seconds until a load that failed is tried again */
let wait = 0
/** the raid or siege its looks were made for */
let now: object | null = null

/** What runs now, for scripts. */
export const running = (): WeakPointWatch | null => watch

function fetchCode(): void {
  loading = true
  const mine = mounted
  Promise.all([import('./watch.ts'), import('../../bases/integration/city-defense/index.ts')]).then(([w, d]) => {
    if (mounted !== mine) return
    raiders = d.RAIDERS
    watch = new w.WeakPointWatch(() => getSettings().reduceMotion)
  }).catch((e) => {
    wait = 5
    console.warn('boss-weakpoint-telegraphs could not be loaded; it is tried again.', e)
  }).finally(() => (loading = false))
}

const plugin: FeaturePlugin = {
  id: 'boss-weakpoint-telegraphs',
  label: 'Boss weak points',

  mount() {
    mounted = {}
    return () => {
      watch?.dispose()
      mounted = watch = raiders = now = null
    }
  },

  update(ctx, dt) {
    const raid = ctx.mode === 'city' ? ctx.hook<CityDefense | null>('cityRaid') : null
    const siege = raid ? null : ctx.hook<SiegeMatch | null>('siegeMatch')
    const fight = raid?.group.parent ? raid : siege
    if (!watch) {
      wait -= dt
      if (fight && !loading && wait <= 0) fetchCode()
      return
    }
    if (fight === now) return watch.rest()
    watch.end()
    now = fight
    if (raid && raid === fight) {
      watch.raid(raid)
      watch.prime(raid.group, raiders![raid.walls.faction])
    }
    // (a siege that only the computer plays has no blows to reward)
    else if (siege?.o.player) watch.prime(ctx.scene, siege.o[siege.o.player === 'attacker' ? 'defender' : 'attacker'])
  },
}

export default plugin
