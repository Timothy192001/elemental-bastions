// Punch pressed in a jump lands with the boots. The game only strikes from the ground and forgets an early press after 0.36 s, so
// a press in the first half of a jump did nothing at all. No button, nothing on the page; the blow is the game's own. README.md.
import { Input } from '../../game/input.ts'
import { MoveRunner } from '../charged-techniques/seam.ts'
import type { FeaturePlugin } from '../types.ts'
import { JumpIn, type JumpInSight } from './rules.ts'

const plugin: FeaturePlugin = {
  id: 'jump-in-strike',
  label: 'A Punch pressed in a jump strikes on landing',
  mount() {
    let live = true
    let input: Input | null = null
    const wait = new JumpIn()
    const sight: JumpInSight = { down: false, grounded: true, y: 0, vy: 0, airJumps: 0, busy: false }
    const { sample } = Input.prototype
    const { drive } = MoveRunner.prototype
    // (what is held, whatever it is pressed with: a finger, a key, the mouse, a controller)
    const sampled = function (this: Input): void {
      sample.call(this)
      input = this
    }
    const driven: MoveRunner['drive'] = function (this: MoveRunner, actor, stick, on, dt) {
      const d = drive.call(this, actor, stick, on, dt)
      if (!live || !stick || !input) return d
      const mv = actor.mv
      sight.down = input.attack || d.punch // (the phone's button comes with the drive)
      sight.grounded = mv.grounded
      sight.y = mv.y
      sight.vy = mv.vy
      sight.airJumps = mv.airJumpsUsed
      sight.busy = !on || !actor.alive || actor.stunT > 0 || mv.flying || d.guard || !!d.started || !d.free || input.heavy ||
        // (a press just before the ground is the game's own already: one press, one blow)
        ((actor as { swing?: number }).swing ?? -1) >= 0
      if (wait.step(dt, sight)) d.punch = true
      return d
    }
    Input.prototype.sample = sampled
    MoveRunner.prototype.drive = driven
    return () => {
      live = false
      if (Input.prototype.sample === sampled) Input.prototype.sample = sample
      if (MoveRunner.prototype.drive === driven) MoveRunner.prototype.drive = drive
    }
  },
}

export default plugin
