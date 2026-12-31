import { CombatRunner } from '../../game/combat-run.ts'
import { swap } from '../arena-combat-balance/listen.ts'
import { Incoming } from '../combat-dodge-counter/incoming.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'peril-counter-target',
  label: 'Only reward dodging a peril aimed at you',
  mount() {
    let live = true
    let otherTarget = -1

    // A peril resolves against one fighter. Its warning is visible to
    // bystanders too, unlike the target id carried by the combat event.
    // The timed dodge listener registers the warning during this call.
    const restoreEvent = swap(CombatRunner.prototype, 'event', event => function (this: CombatRunner, kind, by, on, note) {
      const previous = otherTarget
      otherTarget = kind === 'peril' && this.playerId >= 0 && on >= 0 && on !== this.playerId ? by : -1
      try {
        event.call(this, kind, by, on, note)
      } finally {
        otherTarget = previous
      }
    })

    // Keep the warning, event log and other simultaneous threats intact.
    // Heavy strikes can catch several fighters and have no single target.
    const restoreTell = swap(Incoming.prototype, 'told', told => function (this: Incoming, id, left) {
      if (live && otherTarget >= 0 && id === otherTarget) return
      told.call(this, id, left)
    })
    return () => {
      live = false
      restoreTell()
      restoreEvent()
    }
  },
}

export default plugin
