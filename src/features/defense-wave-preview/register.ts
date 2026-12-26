// Defense wave preview: before the first wave of a raid on the walkable city ("Defend") the scouts report who comes, with
// which engines and by which way, and which order to give first. The raid waits meanwhile. It is found through the hook
// `cityRaid`; until there is one, this file is all that is loaded. See README.md.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { Report } from './report.ts'

type Open = (raid: CityDefense) => Promise<Report | null>

/** A report that has not come after this long (s) is not waited for. */
export const PATIENCE = 5
/** The raid's clock has moved on by more than this (s) since the last frame: somebody else is running it. */
const MOVED = 1

interface Wait {
  raid: CityDefense
  city: Element
  /** what the raid's countdown is held at */
  left: number
  waited: number
  asked: boolean
  report: Report | null
}

const cityOf = (raid: CityDefense): Element | null => raid.walls.hud?.root.closest('.ebct-root') ?? null

export function createWavePreview(open: Open = (raid) => import('./report.ts').then((m) => m.openReport(raid))): FeaturePlugin {
  let known: CityDefense | null = null
  let wait: Wait | null = null

  const end = (): void => {
    const was = wait
    wait = null
    was?.report?.dispose()
  }

  const key = (e: KeyboardEvent): void => {
    if (!wait?.report) return
    const does = wait.report.key(e)
    if (does === 'pass') return
    if (does !== 'leave') {
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    if (does !== 'mine') end()
  }

  const ask = (w: Wait): void => {
    w.asked = true
    open(w.raid).then((report) => {
      if (wait !== w) return report?.dispose()
      if (report) w.report = report
      else end()
    }).catch((e) => {
      console.warn('defense-wave-preview could not be shown:', e)
      if (wait === w) end()
    })
  }

  const find = (ctx: FeatureContext): CityDefense | null => (ctx.mode === 'city' ? ctx.hook<CityDefense | null>('cityRaid') : null)

  return {
    id: 'defense-wave-preview',
    label: 'Defense wave preview',

    mount() {
      // on the window from the start, so before the raid's own keys
      window.addEventListener('keydown', key, true)
      return () => {
        window.removeEventListener('keydown', key, true)
        end()
        known = null
      }
    },

    update(ctx, dt) {
      const raid = find(ctx)
      if (raid !== known) {
        end()
        known = raid
        // (one without a page has nobody to read it)
        const city = raid?.raid.phase === 'muster' ? cityOf(raid) : null
        if (raid && city) wait = { raid, city, left: raid.raid.left, waited: 0, asked: false, report: null }
      }
      if (!wait) return
      const { raid: clock } = wait.raid
      if (clock.phase !== 'muster' || clock.left < wait.left - MOVED) return end()
      clock.left = wait.left
      if (!wait.asked) ask(wait)
      // the city still makes its walls ready, behind a word on the whole page
      if (wait.city.classList.contains('ebct-manning')) return
      if (wait.report ? !wait.report.update(dt) : (wait.waited += dt) > PATIENCE) end()
    },
  }
}

export default createWavePreview()
