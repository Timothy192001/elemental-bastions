import { MotionStage } from '../../game/motion-stage.ts'
import { swap } from '../arena-combat-balance/listen.ts'
import type { Body } from '../astra-layered-procedural-foley/ear.ts'
import foley from '../astra-layered-procedural-foley/register.ts'
import type { FeaturePlugin } from '../types.ts'

// LayeredFoley owns the lookup clock, wardrobe, contact history and audio bus.
// Change just its injected finder, leaving the city hero and other ears alone.
interface Listener {
  find(): Body | null
}

const plugin: FeaturePlugin = {
  id: 'foley-alloc-budget-fix',
  label: 'Lightweight Foley tracking',
  mount(ctx) {
    const live = foley.now
    if (!live) return
    const listener = live as unknown as Listener
    if (typeof listener.find !== 'function') return

    // Only this synchronous probe skips the full diagnostic report. Keep
    // its result private even if a hook retains or edits the returned object.
    let player: Body | null = null
    const report: Record<string, unknown> = {}
    const capture: MotionStage['info'] = (bodies) => {
      for (let i = 0; i < bodies.length; i++) {
        if (bodies[i].name === 'me') {
          player = bodies[i].cap
          break
        }
      }
      return report
    }

    function find(): Body | null {
      const stage = MotionStage.prototype
      const info = stage.info
      try {
        stage.info = capture
        ctx.hook('motionInfo')
        return player
      } catch {
        // The game may have no match body yet. The next probe will retry.
        return null
      } finally {
        player = null
        if (stage.info === capture) stage.info = info
      }
    }
    return swap(listener, 'find', () => find)
  },
}

export default plugin
