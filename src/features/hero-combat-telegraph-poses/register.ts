// Fighters coil before a blow and follow through after it, each faction in its own way. No hook hands out a fighter's body,
// so it is met where the motion library poses it: `MotionDrive.update` is wrapped while this feature is on, which covers
// every match and the raid on the walkable city alike. See README.md.
import { MotionDrive } from '../../game/motion-drive.ts'
import type { FeaturePlugin } from '../types.ts'
import { Telegraphs } from './layer.ts'

export function createTelegraphPoses(): FeaturePlugin & { readonly bodies: Telegraphs } {
  const bodies = new Telegraphs()
  return {
    id: 'hero-combat-telegraph-poses',
    label: 'Combat telegraph poses',

    mount() {
      let on = true
      const proto = MotionDrive.prototype
      const { update } = proto
      const mine = (proto.update = function (this: MotionDrive, dt, s): void {
        update.call(this, dt, s)
        if (!on || !(dt > 0)) return
        try {
          bodies.after(this, dt, s)
        } catch (e) {
          // (this runs inside the game's own frame: a body without the flourish is better than no picture)
          on = false
          console.error('The telegraph poses are switched off:', e)
        }
      })
      return () => {
        on = false
        bodies.clear()
        // (somebody may have wrapped it again after us: theirs stays, and ours only passes on)
        if (proto.update === mine) proto.update = update
      }
    },

    /** Who shows what, for checks. */
    bodies,
  }
}

export default createTelegraphPoses()
