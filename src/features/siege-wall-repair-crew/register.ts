// The rampart repair crew: engineers up on the front wall of the raid on the walkable city ("Defend"), sent to its damaged
// sections by a sixth order in the Orders bar. Until there is a raid this file is all that is loaded. See README.md.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { CrewButton } from './button.ts'
import type { RepairDetail } from './detail.ts'

type Code = typeof import('./detail.ts') & typeof import('./button.ts') & typeof import('./rules.ts')

let code: Code | null = null
let loading = false
/** seconds until a load that failed is tried again */
let wait = 0
let on: { raid: CityDefense; detail: RepairDetail; button: CrewButton | null } | null = null
/** a raid it could not be laid over: left alone, not tried again each frame */
let given: CityDefense | null = null

function leave(): void {
  const was = on
  on = null
  was?.button?.dispose()
  was?.detail.dispose()
}

function fetchCode(): void {
  loading = true
  Promise.all([import('./detail.ts'), import('./button.ts'), import('./rules.ts')]).then(([a, b, c]) => {
    code = { ...a, ...b, ...c }
  }).catch((e) => {
    wait = 5
    console.warn('siege-wall-repair-crew could not be loaded; it is tried again.', e)
  }).finally(() => (loading = false))
}

function enter(raid: CityDefense, c: Code): void {
  try {
    const detail = new c.RepairDetail(raid)
    on = { raid, detail, button: null }
    // (a raid without a page has no bar)
    const page = raid.walls.hud?.root.parentElement
    if (page) on.button = new c.CrewButton(page, c.CREW.cooldown, () => detail.order() === null)
  } catch (e) {
    leave()
    given = raid
    console.warn('siege-wall-repair-crew is off for this raid.', e)
  }
}

/** What runs now, for scripts. */
export const running = (): RepairDetail | null => on?.detail ?? null

const key = (e: KeyboardEvent): void => {
  if (e.code !== 'Digit6' || !on?.button?.live || e.ctrlKey || e.metaKey || e.altKey) return
  if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]')) return
  // (a building's screen lies over the raid)
  if (document.querySelector('.ebst-root:not([hidden])')) return
  if (!e.repeat) on.button.order()
  e.preventDefault()
  e.stopImmediatePropagation()
}

const plugin: FeaturePlugin = {
  id: 'siege-wall-repair-crew',
  label: 'Rampart repair crew',

  mount() {
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener('keydown', key, true)
      leave()
      given = null
    }
  },

  update(ctx: FeatureContext, dt) {
    const raid = ctx.mode === 'city' ? ctx.hook<CityDefense | null>('cityRaid') : null
    if (on && on.raid !== raid) leave()
    if (!raid) return
    if (!on) {
      if (raid === given || !raid.group.parent) return
      if (!code) {
        wait -= dt
        if (!loading && wait <= 0) fetchCode()
        return
      }
      enter(raid, code)
    }
    if (!on) return
    on.detail.update()
    on.button?.update(dt, () => on!.detail.view())
  },

  onModeChange(_ctx, mode) {
    if (mode !== 'city') leave()
  },
}

export default plugin
