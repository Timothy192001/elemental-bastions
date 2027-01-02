import { Vector3, type Bone, type SkinnedMesh } from 'three'
import type { CaptainState } from '../../game/captain.ts'
import { ramp } from '../../game/motion-math.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { WeatherFX } from '../../game/weather-fx.ts'
import { gustAt, STORM, WIND } from '../../game/wind.ts'
import { swap } from '../arena-combat-balance/listen.ts'
import { HeroFace } from '../hero-facial-expressions/hero-face.ts'
import { FaceClock } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

type Exposure = { head: Bone; axis: Vector3; amount: number }
const direction = new Vector3()

function exposure(face: Exposure, time: number): number {
  // The head turns independently of the legs. Refresh just its ancestor
  // chain before reading the position and the animated forward axis.
  const head = face.head
  head.getWorldPosition(direction)
  const gust = gustAt(direction.x, direction.z, time) * (1 + STORM.value * 0.8)
  direction.copy(face.axis).transformDirection(head.matrixWorld)
  // Project the incoming streaks from WeatherFX onto the face. Looking
  // down shelters the eyes, looking up exposes them even in a lull.
  const slant = 0.16 + gust * 0.3
  const downwind = direction.x * WIND.dirX + direction.z * WIND.dirZ
  return ramp(direction.y - slant * downwind, 0, 0.7)
}

const plugin: FeaturePlugin = {
  id: 'rain-squint',
  label: 'Shield the eyes from driving rain',
  mount(ctx) {
    let live = true, quiet = getSettings().reduceMotion
    const off = onSettingsChange(s => { quiet = s.reduceMotion })
    const faces = new WeakMap<FaceClock, Exposure>()
    // The rain shader caps elapsed time on slow frames. Follow its
    // uniform directly so a gust still reaches the face with the drops.
    let rain: { readonly value: number } | undefined
    const weather = swap(WeatherFX.prototype, 'setWeather', own => function (this: WeatherFX, w) {
      own.call(this, w)
      if (live) rain = w === 'rain' ? this['time'] : undefined
    })
    const find = swap(HeroFace, 'find', own => (root, seed) => {
      const face = own(root, seed)
      if (!live || !face) return face
      const head = root.getObjectByName('Head') as Bone | undefined
      if (!head?.isBone) return face
      // A fighter can already be looking sideways when first drawn.
      // Recover straight ahead from the rig's rest pose.
      root.traverse(node => {
        const skin = (node as SkinnedMesh).skeleton
        if (!skin || faces.has(face.clock)) return
        const i = skin.bones.indexOf(head)
        if (i < 0) return
        const axis = new Vector3(0, 0, 1).transformDirection(skin.boneInverses[i])
        faces.set(face.clock, { head, axis, amount: 0 })
      })
      return face
    })
    const step = swap(FaceClock.prototype, 'step', own => function (this: FaceClock, dt, state, cue) {
      const w = own.call(this, dt, state, cue)
      if (!live || !(dt > 0)) return w
      const face = faces.get(this)
      if (!face || (!rain && !face.amount)) return w
      const s = state as CaptainState
      if (quiet || ctx.phase !== 'play' || s.calm || !s.alive || !s.grounded || s.dodging
        || (this.mood !== 'calm' && this.mood !== 'focus')) {
        face.amount = 0
        return w
      }

      const target = rain ? exposure(face, rain.value) : 0
      const tau = target > face.amount ? 0.075 : 0.19
      face.amount += (target - face.amount) * (1 - Math.exp(-dt / tau))
      if (!target && face.amount < 0.001) face.amount = 0
      const k = face.amount
      if (!k) return w

      // Compress the remaining aperture so a full blink stays sealed.
      w.lid += (1 - w.lid) * 0.22 * k
      w.lower *= 1 - 0.22 * k
      w.lower += (1 - w.lid - w.lower) * 0.65 * k
      w.knit += Math.max(0, 0.68 - w.knit) * k
      return w
    })
    return () => {
      live = false
      rain = undefined
      step()
      find()
      weather()
      off()
    }
  },
}

export default plugin
