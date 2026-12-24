// Photo mode: a free camera, no HUD, the four factions' filters and "Save image", in the walkable city and where a defense
// has ended. See README.md. This file only listens; the rest is fetched with the first city or siege.
import { BaseWalker, noInput } from '../../bases/walker/index.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { PhotoMode, Walked } from './live.ts'

let live: PhotoMode | null = null

/** Where it can be of use: the city, and the base's own siege. */
const PLACES: ReadonlySet<string> = new Set(['city', 'siege'])

const plugin: FeaturePlugin = {
  id: 'photo-mode',
  label: 'Photo mode',

  mount(ctx: FeatureContext) {
    let mounted = true
    let asked = false
    const walked: Walked = { walker: null, solids: [] }

    // No hook hands out the city's walker: it is met where the city steps it. While a picture is taken the hero stands
    // still, whatever a controller's stick says.
    const proto = BaseWalker.prototype
    const { update, setColliders } = proto
    const steps = (proto.update = function (this: BaseWalker, dt, input): void {
      if (mounted && ctx.mode === 'city') walked.walker = this
      update.call(this, dt, mounted && live?.active ? noInput() : input)
    })
    const hears = (proto.setColliders = function (this: BaseWalker, solids): void {
      if (mounted) walked.solids = solids
      setColliders.call(this, solids)
    })

    // (here and not in live.ts: it has to be on the window before the city is)
    const key = (e: KeyboardEvent): void => {
      if (live?.active) live.key(e)
    }
    addEventListener('keydown', key, true)

    const fetch = (): void => {
      if (asked) return
      asked = true
      import('./live.ts').then((m) => {
        if (mounted) live = m.startPhotoMode(ctx, walked)
      }).catch((e) => {
        asked = false // (asked for again with the next city)
        console.warn('Photo mode did not come:', e)
      })
    }
    enter = (mode) => {
      if (PLACES.has(mode)) fetch()
      if (mode !== 'city' && mode !== 'base') {
        walked.walker = null
        walked.solids = []
      }
      live?.modeChanged()
    }

    return () => {
      mounted = false
      enter = null
      removeEventListener('keydown', key, true)
      live?.dispose()
      live = null
      // (somebody may have wrapped them again after us: theirs stay, and ours only pass on)
      if (proto.update === steps) proto.update = update
      if (proto.setColliders === hears) proto.setColliders = setColliders
    }
  },

  update(_ctx, dt) {
    live?.update(dt)
  },

  onModeChange(_ctx, mode) {
    enter?.(mode)
  },
}

/** Set while mounted. */
let enter: ((mode: string) => void) | null = null

export default plugin

/** What the mode is doing, for checks (lab/check.cjs); null when it is not open. */
export const photoInfo = (): ReturnType<PhotoMode['info']> => live?.info() ?? null
