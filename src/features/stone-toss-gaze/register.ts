import type { CaptainState } from '../../game/captain.ts'
import { DRIVE } from '../../game/motion-drive.ts'
import { clamp, mix, ramp } from '../../game/motion-math.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { TECH } from '../../game/techniques.ts'
import { TechniqueRunner, type TechUnit } from '../../game/techniques-run.ts'
import { swap } from '../arena-combat-balance/listen.ts'
import { HeroFace } from '../hero-facial-expressions/hero-face.ts'
import { FaceClock } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

type Fighter = TechUnit & {
  drawYaw: number
  hipYaw: number
  mv: { vx: number; vz: number }
  figure?: { anim?: { root: HeroFace['root'] } }
}
type Gaze = { root: HeroFace['root']; wearer?: Fighter; weight: number; pitch: number; yaw: number }

function reset(g: Gaze) {
  g.weight = g.pitch = g.yaw = 0
}

// Predict the closest pass relative to the moving fighter, but aim at
// the visible rock. Its original landing mark can be well behind us.
function follow(runner: TechniqueRunner, g: Gaze, s: CaptainState, dt: number): boolean {
  const host = runner['host'], units = host.units() as readonly Fighter[]
  let me: Fighter | undefined
  for (let i = 0; i < units.length; i++) {
    const f = units[i]
    if (f.alive && f.figure?.anim?.root === g.root) {
      me = f
      break
    }
  }
  if (g.wearer !== me) {
    g.wearer = me
    reset(g)
  }
  if (!me) return false

  const turn = 1 - ramp(Math.abs(s.lookYaw), DRIVE.behind[0], DRIVE.behind[1])
  const facing = me.drawYaw + me.hipYaw + s.twist + s.lookYaw * turn
  const fx = Math.sin(facing), fz = Math.cos(facing)
  const rocks = runner['boulders'], feet = s.baseY + s.height
  const reach = TECH.boulder.blast + me.radius
  let weight = 0, pitch = 0, yaw = 0, urgent = false
  for (let i = 0; i < rocks.length; i++) {
    const b = rocks[i]
    if (!b.flying || !host.foe(me.faction, b.c.faction) || (!b.vx && !b.vz)) continue
    const x = b.x - me.x, z = b.z - me.z
    const ahead = x * fx + z * fz
    if (ahead <= 0) continue
    const vx = b.vx - me.mv.vx, vz = b.vz - me.mv.vz
    const closing = -(x * vx + z * vz)
    if (closing <= 0) continue
    const t = closing / (vx * vx + vz * vz)
    if (t >= 0.65) continue
    const dx = x + vx * t, dz = z + vz * t
    const miss = Math.sqrt(dx * dx + dz * dz)
    if (miss >= reach) continue
    const y = b.y - feet
    const pass = y + (b.vy - 0.5 * TECH.boulder.gravity * t) * t
    if (pass > 2.1 + TECH.boulder.size || pass < -TECH.boulder.size) continue

    const range = Math.sqrt(x * x + z * z)
    const seen = ramp(ahead / range, 0.2, 0.75)
    const strength = seen * (1 - ramp(t, 0.38, 0.65)) * (1 - ramp(miss, me.radius + TECH.boulder.size, reach))
    if (t < 0.24 && strength > 0.5) urgent = true
    if (strength <= weight) continue
    weight = strength
    pitch = clamp(Math.atan2(y - 1.65, range), -0.12, 0.10)
    yaw = clamp(Math.atan2(x * fz - z * fx, ahead), -0.16, 0.16)
  }

  // Filter the weighted angles too, so a second rock cannot snap the eyes across.
  const k = 1 - Math.exp(-dt / (weight < g.weight ? 0.065 : 0.032))
  g.weight = mix(g.weight, weight, k)
  g.pitch = mix(g.pitch, pitch * weight, k)
  g.yaw = mix(g.yaw, yaw * weight, k)
  if (g.weight < 0.001) reset(g)
  return urgent
}

const plugin: FeaturePlugin = {
  id: 'stone-toss-gaze',
  label: 'Follow an incoming Boulder Toss',
  mount(ctx) {
    let live = true, quiet = getSettings().reduceMotion
    let runner: TechniqueRunner | undefined
    const eyes = new WeakMap<FaceClock, Gaze>()
    const off = onSettingsChange(s => { quiet = s.reduceMotion })
    const clear = swap(TechniqueRunner.prototype, 'clear', own => function (this: TechniqueRunner) {
      own.call(this)
      if (live) runner = this
    })
    const find = swap(HeroFace, 'find', own => (root, seed) => {
      const face = own(root, seed)
      if (live && face) eyes.set(face.clock, { root, weight: 0, pitch: 0, yaw: 0 })
      return face
    })
    const step = swap(FaceClock.prototype, 'step', own => function (this: FaceClock, dt, state, cue) {
      const g = live && dt > 0 && runner ? eyes.get(this) : undefined
      if (!g || !runner || (!runner['boulders']?.length && !g.weight)) return own.call(this, dt, state, cue)
      const s = state as CaptainState
      if (quiet || ctx.paused || ctx.phase !== 'play' || (ctx.mode !== 'duel' && ctx.mode !== 'trial')
        || !s.alive || !s.grounded || s.calm || s.dodging || s.flying || s.stunned || s.staggered
        || s.downT >= 0 || s.blocking || s.comboStep >= 0 || s.charging || s.cast || cue?.won) {
        reset(g)
        return own.call(this, dt, state, cue)
      }
      if (follow(runner, g, s, dt) && this['blinkT'] < 0 && this['nextBlink'] <= dt) this['nextBlink'] = dt + Number.EPSILON
      const w = own.call(this, dt, state, cue)
      if (this.mood !== 'focus' && this.mood !== 'calm') reset(g)
      if (!g.weight) return w
      const pitch = w.pitch * (1 - g.weight) + g.pitch
      // Let the upper lid follow the iris without reopening a blink.
      const open = 1 - w.lid
      if (open > 0) {
        const next = Math.min(1, open * (1 + 1.5 * (pitch - w.pitch)))
        w.lid = 1 - next
        w.lower *= next / open
      }
      w.pitch = pitch
      w.yaw = w.yaw * (1 - g.weight) + g.yaw
      return w
    })
    return () => {
      live = false
      runner = undefined
      step()
      find()
      clear()
      off()
    }
  },
}

export default plugin
