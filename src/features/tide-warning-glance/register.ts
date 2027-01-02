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

type Fighter = TechUnit & { drawYaw: number; hipYaw: number; figure?: { anim?: { root: HeroFace['root'] } } }
type Look = { root: HeroFace['root']; wearer?: Fighter; amount: number; turn: number }

// Geyser marks a fixed patch of ground. The intended target can leave it
// and a different fighter can step in before the water rises.
function watch(runner: TechniqueRunner, look: Look, s: CaptainState, dt: number): boolean {
  const host = runner['host'], units = host.units() as readonly Fighter[]
  let me: Fighter | undefined
  for (let i = 0; i < units.length; i++) {
    const f = units[i]
    if (f.alive && f.figure?.anim?.root === look.root) {
      me = f
      break
    }
  }
  if (me !== look.wearer) {
    look.wearer = me
    look.amount = look.turn = 0
  }
  if (!me) return false

  const yaw = me.drawYaw + me.hipYaw + s.twist + s.lookYaw * (1 - ramp(Math.abs(s.lookYaw), DRIVE.behind[0], DRIVE.behind[1]))
  const fx = Math.sin(yaw), fz = Math.cos(yaw)
  const pools = runner['geysers'], reach = TECH.geyser.radius + me.radius
  let strength = 0, turn = 0
  for (let i = 0; i < pools.length; i++) {
    const g = pools[i]
    if (g.burst || g.t >= TECH.geyser.warn || !host.foe(g.c.faction, me.faction)) continue
    const x = g.x - me.x, z = g.z - me.z
    const d2 = x * x + z * z
    if (d2 > reach * reach) continue
    // Water directly underfoot is visible on both sides. Fade out a
    // warning left behind, and look back up ahead of the burst.
    const seen = ramp(x * fx + z * fz, -TECH.geyser.radius, -0.35)
    const weight = seen * ramp(g.t, 0.07, 0.15) * (1 - ramp(g.t, TECH.geyser.warn - 0.18, TECH.geyser.warn))
    if (weight <= strength) continue
    strength = weight
    turn = clamp((x * fz - z * fx) * 0.12, -0.12, 0.12)
  }
  // Smooth the weighted turn so crossing the centre or switching between
  // two warnings cannot snap the eyes from one side to the other.
  const k = 1 - Math.exp(-dt / (strength > look.amount ? 0.028 : 0.05))
  look.amount = mix(look.amount, strength, k)
  look.turn = mix(look.turn, turn * strength, k)
  if (look.amount < 0.001) look.amount = look.turn = 0
  return strength > 0
}

const plugin: FeaturePlugin = {
  id: 'tide-warning-glance',
  label: 'Notice a Geyser rising underfoot',
  mount(ctx) {
    let live = true, quiet = getSettings().reduceMotion
    let runner: TechniqueRunner | undefined
    const looks = new WeakMap<FaceClock, Look>()
    const off = onSettingsChange(s => { quiet = s.reduceMotion })
    const clear = swap(TechniqueRunner.prototype, 'clear', own => function (this: TechniqueRunner) {
      own.call(this)
      if (live) runner = this
    })
    const find = swap(HeroFace, 'find', own => (root, seed) => {
      const face = own(root, seed)
      if (live && face) looks.set(face.clock, { root, amount: 0, turn: 0 })
      return face
    })
    const step = swap(FaceClock.prototype, 'step', own => function (this: FaceClock, dt, state, cue) {
      const look = live && dt > 0 && runner ? looks.get(this) : undefined
      if (!look || !runner || (!runner['geysers'].length && !look.amount)) return own.call(this, dt, state, cue)
      const s = state as CaptainState
      if (quiet || ctx.paused || ctx.phase !== 'play' || (ctx.mode !== 'duel' && ctx.mode !== 'trial')
        || !s.alive || !s.grounded || s.calm || s.stunned || s.staggered || s.downT >= 0 || s.flying
        || s.dodging || s.blocking || s.comboStep >= 0 || s.charging || s.cast || cue?.won) {
        look.amount = look.turn = 0
        return own.call(this, dt, state, cue)
      }
      // A natural blink can wait. A fresh hit still starts a flinch.
      if (watch(runner, look, s, dt) && this['blinkT'] < 0 && this['nextBlink'] <= dt) this['nextBlink'] = dt + Number.EPSILON
      const w = own.call(this, dt, state, cue)
      if (this.mood !== 'focus' && this.mood !== 'calm') {
        look.amount = look.turn = 0
        return w
      }
      const down = Math.max(0, w.pitch + 0.12) * look.amount
      w.pitch -= down
      w.yaw = w.yaw * (1 - look.amount) + look.turn
      w.lid += (1 - w.lid) * 1.5 * down
      w.lower *= 1 - 1.5 * down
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
