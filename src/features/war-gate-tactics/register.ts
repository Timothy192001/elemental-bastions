// War Gate tactics: whoever chooses Attack or Defend at the base's War Gate picks one of three tactics first (All-Out
// Charge, Hold the Line, Flank Assault). It sets where the army stands as the battle opens and what it does by itself, and
// both battles come in three waves. This file is all that runs until the player is in the base. README.md.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { FeaturePlugin } from '../types.ts'
import type { TacticWorks } from './works.ts'

type Works = Pick<TacticWorks, 'key' | 'moved' | 'update' | 'dispose'>

export function createWarGateTactics(load: () => Promise<Works> = () => import('./works.ts').then((m) => new m.TacticWorks())): FeaturePlugin {
  let works: Works | null = null
  let loading = false
  let off = true
  let mode = 'menu'

  /** On the window from the start, so before the gate's own. */
  const key = (e: KeyboardEvent): void => void works?.key(e)

  const fetch = (): void => {
    if (works || loading) return
    loading = true
    load().then((w) => {
      if (off) return w.dispose()
      works = w
      w.moved(mode)
    }).catch((e) => console.warn('war-gate-tactics could not be loaded: battles start as before.', e)).finally(() => (loading = false))
  }

  return {
    id: 'war-gate-tactics',
    label: 'War Gate tactics',

    mount() {
      off = false
      window.addEventListener('keydown', key, true)
      return () => {
        off = true
        window.removeEventListener('keydown', key, true)
        works?.dispose()
        works = null
      }
    },

    onModeChange(_ctx, now) {
      mode = now
      if (now === 'city' || now === 'base') fetch()
      works?.moved(now)
    },

    update(ctx, dt) {
      works?.update(mode === 'city' ? ctx.hook<CityDefense | null>('cityRaid') : null, dt)
    },
  }
}

export default createWarGateTactics()
