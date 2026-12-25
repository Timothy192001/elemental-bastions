// The War Gate wears as a raid batters it ("Defend" in the walkable city): torn planks, soot, cracks of frost and chipped
// stone, more of them the less health it has, fewer again as crews mend it; and it is heard giving way. Nothing on the
// page. Until there is a raid this file is all that is loaded. See README.md.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { Painter } from './paint.ts'
import type { GateWear } from './wear.ts'

type Code = typeof import('./wear.ts') & typeof import('./paint.ts')

/** Rows of the picture painted a frame until it is done. */
const ROWS = 8

let code: Code | null = null
let loading = false
/** seconds until a load that failed is tried again */
let wait = 0
let painter: Painter | null = null
let on: GateWear | null = null
/** a raid it could not be laid over: left alone, not tried again each frame */
let given: CityDefense | null = null

function leave(): void {
  on?.dispose()
  on = null
}

function fetchCode(): void {
  loading = true
  Promise.all([import('./wear.ts'), import('./paint.ts')]).then(([a, b]) => {
    code = { ...a, ...b }
  }).catch((e) => {
    wait = 5
    console.warn('siege-gate-breach could not be loaded; it is tried again.', e)
  }).finally(() => (loading = false))
}

/** True once the marks are painted. */
function painted(c: Code): boolean {
  painter ??= new c.Painter()
  if (!painter.done) painter.rows(ROWS)
  return painter.done
}

const plugin: FeaturePlugin & { readonly wear: GateWear | null } = {
  id: 'siege-gate-breach',
  label: 'War Gate wear',

  mount() {
    return () => {
      leave()
      painter = given = null
    }
  },

  update(ctx: FeatureContext, dt) {
    const raid = ctx.mode === 'city' ? ctx.hook<CityDefense | null>('cityRaid') : null
    if (on && on.raid !== raid) leave()
    if (!raid) return void (given = null)
    if (!on) {
      if (raid === given || !raid.group.parent) return
      if (!code) {
        wait -= dt
        if (!loading && wait <= 0) fetchCode()
        return
      }
      if (!painted(code)) return
      try {
        on = new code.GateWear(raid, painter!.data, painter!.edge)
      } catch (e) {
        given = raid
        console.warn('siege-gate-breach is off for this raid.', e)
        return
      }
    }
    on.update()
  },

  onModeChange(_ctx, mode) {
    if (mode !== 'city') leave()
  },

  /** What runs now, for scripts. */
  get wear() {
    return on
  },
}

export default plugin
