import { MotionDrive } from '../../game/motion-drive.ts'
import { ramp } from '../../game/motion-math.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { free } from '../ref-sprint-responsiveness/rules.ts'
import type { FeaturePlugin } from '../types.ts'
import { SprintPose } from './pose.ts'

let forget: (() => void) | undefined

const plugin: FeaturePlugin = {
  id: 'astra-sprint-realism-v2',
  label: 'Sprint posture and push-off',
  onModeChange() { forget?.() },
  mount(ctx) {
    const pose = new SprintPose()
    let hero: MotionDrive | null = null
    let live = true
    let reduced = getSettings().reduceMotion
    // Mutable numeric fields avoid boxing the previous velocity in the closure.
    const run = { vx: 0, vz: 0, steady: 0 }

    function clear() {
      hero = null
      run.steady = run.vx = run.vz = 0
      pose.clear()
    }
    forget = clear
    const unsubscribe = onSettingsChange(s => {
      reduced = s.reduceMotion
      if (reduced) clear()
    })

    function claim(drive: MotionDrive): boolean {
      const holder = drive.body.root.parent
      if (!holder?.parent) return false
      if (ctx.mode === 'city') {
        if (!holder.name.startsWith('base-hero-')) return false
      } else {
        const owner = hero?.body.root.parent?.parent
        if (owner === ctx.scene || owner?.parent === ctx.scene) return false
        if (holder.parent !== ctx.scene && holder.parent.children[1]?.name !== 'ring') return false
        const at = ctx.player()
        const m = holder.matrixWorld.elements
        if (!at || Math.abs(m[12] - at.x) > 0.06 || Math.abs(m[14] - at.z) > 0.06) return false
      }
      hero = drive
      run.steady = 0
      pose.bind(drive.body)
      return true
    }

    const drive = MotionDrive.prototype
    const { update, reset } = drive
    const moved: MotionDrive['update'] = function (this: MotionDrive, dt, s) {
      update.call(this, dt, s)
      if (!live || reduced || ctx.paused || !(dt > 0) || ctx.mode === 'menu' || ctx.mode === 'base' ||
          ctx.mode === 'visit' || (ctx.mode !== 'city' && ctx.phase !== 'play') ||
          (hero !== this && !claim(this))) return
      const { vx, vz, yaw, wishX, wishZ, sprint } = this.place
      const dx = vx - run.vx, dz = vz - run.vz
      run.vx = vx
      run.vz = vz
      const graph = this.body.graph
      // Leave acceleration, cuts and braking to the start/turn/stop layer.
      // The Base can infer wishes from travel, below the field sprint threshold.
      const speed = Math.sqrt(vx * vx + vz * vz)
      if (dt > 0.1 || speed <= 4.3 || (ctx.mode !== 'city' && !sprint) ||
          graph.state !== 'loco' || this.casting || !free(graph.state, s)) {
        run.steady = 0
        return
      }
      const cutting = vx * wishX + vz * wishZ < speed * 0.8 || dx * dx + dz * dz > 36 * dt * dt
      run.steady = cutting ? Math.max(0, run.steady - 4 * dt) : Math.min(0.32, run.steady + dt)
      const forward = (vx * Math.sin(yaw) + vz * Math.cos(yaw)) / speed
      const weight = ramp(run.steady, 0.1, 0.32) * ramp(speed, 4.3, 5.1) * ramp(forward, 0.87, 0.99)
      if (weight) pose.apply(this.body, weight)
    }
    const restarted = function (this: MotionDrive) {
      if (hero === this) clear()
      reset.call(this)
    }
    drive.update = moved
    drive.reset = restarted
    return () => {
      live = false
      clear()
      unsubscribe()
      if (forget === clear) forget = undefined
      if (drive.update === moved) drive.update = update
      if (drive.reset === restarted) drive.reset = reset
    }
  },
}
export default plugin
