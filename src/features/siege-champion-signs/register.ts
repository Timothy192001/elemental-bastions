// The ground a siege champion is about to strike gives way, freezes, chars or is swept, instead of being covered by a glowing
// sheet. Looks only: where, when and how hard it strikes is the champion's own. README.md.
import { joinSieges } from '../../bases/integration/stage3/index.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'

let off: (() => void) | null = null
let mounted = false
let asked = false

/** The champions are only fetched with the first fight, and so is their ground. */
function dress(ctx: FeatureContext): void {
  if (asked) return
  asked = true
  import('./ground.ts').then(({ overGround, compile }) => {
    if (mounted) off = overGround(() => getSettings().reduceMotion, undefined, ctx.scene, (sheet) => compile(sheet, ctx.renderer, ctx.camera, ctx.scene))
  }).catch((e) => {
    asked = false
    console.warn('siege-champion-signs: the champions keep their old ground.', e)
  })
}

const plugin: FeaturePlugin = {
  id: 'siege-champion-signs',
  label: 'Siege champion signs',

  mount(ctx) {
    mounted = true
    const leave = joinSieges(() => {
      dress(ctx)
      return null
    })
    return () => {
      mounted = asked = false
      leave()
      off?.()
      off = null
    }
  },

  onModeChange(ctx, mode) {
    // (a raid is met in the walkable city)
    if (mode === 'city') dress(ctx)
  },
}

export default plugin
