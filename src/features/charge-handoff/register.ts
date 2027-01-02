import { Fingers } from '../mobile-combat-touch-polish/fingers.ts'
import { FIGHT } from '../mobile-combat-touch-polish/touches.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'charge-handoff',
  label: 'Keep a new charge when the previous touch is lost',
  mount() {
    const move = FIGHT.charge
    if (!move || typeof Element === 'undefined') return
    let live = true
    const land = Fingers.prototype.land
    const press = Fingers.prototype.land = function (this: Fingers<Element>, next, now) {
      const accepted = land.call(this, next, now)
      if (!live || !accepted || next.kind !== 'charge') return accepted
      if (!(next.on instanceof Element) || !next.on.matches(move)) return true

      // The HUD queues a general cancellation when a move loses capture.
      // Retire the old button before the new one queues its press, even if
      // both fingers landed between the same two combat updates.
      for (let i = 0; i < this.held.length - 1; i++) {
        const old = this.held[i]
        if (old.kind !== 'charge' || !(old.on instanceof Element) || !old.on.matches(move)) continue
        // Keep its contact until lift to reject a duplicate press, but
        // leave only the new move eligible for the charge ring.
        this.held[i] = { ...old, kind: 'tap' }
        old.on.dispatchEvent(new Event('pointercancel'))
      }
      return accepted
    }
    return () => {
      live = false
      if (Fingers.prototype.land === press) Fingers.prototype.land = land
    }
  },
}

export default plugin
