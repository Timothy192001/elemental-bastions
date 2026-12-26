import type { Object3D } from 'three'
import type { CaptainState } from '../../game/captain.ts'
import { ContactShadows } from '../../game/contact-shadow.ts'
import { MotionBody } from '../../game/motion-body.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { Momentum } from './momentum.ts'
import { Scuff } from './scuff.ts'

function free(state: string, s: CaptainState): boolean {
  return s.alive && s.grounded && !s.flying && !s.dodging && !s.sliding && !s.crouching &&
    !s.charging && !s.blocking && !s.stunned && !s.staggered && s.downT < 0 && s.dashT < 0 &&
    (state === 'loco' || state === 'idle' || state === 'start' || state === 'stop' || state === 'pivot')
}

let forget: (() => void) | undefined

const plugin: FeaturePlugin = {
  id: 'astra-loco-inertia',
  label: 'First step, braking and turns',
  onModeChange() { forget?.() },
  mount(ctx) {
    const lean = new Momentum()
    const scuffs = [new Scuff(), new Scuff()]
    const toes: (Object3D | undefined)[] = [undefined, undefined]
    let hero: MotionDrive | null = null
    let scene: Object3D | null = null
    let ground: CaptainState['groundAt'] = null
    let floor = 0
    let elapsed = 0
    let live = true
    let reduced = getSettings().reduceMotion
    const unsubscribe = onSettingsChange(s => {
      reduced = s.reduceMotion
      if (reduced) clear()
    })

    function clear(): void {
      lean.reset()
      scuffs[0].reset()
      scuffs[1].reset()
      elapsed = 0
      ground = null
    }
    function leave(): void {
      clear()
      hero = scene = null
      toes[0] = toes[1] = undefined
    }
    forget = leave

    function player(drive: MotionDrive): boolean {
      if (hero === drive) return true
      const root = drive.body.root
      const holder = root.parent
      const mode = ctx.mode
      if (!holder || mode === 'menu' || mode === 'base' || mode === 'visit') return false
      if (mode === 'city') {
        if (!holder.name.startsWith('base-hero-') || !holder.parent) return false
        scene = holder.parent
      } else {
        const owner = hero?.body.root.parent?.parent
        if (owner === ctx.scene || owner?.parent === ctx.scene) return false
        if (holder.parent !== ctx.scene && holder.parent?.children[1]?.name !== 'ring') return false
        // Only query the player's coordinates when acquiring a new body.
        const at = ctx.player()
        const e = holder.matrixWorld.elements
        if (!at || Math.abs(e[12] - at.x) > 0.06 || Math.abs(e[14] - at.z) > 0.06) return false
        scene = ctx.scene
      }
      clear()
      hero = drive
      toes[0] = root.getObjectByName('ball_l')
      toes[1] = root.getObjectByName('ball_r')
      return true
    }

    function relaxed(): boolean {
      if (ctx.mode !== 'city' || !scene) return false
      // A raid on the walls uses the city hero and its calm stance.
      const children = scene.children
      for (let i = 0; i < children.length; i++)
        if (children[i].name === 'defend' && children[i].visible) return false
      return true
    }

    // Join the graph's original write, before arm easing and cloth. Subsequent
    // writes of the same pose must not apply the impulse twice.
    const drive = MotionDrive.prototype
    const body = MotionBody.prototype
    const contacts = ContactShadows.prototype
    const { update, reset } = drive
    const { write } = body
    const { end } = contacts
    let current: CaptainState | null = null
    let seconds = 0
    const moved: MotionDrive['update'] = function (this: MotionDrive, dt, s) {
      if (!live || !(dt > 0) || !player(this)) return update.call(this, dt, s)
      seconds = dt
      current = s
      try { update.call(this, dt, s) }
      finally { current = null }
    }
    const posed: MotionBody['write'] = function (this: MotionBody, pose, loose) {
      if (current && hero?.body === this && pose === this.graph.pose) {
        const s = current
        current = null
        if (reduced || seconds > 0.15 || !free(this.graph.state, s)) clear()
        else {
          const p = hero.place
          lean.step(seconds, p, relaxed())
          lean.apply(pose, p.yaw)
          ground = s.groundAt
          floor = s.baseY
          elapsed = seconds
        }
      }
      write.call(this, pose, loose)
    }
    // Both the city's boot layer and the field have measured the drawn feet
    // by now. Their shadows follow sole pressure and their dust fires on impact.
    const drawn = function (this: ContactShadows) {
      if (live && hero && this.mesh.parent === scene && !reduced) {
        const p = hero.place
        const height = hero.body.rest.ball
        for (let i = 0; i < 2; i++) {
          const toe = toes[i]
          if (!toe) continue
          if (elapsed > 0) {
            const e = toe.matrixWorld.elements
            scuffs[i].step(elapsed, e[12], e[13] - height, e[14], p, ground, floor)
          }
          scuffs[i].draw(this)
        }
        elapsed = 0
      }
      end.call(this)
    }
    const restarted = function (this: MotionDrive) {
      if (this === hero) leave()
      reset.call(this)
    }
    drive.update = moved
    drive.reset = restarted
    body.write = posed
    contacts.end = drawn
    return () => {
      live = false
      unsubscribe()
      leave()
      if (forget === leave) forget = undefined
      if (drive.update === moved) drive.update = update
      if (drive.reset === restarted) drive.reset = reset
      if (body.write === posed) body.write = write
      if (contacts.end === drawn) contacts.end = end
    }
  },
}
export default plugin
