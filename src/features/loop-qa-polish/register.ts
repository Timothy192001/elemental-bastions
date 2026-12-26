// The one-player loop holds on a phone that is locked or short of memory: a base whose picture was taken away is opened
// again, the match field gets its light back, and a page that has to be loaded anew (src/live-update.ts) waits for the
// main menu. Nothing on the page. See README.md.
import type { FactionId } from '../../bases/core/index.ts'
import { city } from '../../bases/integration/city-details/index.ts'
import { checkShadersWhileThere } from '../../game/steady-renderer.ts'
import { liveUpdate, type Reason } from '../../live-update.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Picture } from './picture.ts'
import { Reopen } from './reopen.ts'

const back = new Reopen<FactionId>((f) => city.open(f))
const seen = { hidden: false, phase: '', mode: '', paused: false }
let field: Picture | null = null

const GONE = 'Your phone has taken the picture away. Leave this fight, and the game starts afresh.'
const HERE = 'The picture is back.'

/** On the pause menu's own line, which the game writes anew each time it opens. */
function say(text: string): void {
  const line = document.getElementById('ebf-pause-line')
  if (line && line.textContent !== text) line.textContent = text
}

/** No fight is on or about to begin. Without the field's picture none can be: then the base is no place to stay in either. */
function atRest(ctx: FeatureContext, why: Reason): boolean {
  if (ctx.phase !== 'menu' || ctx.hook<{ launching: boolean }>('loadInfo').launching) return false
  if (ctx.mode === 'menu') return true
  return why === 'picture' && (ctx.mode === 'base' || ctx.mode === 'city') && !ctx.hook('cityRaid')
}

const plugin: FeaturePlugin = {
  id: 'loop-qa-polish',
  label: 'One-player loop on a phone',

  mount(ctx) {
    // (the stand-in pages of the tests have no real renderer)
    if (ctx.renderer.debug) checkShadersWhileThere(ctx.renderer)
    const picture = (field = new Picture({
      pause: () => ctx.hook('pause', true),
      relight() {
        try {
          // (the time of day set to what it is: that paints the sky's light)
          ctx.hook('timeOfDay', ctx.hook('timeOfDay'))
        } catch (e) {
          console.warn('sky light', e)
        }
      },
      gone(on) {
        if (on) liveUpdate.ask('picture')
        else liveUpdate.drop('picture')
        say(on ? GONE : HERE)
      },
    }))
    /**
     * Heard on its way down to the canvas, so before the base's own listener closes it. A base that was left on purpose
     * gives its picture back too, but is off the page by then: that is not heard here.
     */
    const taken = (e: Event): void => {
      if (e.target === ctx.renderer.domElement) return picture.lost()
      if (!(e.target instanceof Element) || !e.target.closest('.ebct-root')) return
      const faction = city.info()?.faction
      if (faction) back.lost(faction)
    }
    const given = (e: Event): void => {
      if (e.target === ctx.renderer.domElement) picture.back()
    }
    window.addEventListener('webglcontextlost', taken, true)
    window.addEventListener('webglcontextrestored', given, true)
    liveUpdate.watch((why) => atRest(ctx, why))
    return () => {
      window.removeEventListener('webglcontextlost', taken, true)
      window.removeEventListener('webglcontextrestored', given, true)
      liveUpdate.watch(null)
      field = null
      back.forget()
    }
  },

  update(ctx, dt) {
    seen.hidden = document.hidden
    seen.phase = ctx.phase
    seen.mode = ctx.mode
    seen.paused = ctx.paused
    back.step(seen, dt)
    field?.step(seen, dt)
    liveUpdate.step(dt)
  },
}

export default plugin
