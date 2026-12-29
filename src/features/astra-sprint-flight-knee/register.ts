import { CaptainAnimator } from '../../game/captain.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { ramp } from '../../game/motion-math.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { Flight } from './flight.ts'

let change: (() => void) | undefined

const plugin: FeaturePlugin = {
  id: 'astra-sprint-flight-knee',
  label: 'Sprint flight and knee drive',
  onModeChange() { change?.() },
  mount(ctx) {
    const flight = new Flight()
    let hero: MotionDrive | null = null
    let weight = 0
    let locked = false
    let live = true
    let reduced = getSettings().reduceMotion
    const unsubscribe = onSettingsChange(s => {
      reduced = s.reduceMotion
      if (reduced) weight = 0
    })
    const forget = () => {
      flight.bind(null)
      hero = null
      locked = false
      weight = 0
    }

    function player(drive: MotionDrive): boolean {
      const holder = drive.body.root.parent
      if (!holder?.parent) return false
      if (ctx.mode === 'city') return holder.name.startsWith('base-hero-')
      if (ctx.mode === 'menu' || ctx.mode === 'visit' || ctx.mode === 'base') return false
      const owner = hero?.body.root.parent?.parent
      if (owner === ctx.scene || owner?.parent === ctx.scene) return false
      if (holder.parent !== ctx.scene && holder.parent.children[1]?.name !== 'ring') return false
      const at = ctx.player()
      const e = holder.matrixWorld.elements
      return !!at && Math.abs(e[12] - at.x) < 0.06 && Math.abs(e[14] - at.z) < 0.06
    }

    const proto = MotionDrive.prototype
    let update: MotionDrive['update'], reset: MotionDrive['reset']
    const moved: MotionDrive['update'] = function (this: MotionDrive, dt, s) {
      if (this === hero) locked = false
      update.call(this, dt, s)
      if (!live || reduced || !(dt > 0)) return
      const { body, place } = this
      const { graph } = body
      if (dt > 0.1 || !s.alive || !s.grounded || s.flying || s.dodging || s.sliding ||
          s.crouching || s.charging || s.blocking || s.stunned || s.staggered || s.downT >= 0 ||
          s.dashT >= 0 || this.casting || graph.state !== 'loco' || graph.shown.clip?.role !== 'sprint') {
        if (this === hero) weight = 0
        return
      }
      if (this !== hero) {
        if (!player(this)) return
        flight.bind(body)
        hero = this
        weight = 0
      }
      const { vx, vz, yaw, wishX, wishZ } = place
      const speed = Math.sqrt(vx * vx + vz * vz)
      const forward = vx * Math.sin(yaw) + vz * Math.cos(yaw)
      // A launch must settle first. Release on lost intent or a cut, even
      // while momentum carries the player forward at full speed.
      const steady = speed > 4.2 && (ctx.mode === 'city' || place.sprint) &&
        vx * wishX + vz * wishZ > 0.85 * speed
      weight = steady ? Math.min(1, weight + dt / 0.2) : Math.max(0, weight - dt / 0.08)
      if (weight > 0 && speed > 4.2) {
        const amount = ramp(weight, 0, 1) * ramp(speed, 4.2, 5.1) * ramp(forward / speed, 0.85, 0.98)
        if (amount > 0) flight.apply(body, place, amount, forward * dt)
        locked = amount === 1
      }
    }
    // A late transition blend can carry a little swing into the first
    // loaded frames. Restore only the support leg before sole sampling.
    const boots = CaptainAnimator.prototype
    const { groundBoots } = boots
    const grounded: CaptainAnimator['groundBoots'] = function (this: CaptainAnimator, dt, s) {
      if (!live || !locked || !hero || this.motion !== hero) return groundBoots.call(this, dt, s)
      const landing = flight.hold(hero.body)
      const root = hero.body.root
      const y = root.position.y
      groundBoots.call(this, dt, s)
      // Never pull an approaching sole onto the ground a frame early.
      if (landing && s.speed * dt > 0.3 * hero.body.rest.leg && root.position.y < y) {
        root.position.y = y
        root.updateMatrixWorld(true)
      }
    }
    boots.groundBoots = grounded
    const restarted = function (this: MotionDrive) {
      if (this === hero) forget()
      reset.call(this)
    }
    // Join on the registry's initial mode announcement, after the other
    // layers have mounted. Combat hip rotation can otherwise move a plant.
    let joined = false
    const join = () => {
      forget()
      if (joined) return
      joined = true
      update = proto.update
      reset = proto.reset
      proto.update = moved
      proto.reset = restarted
    }
    change = join
    return () => {
      live = false
      unsubscribe()
      forget()
      if (change === join) change = undefined
      if (boots.groundBoots === grounded) boots.groundBoots = groundBoots
      if (proto.update === moved) proto.update = update
      if (proto.reset === restarted) proto.reset = reset
    }
  },
}

export default plugin
