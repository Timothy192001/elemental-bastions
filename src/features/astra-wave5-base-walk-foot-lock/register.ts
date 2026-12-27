import type { CaptainState } from '../../game/captain.ts'
import { MotionBody } from '../../game/motion-body.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { Footwork } from './footwork.ts'

let change: (() => void) | undefined

const plugin: FeaturePlugin = {
  id: 'astra-wave5-base-walk-foot-lock',
  label: 'Walking contact and sprint stops',
  onModeChange() { change?.() },
  mount(ctx) {
    const feet = new Footwork()
    let hero: MotionDrive | null = null
    let live = true
    let reduced = getSettings().reduceMotion
    const unsubscribe = onSettingsChange(settings => {
      reduced = settings.reduceMotion
      feet.reset()
    })
    function clear() {
      hero = null
      feet.reset()
    }

    function player(drive: MotionDrive): boolean {
      const holder = drive.body.root.parent
      const mode = ctx.mode
      if (!holder?.parent || mode === 'menu' || mode === 'base' || mode === 'visit') return false
      if (mode === 'city') {
        if (!holder.name.startsWith('base-hero-')) return false
        const children = holder.parent.children
        for (let i = 0; i < children.length; i++) {
          if (children[i].visible && children[i].name === 'defend') {
            if (hero === drive) clear()
            return false
          }
        }
      } else if (hero !== drive) {
        // Only ask for a player snapshot when acquiring the local fighter.
        const owner = hero?.body.root.parent?.parent
        if (owner === ctx.scene || owner?.parent === ctx.scene) return false
        if (holder.parent !== ctx.scene && holder.parent.children[1]?.name !== 'ring') return false
        const at = ctx.player()
        const e = holder.matrixWorld.elements
        if (!at || Math.abs(e[12] - at.x) > 0.06 || Math.abs(e[14] - at.z) > 0.06) return false
      }
      if (hero !== drive) {
        feet.reset()
        hero = drive
      }
      return true
    }

    // In the yard the graph writes the legs once. Correct that pose in
    // place, avoiding a second full write of the arms and loose cloth.
    const proto = MotionDrive.prototype
    const body = MotionBody.prototype
    let current: CaptainState | null = null
    let seconds = 0
    const { write } = body
    const posed: MotionBody['write'] = function (this: MotionBody, pose, loose) {
      if (current && this === hero?.body && pose === this.graph.pose) {
        feet.step(hero, seconds, current, true, reduced)
        current = null
      }
      write.call(this, pose, loose)
    }
    body.write = posed

    let update: MotionDrive['update'], reset: MotionDrive['reset']
    const moved: MotionDrive['update'] = function (this: MotionDrive, dt, state) {
      if (!live || !(dt > 0) || !player(this)) return update.call(this, dt, state)
      if (ctx.mode === 'city') {
        current = state
        seconds = dt
        try { update.call(this, dt, state) }
        finally { current = null }
        return
      }
      update.call(this, dt, state)
      if (feet.step(this, dt, state, false, reduced)) {
        const graph = this.body.graph
        this.body.write(graph.pose, graph.loose)
      }
    }
    const restarted = function (this: MotionDrive) {
      if (hero === this) clear()
      reset.call(this)
    }
    // The registry announces the initial mode after all mounts. Join then
    // so that the gait, trunk inertia and heel roll have finished writing.
    let joined = false
    const join = () => {
      clear()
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
      clear()
      unsubscribe()
      if (change === join) change = undefined
      if (body.write === posed) body.write = write
      if (proto.update === moved) proto.update = update
      if (proto.reset === restarted) proto.reset = reset
    }
  },
}
export default plugin
