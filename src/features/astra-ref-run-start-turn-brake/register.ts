import { BaseWalker } from '../../bases/walker/index.ts'
import type { CaptainState } from '../../game/captain.ts'
import { MotionBody } from '../../game/motion-body.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import type { FullGraph } from '../../game/motion-graph.ts'
import { GAIT, Legs } from '../../game/motion-legs.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { Puffs } from '../astra-ref-ribbon-speed/effects.ts'
import { free } from '../ref-sprint-responsiveness/rules.ts'
import type { FeaturePlugin } from '../types.ts'
import { Effort } from './effort.ts'
import { reach, transfer } from './pose.ts'

let forget: (() => void) | undefined

const plugin: FeaturePlugin = {
  id: 'astra-ref-run-start-turn-brake',
  label: 'Sprint drive, bank and brake',
  onModeChange() { forget?.() },
  mount(ctx) {
    const effort = new Effort()
    const dust = new Puffs()
    dust.mesh.name = 'brake-dust'
    dust.mesh.visible = false
    let settings = getSettings()
    let live = true
    let hero: MotionDrive | null = null
    let current: CaptainState | null = null
    let seconds = 0
    let yardInput = false
    let moving = false
    let sprint = false

    function clear() {
      hero = current = null
      yardInput = false
      effort.reset()
      dust.reset()
      dust.mesh.visible = false
      dust.mesh.removeFromParent()
    }
    forget = clear
    const unsubscribe = onSettingsChange(s => {
      if (s.reduceMotion !== settings.reduceMotion || s.quality !== settings.quality) clear()
      settings = s
    })

    function claim(drive: MotionDrive): boolean {
      const holder = drive.body.root.parent
      if (!holder?.parent) return false
      const home = ctx.mode === 'city'
      if (home) {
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
      effort.reset()
      dust.reset()
      dust.mesh.visible = false
      if (settings.quality !== 'low') (home ? holder.parent : ctx.scene).add(dust.mesh)
      return true
    }

    function scuff(drive: MotionDrive, s: CaptainState, side: number) {
      const at = side * 3
      const balls = (drive.body.graph as FullGraph).legs.balls
      const m = drive.body.root.parent!.matrixWorld.elements
      const foot = dust.origin
      foot.x = m[12] + m[0] * balls[at] + m[8] * balls[at + 2]
      foot.z = m[14] + m[2] * balls[at] + m[10] * balls[at + 2]
      foot.y = s.groundAt ? s.groundAt(foot.x, foot.z) : s.baseY
      dust.emit(-2 * Math.sin(drive.place.yaw), -2 * Math.cos(drive.place.yaw))
      dust.mesh.visible = true
    }

    const walker = BaseWalker.prototype
    const drive = MotionDrive.prototype
    const body = MotionBody.prototype
    const walk = walker.update
    const { update, reset } = drive
    const { write } = body
    const { update: plant } = Legs.prototype

    // The yard's last nonzero wish persists after release. Read the actual
    // stick for this tick, after the deliberate sprint filter, without
    // changing its value or the walker's acceleration.
    const walked: BaseWalker['update'] = function (this: BaseWalker, dt, input) {
      if (live && ctx.mode === 'city') {
        yardInput = true
        moving = input.moveX !== 0 || input.moveY !== 0
        sprint = input.sprint
      }
      walk.call(this, dt, input)
    }
    const moved: MotionDrive['update'] = function (this: MotionDrive, dt, s) {
      if (!live || settings.reduceMotion || ctx.paused || !(dt > 0) ||
          (ctx.mode !== 'city' && ctx.phase !== 'play') || ctx.mode === 'visit' || ctx.mode === 'base' || ctx.mode === 'menu' ||
          (hero !== this && !claim(this))) return update.call(this, dt, s)
      current = s
      seconds = dt
      try { update.call(this, dt, s) }
      finally {
        current = null
        yardInput = false
      }
      if (dust.mesh.visible) dust.step(dt)
    }
    // In a match the stop clip can land with both boots under the hips.
    // Reach while the foot is free, before the solver chooses its world
    // contact. The solver owns the whole hold and the recovery step.
    const landing: Legs['update'] = function (this: Legs, pose, dt, place, want) {
      if (current && effort.brake && hero && want.kind === GAIT && hero.body.graph.state === 'stop' &&
          pose === hero.body.graph.pose && free('stop', current)) {
        reach(hero.body, effort, this)
      }
      plant.call(this, pose, dt, place, want)
    }
    // Only the original graph write. Other layers may write the same pose
    // again for arms or cloth. The airborne pass has already set the swing.
    const posed: MotionBody['write'] = function (this: MotionBody, pose, loose) {
      if (current && hero?.body === this && pose === this.graph.pose) {
        const s = current
        current = null
        if (seconds > 0.1 || !free(this.graph.state, s)) effort.reset()
        else {
          const p = hero.place
          const home = ctx.mode === 'city'
          const stick = yardInput ? moving : p.wishX !== 0 || p.wishZ !== 0
          effort.step(seconds, p, stick, yardInput ? sprint : p.sprint, home)
          if (effort.launch || effort.bank || effort.brake) {
            const side = transfer(this, effort, home)
            if (side >= 0 && effort.dust && settings.quality !== 'low') {
              effort.dust = false
              scuff(hero, s, side)
            }
          }
        }
      }
      write.call(this, pose, loose)
    }
    const restarted = function (this: MotionDrive) {
      if (this === hero) clear()
      reset.call(this)
    }
    walker.update = walked
    drive.update = moved
    drive.reset = restarted
    body.write = posed
    Legs.prototype.update = landing
    return () => {
      live = false
      clear()
      unsubscribe()
      if (forget === clear) forget = undefined
      if (walker.update === walked) walker.update = walk
      if (drive.update === moved) drive.update = update
      if (drive.reset === restarted) drive.reset = reset
      if (body.write === posed) body.write = write
      if (Legs.prototype.update === landing) Legs.prototype.update = plant
      dust.mesh.geometry.dispose()
      dust.mesh.material.dispose()
      dust.mesh.dispose()
    }
  },
}
export default plugin
