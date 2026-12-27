import { CaptainAnimator } from '../../game/captain.ts'
import { MotionBody } from '../../game/motion-body.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { ramp } from '../../game/motion-math.ts'
import type { FeaturePlugin } from '../types.ts'
import { flight } from './flight.ts'

let forget: (() => void) | undefined

const plugin: FeaturePlugin = {
  id: 'astra-ref-sprinter-airborne',
  label: 'Airborne sprint',
  onModeChange() { forget?.() },
  mount(ctx) {
    let hero: MotionDrive | null = null
    let live = true
    let weight = 0
    let walking = false
    let free = 0
    const clear = () => {
      hero = null
      weight = free = 0
    }
    forget = clear

    function player(drive: MotionDrive): boolean {
      const holder = drive.body.root.parent
      if (!holder) return false
      if (ctx.mode === 'city') return holder.name.startsWith('base-hero-')
      if (ctx.mode === 'menu' || ctx.mode === 'visit' || ctx.mode === 'base') return false
      // Only locate the player on acquisition. Exclude the crowd and the
      // other fighters even when an army shares the player's motion library.
      if (hero === drive) return true
      const owner = hero?.body.root.parent
      if (owner?.parent === ctx.scene || owner?.parent?.parent === ctx.scene) return false
      if (holder.parent !== ctx.scene && holder.parent?.children[1]?.name !== 'ring') return false
      const at = ctx.player()
      const e = holder.matrixWorld.elements
      return !!at && Math.abs(e[12] - at.x) < 0.06 && Math.abs(e[14] - at.z) < 0.06
    }

    function atHome(): boolean {
      // The wall fight shares the Base hero and the city mode.
      const children = hero?.body.root.parent?.parent?.children
      if (!children || ctx.mode !== 'city') return false
      for (let i = 0; i < children.length; i++) {
        if (children[i].name === 'defend' && children[i].visible) return false
      }
      return true
    }

    const drive = MotionDrive.prototype
    const body = MotionBody.prototype
    const boots = CaptainAnimator.prototype
    const { update, reset } = drive
    const { write } = body
    const { groundBoots } = boots

    const moved: MotionDrive['update'] = function (this: MotionDrive, dt, s) {
      if (!live || !(dt > 0) || !player(this)) return update.call(this, dt, s)
      hero = this
      free = weight = 0
      if (s.alive && s.grounded && !s.flying && !s.dodging && !s.sliding && !s.crouching &&
          !s.charging && !s.blocking && !s.stunned && !s.staggered && s.downT < 0 && s.dashT < 0) {
        // Full stick without sprint tops out at 1.6 m/s in the yard.
        // Follow measured speed through launch and braking.
        const { vx, vz, yaw } = this.place
        const speed = Math.sqrt(vx * vx + vz * vz)
        walking = speed > 0.15 && speed < 2.4 && atHome()
        if (walking || speed > 3.95) {
          const forward = (vx * Math.sin(yaw) + vz * Math.cos(yaw)) / speed
          const pace = walking ? ramp(speed, 0.15, 1.35) * ramp(speed, 2.4, 1.6) : ramp(speed, 3.95, 5.1)
          weight = pace * ramp(forward, 0.8, 0.98)
        }
      }
      try { update.call(this, dt, s) }
      finally { weight = 0 }
    }

    // The original write follows the shared stride layer. Later combat
    // passes may rewrite this pose and must not accumulate corrections.
    const posed: MotionBody['write'] = function (this: MotionBody, pose, loose) {
      if (weight > 0 && this === hero?.body && pose === this.graph.pose && this.graph.state === 'loco') {
        free = flight(this, weight, walking)
        weight = 0
      }
      write.call(this, pose, loose)
    }

    const grounded: CaptainAnimator['groundBoots'] = function (this: CaptainAnimator, dt, s) {
      if (!live || !free || !hero || this.motion !== hero) return groundBoots.call(this, dt, s)
      // The controller is grounded throughout a stride. The final mesh
      // pass would therefore pull the lower boot all the way down in flight.
      // Keep every upward correction for actual sole penetration.
      const root = hero.body.root
      const y = root.position.y
      groundBoots.call(this, dt, s)
      if (root.position.y < y) {
        root.position.y += (y - root.position.y) * free
        root.updateMatrixWorld(true)
      }
    }
    const restarted = function (this: MotionDrive) {
      if (this === hero) clear()
      reset.call(this)
    }
    drive.update = moved
    drive.reset = restarted
    body.write = posed
    boots.groundBoots = grounded
    return () => {
      live = false
      clear()
      if (forget === clear) forget = undefined
      if (drive.update === moved) drive.update = update
      if (drive.reset === restarted) drive.reset = reset
      if (body.write === posed) body.write = write
      if (boots.groundBoots === grounded) boots.groundBoots = groundBoots
    }
  },
}
export default plugin
