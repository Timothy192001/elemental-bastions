// Attack siege planning (OV-69): whoever attacks from the War Gate picks the road the army takes and the formation it opens
// in, right after the tactic and before the siege. This file is all that runs until the player is in the base. README.md.
import type { FeaturePlugin } from '../types.ts'
import type { StagingWorks } from './works.ts'

type Works = Pick<StagingWorks, 'click' | 'key' | 'moved' | 'dispose'>

export function createStaging(load: () => Promise<Works> = () => import('./works.ts').then((m) => new m.StagingWorks())): FeaturePlugin {
  let works: Works | null = null
  /** The mount that is on; a load that comes back to another one is dropped. */
  let mounted: object | null = null
  let asked = false

  // (on the window and from the start: before the gate's own keys, and before those of the features that ask as well)
  const click = (e: MouseEvent): void => works?.click(e)
  const key = (e: KeyboardEvent): void => works?.key(e)

  return {
    id: 'ov69-attack-siege-planning',
    label: 'Attack siege planning',

    mount() {
      mounted = {}
      asked = false
      window.addEventListener('click', click, true)
      window.addEventListener('keydown', key, true)
      return () => {
        mounted = null
        window.removeEventListener('click', click, true)
        window.removeEventListener('keydown', key, true)
        works?.dispose()
        works = null
      }
    },

    onModeChange(_ctx, mode) {
      works?.moved(mode)
      if (asked || (mode !== 'city' && mode !== 'base')) return
      asked = true
      const mine = mounted
      load().then((w) => {
        if (mine && mounted === mine) works = w
        else w.dispose()
      }).catch((e) => {
        if (mounted === mine) asked = false // (tried again at the next visit)
        console.warn('ov69-attack-siege-planning could not be loaded: attacks start as before.', e)
      })
    },
  }
}

export default createStaging()
