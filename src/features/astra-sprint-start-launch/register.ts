import { BaseWalker } from '../../bases/walker/index.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { Launch } from './launch.ts'

let forget: (() => void) | undefined

const plugin: FeaturePlugin = {
  id: 'astra-sprint-start-launch',
  label: 'Sprint launch posture',
  onModeChange() { forget?.() },
  mount(ctx) {
    const launch = new Launch()
    let hero: MotionDrive | null = null
    let yard: boolean | undefined
    let live = true
    let reduced = getSettings().reduceMotion
    function clear() {
      hero = null
      yard = undefined
      launch.bind(null)
    }
    forget = clear
    const unsubscribe = onSettingsChange(s => {
      reduced = s.reduceMotion
      if (reduced) clear()
    })

    function player(drive: MotionDrive, home: boolean): boolean {
      const holder = drive.body.root.parent
      if (!holder?.parent) return false
      if (home) return holder.name.startsWith('base-hero-')
      const owner = hero?.body.root.parent?.parent
      if (owner === ctx.scene || owner?.parent === ctx.scene) return false
      if (holder.parent !== ctx.scene && holder.parent.children[1]?.name !== 'ring') return false
      const at = ctx.player()
      const m = holder.matrixWorld.elements
      return !!at && Math.abs(m[12] - at.x) < 0.06 && Math.abs(m[14] - at.z) < 0.06
    }

    const walker = BaseWalker.prototype
    const drive = MotionDrive.prototype
    const walk = walker.update
    const { update, reset } = drive
    // On release the yard retains the previous wish for a quarter second.
    const walked: BaseWalker['update'] = function (this: BaseWalker, dt, input) {
      if (live && ctx.mode === 'city') yard = input.sprint && (input.moveX !== 0 || input.moveY !== 0)
      walk.call(this, dt, input)
    }
    const moved: MotionDrive['update'] = function (this: MotionDrive, dt, state) {
      update.call(this, dt, state)
      if (!live || reduced || !(dt > 0) || ctx.paused) return
      const home = ctx.mode === 'city'
      if (!home && (ctx.mode === 'base' || ctx.mode === 'menu' || ctx.mode === 'visit' || ctx.phase !== 'play')) {
        if (hero) clear()
        return
      }
      if (hero !== this) {
        if (!player(this, home)) return
        hero = this
        launch.bind(this)
      }
      const p = this.place
      const sprint = home && yard !== undefined ? yard : p.sprint && (p.wishX !== 0 || p.wishZ !== 0)
      yard = undefined
      launch.step(this, state, dt, sprint, home)
    }
    const restarted = function (this: MotionDrive) {
      if (hero === this) clear()
      reset.call(this)
    }
    walker.update = walked
    drive.update = moved
    drive.reset = restarted
    return () => {
      live = false
      clear()
      unsubscribe()
      if (forget === clear) forget = undefined
      if (walker.update === walked) walker.update = walk
      if (drive.update === moved) drive.update = update
      if (drive.reset === restarted) drive.reset = reset
    }
  },
}
export default plugin
