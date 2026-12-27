import type { CaptainState } from '../../game/captain.ts'
import { MotionBody } from '../../game/motion-body.ts'
import { MotionDrive, needsLegs } from '../../game/motion-drive.ts'
import { isRole } from '../../game/motion-roles.ts'
import type { MotionClip, MoveShow } from '../../game/motion-types.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { CombatMotion } from './motion.ts'

let forget: (() => void) | undefined

const plugin: FeaturePlugin = {
  id: 'astra-ref-combat-dodge-blend',
  label: 'Running casts and dodge recovery',
  onModeChange() { forget?.() },
  mount(ctx) {
    const motion = new CombatMotion()
    let hero: MotionDrive | null = null
    let state: CaptainState | null = null
    let cast: MotionClip | null = null
    let overlay: MoveShow | null = null
    let seconds = 0
    let live = true
    const settings = getSettings()
    let reduced = settings.reduceMotion
    let low = settings.quality === 'low'
    const off = onSettingsChange(s => {
      if (s.reduceMotion !== reduced) clear()
      reduced = s.reduceMotion
      low = s.quality === 'low'
    })

    function clear(): void {
      hero = null
      cast = null
      motion.reset()
    }
    forget = clear

    function player(drive: MotionDrive): boolean {
      if (hero === drive) return true
      const owner = hero?.body.root.parent?.parent
      if (owner === ctx.scene || owner?.parent === ctx.scene) return false
      const holder = drive.body.root.parent
      if (!holder || (holder.parent !== ctx.scene &&
          (holder.parent?.parent !== ctx.scene || holder.parent.children[1]?.name !== 'ring'))) return false
      const p = ctx.player()
      const m = holder.matrixWorld.elements
      if (!p || Math.abs(p.x - m[12]) > .06 || Math.abs(p.z - m[14]) > .06) return false
      clear()
      hero = drive
      return true
    }

    const drive = MotionDrive.prototype, body = MotionBody.prototype
    const { update, reset } = drive
    const { update: solve, write } = body
    const moved: MotionDrive['update'] = function (this: MotionDrive, dt, s) {
      if (!live || reduced || !(dt > 0) || ctx.paused || ctx.phase !== 'play' ||
          s.calm || ctx.mode === 'city' || !player(this)) return update.call(this, dt, s)
      if (dt > .15 || !s.alive || s.downT >= 0 || s.stunned || s.staggered || s.pounding ||
          s.flying || s.sliding || s.blocking || s.crouching || s.flipped) {
        motion.reset()
        return update.call(this, dt, s)
      }
      state = s
      seconds = dt
      try { update.call(this, dt, s) }
      finally { state = null }
    }
    const solved: MotionBody['update'] = function (this: MotionBody, dt, input, place) {
      if (!state || hero?.body !== this) return solve.call(this, dt, input, place)
      const move = input.move
      cast = null
      if (move && move.legs > 0 && !move.lift && input.grounded && !state.dodging &&
          state.dashT < 0 && !needsLegs(move.clip)) {
        // Enter at a run. Keep the arms separate as the player slows,
        // until the planted cast can take the weight again.
        const threshold = motion.serial === move.serial ? 1.3 : 2.4
        if (input.vx * input.vx + input.vz * input.vz >= threshold * threshold)
          cast = isRole(move.clip) ? this.lib.get(move.clip) : this.lib.named(move.clip)
      }
      if (!cast || !move) return solve.call(this, dt, input, place)
      overlay = move
      input.move = null
      try { solve.call(this, dt, input, place) }
      finally {
        input.move = move
        overlay = null
      }
    }
    const posed: MotionBody['write'] = function (this: MotionBody, pose, loose) {
      // Only the original solved pose. Later writes already include this layer.
      if (state && hero?.body === this && pose === this.graph.pose) {
        const s = state
        state = null
        motion.cast(this.graph, seconds, cast, overlay, s)
        motion.step(seconds, s, hero.place, this.graph, !!cast, low)
      }
      write.call(this, pose, loose)
    }
    const restarted = function (this: MotionDrive) {
      if (this === hero) clear()
      reset.call(this)
    }
    drive.update = moved
    drive.reset = restarted
    body.update = solved
    body.write = posed
    return () => {
      live = false
      off()
      clear()
      if (forget === clear) forget = undefined
      if (drive.update === moved) drive.update = update
      if (drive.reset === restarted) drive.reset = reset
      if (body.update === solved) body.update = solve
      if (body.write === posed) body.write = write
    }
  },
}

export default plugin
