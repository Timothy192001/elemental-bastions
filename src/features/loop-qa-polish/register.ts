// The one-player loop holds on a phone that is locked or short of memory: a base whose picture was taken away is opened
// again. Nothing on the page. See README.md.
import type { FactionId } from '../../bases/core/index.ts'
import { city } from '../../bases/integration/city-details/index.ts'
import type { FeaturePlugin } from '../types.ts'
import { Reopen } from './reopen.ts'

const back = new Reopen<FactionId>((f) => city.open(f))
const seen = { hidden: false, phase: '', mode: '' }

/**
 * Heard on its way down to the canvas, so before the base's own listener closes it. A base that was left on purpose gives
 * its picture back too, but is off the page by then: that is not heard here.
 */
function taken(e: Event): void {
  if (!(e.target instanceof Element) || !e.target.closest('.ebct-root')) return
  const faction = city.info()?.faction
  if (faction) back.lost(faction)
}

const plugin: FeaturePlugin = {
  id: 'loop-qa-polish',
  label: 'One-player loop on a phone',

  mount() {
    window.addEventListener('webglcontextlost', taken, true)
    return () => {
      window.removeEventListener('webglcontextlost', taken, true)
      back.forget()
    }
  },

  update(ctx, dt) {
    seen.hidden = document.hidden
    seen.phase = ctx.phase
    seen.mode = ctx.mode
    back.step(seen, dt)
  },
}

export default plugin
