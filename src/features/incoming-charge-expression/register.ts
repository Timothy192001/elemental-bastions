import type { CaptainState } from '../../game/captain.ts'
import { CHARGE } from '../../game/element-charge.ts'
import { ChargeRunner } from '../../game/element-charge-run.ts'
import type { KitUnit } from '../../game/kit-run.ts'
import { ramp } from '../../game/motion-math.ts'
import { isCharging, isInvulnerable, MOVE, type MoveState } from '../../game/move.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { listen } from '../duel-footwork-camera/fight.ts'
import { HeroFace } from '../hero-facial-expressions/hero-face.ts'
import { FaceClock } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

type Fighter = KitUnit & {
  mv: MoveState
  guard: number
  drawYaw?: number
  figure?: { anim?: { root: HeroFace['root'] } }
}
type Brace = { root: HeroFace['root']; weight: number; round: number }

const horizon = 0.16

function approach(runner: ChargeRunner, root: Brace['root']): number {
  const host = runner['host']
  const pair = host.units() as readonly Fighter[]
  if (pair.length !== 2) return 0
  const me = pair[0].figure?.anim?.root === root ? pair[0] : pair[1].figure?.anim?.root === root ? pair[1] : null
  if (!me || !me.alive || me.mv.y > 2.2 || me.guard > 0 || isInvulnerable(me.mv) || isCharging(me.mv)) return 0
  const foe = me === pair[0] ? pair[1] : pair[0]
  if (!foe.alive || !isCharging(foe.mv) || !host.foe(me.faction, foe.faction)) return 0

  const x = foe.x - me.x, z = foe.z - me.z
  const yaw = me.drawYaw ?? me.yaw
  const ahead = x * Math.sin(yaw) + z * Math.cos(yaw)
  if (ahead <= 0) return 0

  // Sweep in the receiver's frame, using average speed over the short
  // remaining window. A sidestep can clear the path before contact.
  const runs = runner['runs']
  for (let i = 0; i < runs.length; i++) {
    const run = runs[i]
    if (run.c !== foe || run.hit.has(me.id)) continue
    const span = Math.min(horizon, MOVE.chargeTime - foe.mv.slideT)
    const speed = foe.mv.slideV - MOVE.chargeDecel * span * 0.5
    const vx = run.ux * speed - me.mv.vx, vz = run.uz * speed - me.mv.vz
    const closing = -(x * vx + z * vz)
    if (closing <= 0) return 0
    const d2 = x * x + z * z, v2 = vx * vx + vz * vz
    const radius = CHARGE.r + me.radius
    const disc = closing * closing - v2 * (d2 - radius * radius)
    if (disc < 0) return 0
    const time = Math.max(0, (closing - Math.sqrt(disc)) / v2)
    if (time >= span) return 0
    return ramp(ahead / Math.sqrt(d2), 0.1, 0.65) * (1 - ramp(time, 0.04, horizon))
  }
  return 0
}

const plugin: FeaturePlugin = {
  id: 'incoming-charge-expression',
  label: 'Brace for an oncoming Element Charge',
  mount(ctx) {
    let live = true, quiet = getSettings().reduceMotion, round = 0
    let runner: ChargeRunner | undefined
    const faces = new WeakMap<FaceClock, Brace>()
    const off = onSettingsChange(s => { quiet = s.reduceMotion })
    const bind = listen(HeroFace, 'find', (_, _args, face) => {
      if (live && face) faces.set(face.clock, { root: face.root, weight: 0, round })
    })
    const start = listen(ChargeRunner.prototype, 'start', self => { if (live) runner = self })
    const clear = listen(ChargeRunner.prototype, 'clear', () => {
      runner = undefined
      round++
    })

    const step = FaceClock.prototype.step
    const react = FaceClock.prototype.step = function (this: FaceClock, dt, state, cue) {
      const face = live && runner && dt > 0 ? faces.get(this) : undefined
      if (!face || !runner) return step.call(this, dt, state, cue)
      if (face.round !== round) {
        face.weight = 0
        face.round = round
      }
      if (!runner.charging() && !face.weight) return step.call(this, dt, state, cue)
      const s = state as CaptainState
      if (quiet || ctx.paused || ctx.phase !== 'play' || (ctx.mode !== 'duel' && ctx.mode !== 'trial' && ctx.mode !== 'trial2')
        || !s.alive || !s.grounded || s.calm || s.stunned || s.staggered || s.downT >= 0 || cue?.won
        || s.blocking || s.dodging || s.flying || s.cast || s.charging || s.comboStep >= 0) {
        face.weight = 0
        return step.call(this, dt, state, cue)
      }

      const target = runner.charging() ? approach(runner, face.root) : 0
      // Hold a due blink for one step. A fresh hit can still startle
      // immediately, and a miss releases the blink on the first clear frame.
      if (target > 0 && this['blinkT'] < 0 && this['nextBlink'] <= dt) this['nextBlink'] = dt + Number.EPSILON
      const w = step.call(this, dt, state, cue)
      if (this.mood !== 'focus') {
        face.weight = 0
        return w
      }
      const tau = target > face.weight ? 0.025 : 0.075
      face.weight += (target - face.weight) * (1 - Math.exp(-dt / tau))
      const k = face.weight
      if (k < 0.001) {
        face.weight = 0
        return w
      }
      const close = 0.26 * k
      w.lid += (1 - w.lid) * close
      w.lower *= 1 - close
      w.inner -= 0.24 * k
      w.press += (1 - w.press) * 0.8 * k
      return w
    }
    return () => {
      live = false
      runner = undefined
      off()
      clear()
      start()
      bind()
      if (FaceClock.prototype.step === react) FaceClock.prototype.step = step
    }
  },
}

export default plugin
