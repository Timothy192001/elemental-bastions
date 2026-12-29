import type { Object3D } from 'three'
import type { CaptainState } from '../../game/captain.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { clamp, wrap } from '../../game/motion-math.ts'
import { getSettings, onSettingsChange, type Settings } from '../../game/settings.ts'
import { lookOf } from '../hero-breathing-micro-motion/lay.ts'
import motion from '../hero-breathing-micro-motion/register.ts'
import { HeroFace } from '../hero-facial-expressions/hero-face.ts'
import { FaceClock } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

// Use the same safe iris travel as combat eye tracking.
const LIMIT = 0.17
const look = { head: 0, chest: 0 }

// Follow the existing glance, including its moving target and rest periods.
// The head takes most of the turn. The eyes cover only the remaining angle.
function residual(drive: MotionDrive, camera: number): number | null {
  const layer = motion.live
  if (!layer || layer.drive !== drive || !layer.gaze.at) return null
  let bearing: number
  if (layer.gaze.at === 'camera') {
    bearing = wrap(camera + Math.PI)
  } else {
    // Gaze keeps the chosen point in world metres. A second nearest-person
    // search could switch to a passer-by while the head stays on the first.
    const point = layer.gaze as unknown as { x: number; z: number }
    const e = drive.body.root.parent?.matrixWorld.elements
    if (!e || !Number.isFinite(point.x) || !Number.isFinite(point.z)) return null
    bearing = Math.atan2(point.x - e[12], point.z - e[14]) - drive.place.yaw
  }
  lookOf(drive.body.graph.pose, drive.body.rest, look)
  return clamp(wrap(bearing - look.head), -LIMIT, LIMIT)
}

const plugin: FeaturePlugin = {
  id: 'town-glances',
  label: 'Follow the Base hero’s glances with the eyes',
  mount(ctx) {
    let live = true, enabled = false
    const settings = (s: Settings) => { enabled = !s.reduceMotion && s.quality !== 'low' }
    settings(getSettings())
    const off = onSettingsChange(settings)
    const eyes = new WeakMap<FaceClock, { root: Object3D; offset: number }>()
    const find = HeroFace.find
    const fit: typeof find = HeroFace.find = (root, seed) => {
      const face = find(root, seed)
      if (live && face && root.parent?.name.startsWith('base-hero-')) eyes.set(face.clock, { root, offset: 0 })
      return face
    }
    const step = FaceClock.prototype.step
    const track = FaceClock.prototype.step = function (this: FaceClock, dt, state, cue) {
      const w = step.call(this, dt, state, cue)
      if (!live || !(dt > 0)) return w
      const eye = eyes.get(this)
      if (!eye) return w
      const drive = motion.live?.drive
      const s = state as CaptainState
      if (!enabled || ctx.mode !== 'city' || !(drive instanceof MotionDrive) || drive.body.root !== eye.root ||
          this.mood !== 'calm' || !s.calm || s.speed || s.foeDist !== Infinity) {
        eye.offset = 0
        return w
      }

      const aim = residual(drive, s.lookYaw)
      // Acquire ahead of the slower neck turn. Keep a little of the seeded
      // eye movement during fixation, then ease back to the full idle gaze.
      const target = aim === null ? 0 : aim - 0.85 * w.yaw
      eye.offset += (target - eye.offset) * (1 - Math.exp(-dt / (aim === null ? 0.095 : 0.04)))
      if (aim === null && Math.abs(eye.offset) < 0.0001) eye.offset = 0
      w.yaw = clamp(w.yaw + eye.offset, -LIMIT, LIMIT)
      return w
    }
    return () => {
      live = false
      off()
      if (HeroFace.find === fit) HeroFace.find = find
      if (FaceClock.prototype.step === track) FaceClock.prototype.step = step
    }
  },
}

export default plugin
