import { joinSieges } from '../../bases/integration/stage3/followers.ts'
import type { FeaturePlugin } from '../types.ts'

// The army drawer sends Charge and Focus Target through the squad wheel.
// Leaving "Squad by squad" releases the selected units, but a road chosen
// there would still steer the next order even though its button is hidden.
const plugin: FeaturePlugin = {
  id: 'siege-road-reset',
  label: 'Clear the chosen road when leaving squad orders',
  mount(ctx) {
    const watch = new MutationObserver(changes => {
      const root = changes[0].target as HTMLElement
      // Both the flag and Escape remove this class. Closing just the wheel
      // keeps the squad view open, so the player can still use the road.
      if (!root.isConnected || root.hidden || root.dataset.side !== 'attack'
        || !root.classList.contains('ebod-on') || root.classList.contains('ebod-full')) return
      if (!changes.some(change => change.oldValue?.split(' ').includes('ebod-full'))) return

      // Use the same toggle as a second tap so the map and the actual
      // order request agree. On defense a road tap would deploy a squad.
      root.querySelector<HTMLButtonElement>('.ebsg-lane[aria-pressed="true"]:not([hidden])')?.click()
    })

    // Stage3 creates the HUD just before muster, including on rematches.
    const leave = joinSieges(match => {
      watch.disconnect()
      if (match.o.player === 'attacker') {
        const root = ctx.hud.querySelector('.ebsg-root')
        if (root) watch.observe(root, { attributeFilter: ['class'], attributeOldValue: true })
      }
      return null
    })
    return () => {
      leave()
      watch.disconnect()
    }
  },
}

export default plugin
