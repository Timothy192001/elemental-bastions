import { BaseWalker } from '../../bases/walker/index.ts'
import { CaptainAnimator } from '../../game/captain.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { free } from '../ref-sprint-responsiveness/rules.ts'
import type { FeaturePlugin } from '../types.ts'
import { Carriage } from './carriage.ts'

let forget: (() => void) | undefined

const plugin: FeaturePlugin = {
  id: 'astra-turn-banking-stop-decel',
  label: 'Cornering and planted stops',
  onModeChange() { forget?.() },
  mount(ctx) {
    const carriage = new Carriage()
    let hero: MotionDrive | null = null
    let live = true
    let yard = false
    let moving = false
    let sprint = false
    let settings = getSettings()
    function clear() {
      hero = null
      yard = false
      carriage.bind(null)
    }
    const unsubscribe = onSettingsChange(next => {
      if (settings.reduceMotion !== next.reduceMotion || settings.quality !== next.quality) clear()
      settings = next
    })

    function claim(drive: MotionDrive, home: boolean): boolean {
      const holder = drive.body.root.parent
      if (!holder?.parent) return false
      if (home) {
        if (!holder.name.startsWith('base-hero-')) return false
      } else {
        const owner = hero?.body.root.parent?.parent
        if (owner === ctx.scene || owner?.parent === ctx.scene) return false
        if (holder.parent !== ctx.scene && holder.parent.children[1]?.name !== 'ring') return false
        const at = ctx.player()
        const m = holder.matrixWorld.elements
        if (!at || Math.abs(at.x - m[12]) > 0.06 || Math.abs(at.z - m[14]) > 0.06) return false
      }
      hero = drive
      carriage.bind(drive.body)
      return true
    }

    // The yard retains its wish briefly on release. Take the actual input
    // for this tick, including the deliberate sprint filter.
    const walker = BaseWalker.prototype
    const walk = walker.update
    const walked: BaseWalker['update'] = function (this: BaseWalker, dt, input) {
      if (live && ctx.mode === 'city') {
        yard = true
        moving = input.moveX !== 0 || input.moveY !== 0
        sprint = input.sprint
      }
      walk.call(this, dt, input)
    }

    // BaseHero and CharacterFlair both finish here, after their last pose
    // writes and before the sole sampler updates the world matrices.
    const boots = CaptainAnimator.prototype
    const { groundBoots } = boots
    const grounded: CaptainAnimator['groundBoots'] = function (this: CaptainAnimator, dt, s) {
      const drive = this.motion
      if (live && drive && !settings.reduceMotion && dt > 0) {
        const mode = ctx.mode
        const home = mode === 'city'
        if (ctx.paused || (!home && (ctx.phase !== 'play' || mode === 'visit' || mode === 'base' || mode === 'menu'))) {
          if (hero) clear()
        } else if (hero === drive || claim(drive, home)) {
          const p = drive.place
          if (dt > 0.1 || this.lite || drive.casting || s.pounding || s.cast || !free(drive.body.graph.state, s)) carriage.reset()
          else {
            const stick = home && yard ? moving : p.wishX !== 0 || p.wishZ !== 0
            carriage.balance.step(p, dt, stick, home && yard ? sprint : p.sprint)
            carriage.apply(drive, dt, settings.quality === 'low')
          }
          yard = false
        }
      }
      groundBoots.call(this, dt, s)
    }
    const proto = MotionDrive.prototype
    let reset: MotionDrive['reset'] | undefined
    const restarted = function (this: MotionDrive) {
      if (this === hero) clear()
      reset!.call(this)
    }
    walker.update = walked
    boots.groundBoots = grounded
    // The sprint and foot layers join reset on the initial mode notice.
    // Join in that same order so reverse teardown restores every owner.
    function join() {
      clear()
      if (reset) return
      reset = proto.reset
      proto.reset = restarted
    }
    forget = join
    return () => {
      live = false
      clear()
      unsubscribe()
      if (forget === join) forget = undefined
      if (walker.update === walked) walker.update = walk
      if (boots.groundBoots === grounded) boots.groundBoots = groundBoots
      if (reset && proto.reset === restarted) proto.reset = reset
    }
  },
}
export default plugin
