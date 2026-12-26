// The one-player loop, end to end: base, War Gate or Arena, match, rewards, and back in the base with them. See README.md.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { loadBasesSave } from '../../bases/factions/save/index.ts'
import { city } from '../../bases/integration/city-details/index.ts'
import { stage2 } from '../../bases/integration/stage2/index.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Loop } from './loop.ts'
import { BaseParts, addStyles, asideReport, hideReport, reportUp, showReport, stepReport } from './page.ts'
import { keepReport, loadReport, sameHero } from './save.ts'
import { WayBack } from './way-back.ts'

/** Seconds between two looks at the page. */
const LOOK = 0.25

let loop: Loop | null = null
let parts: BaseParts | null = null
let beat = 0
const wayBack = new WayBack()
/** the base's own screen is up */
let covered = false

const myFaction = (): FactionId | null => loadBasesSave().faction

/** Is the player back in the base, with nothing over it? Then what it lies under; else false. */
function arrived(ctx: FeatureContext, raid: CityDefense | null): Element | null | false {
  if (stage2.isOpen) {
    const screen = document.querySelector('.ebst-root:not([hidden])')
    return screen && !document.querySelector('.ebag-root:not([hidden]),.ebwg-root:not([hidden]),.ebtr-root:not([hidden]),.ebbs-root:not([hidden])') ? screen.querySelector('.ebst-top') : false
  }
  return ctx.mode === 'city' && !raid && !!city.info()?.ready && !document.querySelector('.ebct-root .ebct-veil') && document.querySelector('.ebct-root .ebct-top')
}

/** Is a dialog open that is none of the two places themselves (daily quests, the stall, settings, a building)? */
function dialogOpen(): boolean {
  for (const e of document.querySelectorAll('[aria-modal="true"]')) if (!e.matches('.ebct-root,.ebst-root') && e.getClientRects().length) return true
  return false
}

function look(ctx: FeatureContext, raid: CityDefense | null): void {
  if (stage2.isOpen) parts?.look()
  const waiting = loadReport()
  if (!waiting && !reportUp()) return
  // (on a phone held sideways there is no room beside a dialog: the report waits until it is shut)
  const busy = dialogOpen()
  asideReport(busy)
  if (busy || !waiting) return
  const under = arrived(ctx, raid)
  if (under === false) return
  keepReport(null)
  // (a new game since: that report is nobody's)
  const now = stage2.load()
  if (waiting.faction === myFaction() && sameHero(waiting, now)) showReport(waiting, now, under)
}

const plugin: FeaturePlugin = {
  id: 'one-player-loop-rewards',
  label: 'One-player loop and rewards',

  mount() {
    const unstyle = addStyles()
    loop = new Loop(stage2, { toCity: (f) => city.open(f) })
    parts = new BaseParts(() => stage2.load())
    return () => {
      loop?.dispose()
      parts?.dispose()
      loop = parts = null
      hideReport()
      unstyle()
    }
  },

  update(ctx, dt) {
    const inCity = ctx.mode === 'city'
    if (!inCity && ctx.mode !== 'visit') wayBack.outside()
    const raid = inCity ? ctx.hook<CityDefense | null>('cityRaid') : null
    if (raid) loop?.raid(raid, myFaction)
    if (!inCity && ctx.mode !== 'base') return
    if (covered !== stage2.isOpen) {
      // (read, or not: it does not lie over the next screen)
      covered = !covered
      hideReport()
    }
    stepReport(dt)
    if ((beat += dt) < LOOK) return
    beat = 0
    look(ctx, raid)
  },

  onModeChange(_ctx, mode) {
    if (mode === 'city') wayBack.opened()
    loop?.at.moved(mode)
    if (mode !== 'city' && mode !== 'base') hideReport()
  },
}

export default plugin
