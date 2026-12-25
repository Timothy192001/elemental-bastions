import type { Object3D } from 'three'
import type { CaptainState } from '../../game/captain.ts'
import { MotionBody } from '../../game/motion-body.ts'
import { CityWalk } from '../../bases/hero/walk.ts'
import { chargeElement, chargeNow } from '../../game/hold-charge.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { ramp } from '../../game/motion-math.ts'
import type { FeaturePlugin } from '../types.ts'
import { MotionLayer } from './motion.ts'

const layer = new MotionLayer()
const plugin: FeaturePlugin = {
  id: 'astra-hero-motion-v7',
  label: 'Fighter stride and combat posture',
  onModeChange() { layer.clear() },
  mount(ctx) {
    const drive = MotionDrive.prototype
    const city = CityWalk.prototype
    const update = drive.update, reset = drive.reset, walk = city.update
    let live = true
    // The player is the first ringed figure installed. Keep only its numeric ID.
    let hero = -1
    function join({ child }: { child: Object3D }) {
      if (hero < 0 && child.children[1]?.name === 'ring' && child.children[0]?.children[0]?.name === 'body')
        hero = child.id
    }
    function leave({ child }: { child: Object3D }) {
      if (child.id === hero) hero = -1
    }
    ctx.scene.children.forEach(child => join({ child }))
    ctx.scene.addEventListener('childadded', join)
    ctx.scene.addEventListener('childremoved', leave)
    // Both owners write synchronously. Polish just before that write, leaving
    // its arm easing, cloth, fingers and the later gameplay layers intact.
    const write = MotionBody.prototype.write
    let target: MotionBody | null = null
    let current: MotionDrive | null = null
    let state: CaptainState | null = null
    let seconds = 0
    const field: MotionDrive['update'] = function (this: MotionDrive, dt, s) {
      if (!live || !(dt > 0) || this.body.root.parent?.name.startsWith('base-hero-'))
        return update.call(this, dt, s)
      target = this.body
      current = this
      state = s
      seconds = dt
      try { update.call(this, dt, s) }
      finally { target = current = state = null }
    }
    const home: CityWalk['update'] = function (this: CityWalk, dt, body, s) {
      if (!live || !(dt > 0) || ctx.mode !== 'city' || !body.root.parent?.name.startsWith('base-hero-'))
        return walk.call(this, dt, body, s)
      target = body
      state = s
      seconds = dt
      try { return walk.call(this, dt, body, s) }
      finally { target = state = null }
    }
    const finish: MotionBody['write'] = function (this: MotionBody, pose, loose) {
      if (live && this === target && state && pose === this.graph.pose) {
        if (!current) {
          layer.apply(this, state, seconds, chargeElement(ctx.element), false, 1, 1, chargeNow.wall, true)
        } else {
          const p = current.place
          const speed = Math.sqrt(p.vx * p.vx + p.vz * p.vz)
          const forward = speed > .05 ? (p.vx * Math.sin(p.yaw) + p.vz * Math.cos(p.yaw)) / speed : 0
          const e = current.body.root.parent?.matrixWorld.elements
          const eye = ctx.camera.position
          const dx = e ? eye.x - e[12] : 0, dz = e ? eye.z - e[14] : 0
          const detail = 1 - ramp(dx * dx + dz * dz, 18 * 18, 42 * 42)
          const mine = current.body.root.parent?.parent?.id === hero
          layer.apply(current.body, state, seconds, chargeElement(current.element), current.casting, forward,
            mine ? 1 : detail, mine ? chargeNow.match : undefined)
        }
      }
      write.call(this, pose, loose)
    }
    MotionBody.prototype.write = finish
    const restart = function (this: MotionDrive) {
      if (live) layer.forget(this.body.root.id)
      reset.call(this)
    }
    drive.update = field
    drive.reset = restart
    city.update = home
    return () => {
      live = false
      ctx.scene.removeEventListener('childadded', join)
      ctx.scene.removeEventListener('childremoved', leave)
      layer.clear()
      if (MotionBody.prototype.write === finish) MotionBody.prototype.write = write
      if (drive.update === field) drive.update = update
      if (drive.reset === restart) drive.reset = reset
      if (city.update === home) city.update = walk
    }
  },
}
export default plugin
