import { DirectionalLight } from 'three'
import { castLine, type Shape } from '../../bases/walker/collide.ts'
import { BaseWalker } from '../../bases/walker/walker.ts'
import { ramp } from '../../game/motion-math.ts'
import { getSettings, onSettingsChange, type Settings } from '../../game/settings.ts'
import { HeroFace } from '../hero-facial-expressions/hero-face.ts'
import { FaceClock } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

class Daylight {
  amount = 0
  check = 0
  clear = false
  readonly sun: DirectionalLight

  constructor(sun: DirectionalLight) {
    this.sun = sun
  }

  glare(walker: BaseWalker, dt: number): number {
    const { sun } = this
    const { x, z, yaw } = walker.state
    // The shadow camera follows the player. Both ends of the light move.
    const dx = sun.position.x - sun.target.position.x
    const dy = sun.position.y - sun.target.position.y
    const dz = sun.position.z - sun.target.position.z
    const length = Math.sqrt(dx * dx + dy * dy + dz * dz)
    if (!sun.visible || dy <= 0 || !length) return 0
    const facing = (Math.sin(yaw) * dx + Math.cos(yaw) * dz) / length
    const strength = ramp(sun.intensity, 1.25, 3.2) * ramp(facing, 0.35, 0.92)
    this.check -= dt
    if (!strength) return 0
    if (this.check <= 0) {
      // Borrow the orbit camera's height-aware wall and building outlines.
      // Read them again after building changes. No scene raycasts.
      const shapes = (walker as unknown as { shapes?: Shape[] }).shapes
      this.clear = !!shapes && castLine(shapes, x, z, dx / length, dz / length, 90, 1.56, dy / length) === 90
      this.check = 0.1
    }
    return this.clear ? strength : 0
  }
}

const plugin: FeaturePlugin = {
  id: 'sunlit-eyes',
  label: 'Shield the eyes from low sunlight',
  mount() {
    let live = true, enabled = false
    const settings = (s: Settings) => { enabled = !s.reduceMotion && s.quality !== 'low' }
    settings(getSettings())
    const off = onSettingsChange(settings)
    const faces = new WeakMap<FaceClock, Daylight>()
    const find = HeroFace.find
    const fit: typeof find = HeroFace.find = (root, seed) => {
      const face = find(root, seed)
      if (live && face && root.parent?.name.startsWith('base-hero-')) {
        const sun = root.parent.parent?.getObjectByName('city-sun')
        if (sun instanceof DirectionalLight) faces.set(face.clock, new Daylight(sun))
      }
      return face
    }

    // Only the walkable Base fills this state. Consume the link each pose
    // so the same hero on the ramparts never uses the courtyard walls.
    const walks = new WeakMap<object, { walker: BaseWalker; ready: boolean }>()
    const fill = BaseWalker.prototype.locomotion
    const record = BaseWalker.prototype.locomotion = function (this: BaseWalker, out) {
      fill.call(this, out)
      if (!live) return
      const link = walks.get(out)
      if (link?.walker === this) link.ready = true
      else walks.set(out, { walker: this, ready: true })
    }
    const step = FaceClock.prototype.step
    const pose = FaceClock.prototype.step = function (this: FaceClock, dt, state, cue) {
      const w = step.call(this, dt, state, cue)
      if (!live || !(dt > 0)) return w
      const light = faces.get(this)
      if (!light) return w
      const link = walks.get(state)
      const walking = link?.ready
      if (link) link.ready = false
      if (!enabled || !walking || this.mood !== 'calm') {
        light.amount = 0
        return w
      }
      const target = light.glare(link.walker, dt)
      const tau = target > light.amount ? 0.09 : 0.24
      light.amount += (target - light.amount) * (1 - Math.exp(-dt / tau))
      const k = light.amount
      if (k < 0.001) return w
      // Lift the lower lids and draw the brow together. Only narrow the
      // remaining aperture so even a single closed blink frame stays shut.
      w.lid += (1 - w.lid) * 0.18 * k
      w.lower *= 1 - 0.18 * k
      w.lower += (1 - w.lid - w.lower) * 0.63 * k
      w.knit += (0.38 - w.knit) * k
      return w
    }
    return () => {
      live = false
      off()
      if (FaceClock.prototype.step === pose) FaceClock.prototype.step = step
      if (BaseWalker.prototype.locomotion === record) BaseWalker.prototype.locomotion = fill
      if (HeroFace.find === fit) HeroFace.find = find
    }
  },
}

export default plugin
