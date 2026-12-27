import { MotionDrive } from '../../game/motion-drive.ts'
import type { FullGraph } from '../../game/motion-graph.ts'
import { GAIT, Legs } from '../../game/motion-legs.ts'
import { ramp } from '../../game/motion-math.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { brake, Carriage } from './pose.ts'

let clear: (() => void) | undefined

const plugin: FeaturePlugin = {
  id: 'astra-wave5-sprint-ref-strip-verify',
  label: 'Walking contact and sprint posture',
  onModeChange() { clear?.() },
  mount(ctx) {
    let hero: MotionDrive | null = null
    let walk: Legs | null = null
    const arms = new Carriage()
    let live = true
    let reduced = getSettings().reduceMotion
    const unsubscribe = onSettingsChange(s => { reduced = s.reduceMotion })
    const forget = () => {
      hero = walk = null
      arms.bind(null)
    }
    clear = forget

    function player(drive: MotionDrive): boolean {
      const holder = drive.body.root.parent
      if (!holder?.parent) return false
      if (ctx.mode === 'city') {
        if (!holder.name.startsWith('base-hero-')) return false
        const children = holder.parent.children
        for (let i = 0; i < children.length; i++)
          if (children[i].name === 'defend' && children[i].visible) return false
        return true
      }
      if (ctx.mode === 'menu' || ctx.mode === 'visit' || ctx.mode === 'base') return false
      if (drive === hero) return true
      const owner = hero?.body.root.parent?.parent
      if (owner === ctx.scene || owner?.parent === ctx.scene) return false
      if (holder.parent !== ctx.scene && holder.parent.children[1]?.name !== 'ring') return false
      const at = ctx.player()
      const e = holder.matrixWorld.elements
      return !!at && Math.abs(e[12] - at.x) < 0.06 && Math.abs(e[14] - at.z) < 0.06
    }

    const legs = Legs.prototype
    const solve = legs.update
    // The relaxed walk can release and replant the same boot halfway
    // through support. Use the solver's walking reach allowance just
    // for this pass. The calm clip, pace and intent stay with the walker.
    const planted: Legs['update'] = function (this: Legs, pose, dt, place, want) {
      if (this !== walk || want.kind !== GAIT || want.firm) return solve.call(this, pose, dt, place, want)
      want.firm = true
      try { solve.call(this, pose, dt, place, want) }
      finally { want.firm = false }
    }

    const drives = MotionDrive.prototype
    const { update, reset } = drives
    const moved: MotionDrive['update'] = function (this: MotionDrive, dt, state) {
      if (!live || !(dt > 0) || dt > 0.1 || !state.alive || !state.grounded || state.flying ||
          state.dodging || state.sliding || state.crouching || state.charging || state.blocking ||
          state.stunned || state.staggered || state.downT >= 0 || state.dashT >= 0 || !player(this))
        return update.call(this, dt, state)
      if (hero !== this) arms.bind(this.body)
      hero = this
      const { body, place } = this
      const graph = body.graph as FullGraph
      const speed = Math.sqrt(place.vx * place.vx + place.vz * place.vz)
      const forward = place.vx * Math.sin(place.yaw) + place.vz * Math.cos(place.yaw)
      const home = ctx.mode === 'city'
      if (home && state.calm && speed >= 1 && speed <= 1.65 && forward > speed * 0.95) walk = graph.legs
      try { update.call(this, dt, state) }
      finally { walk = null }
      if (reduced || this.casting) return
      if (graph.state === 'loco' && speed > 4.2 && forward > speed * 0.85) {
        arms.apply(body, ramp(speed, 4.2, 5.1) * ramp(forward / speed, 0.85, 0.98), home)
      } else if (!home && graph.state === 'stop' && brake(body)) body.write(graph.pose, graph.loose)
    }
    const restarted = function (this: MotionDrive) {
      if (hero === this) forget()
      reset.call(this)
    }
    legs.update = planted
    drives.update = moved
    drives.reset = restarted
    return () => {
      live = false
      unsubscribe()
      forget()
      if (clear === forget) clear = undefined
      if (drives.update === moved) drives.update = update
      if (drives.reset === restarted) drives.reset = reset
      if (legs.update === planted) legs.update = solve
    }
  },
}
export default plugin
