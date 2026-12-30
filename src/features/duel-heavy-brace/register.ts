import type { Captain, CaptainState } from '../../game/captain.ts'
import { ORDER } from '../../game/elements.ts'
import { heavyMove } from '../../game/heavy.ts'
import { KitRunner, type KitHost, type KitUnit } from '../../game/kit-run.ts'
import { mix, ramp } from '../../game/motion-math.ts'
import { heightAt } from '../../game/terrain.ts'
import { Performance } from '../astra-dynamic-facial-expressions/performance.ts'
import type { FeaturePlugin } from '../types.ts'

type Duelist = KitUnit & { reach: number; stunT: number; figure?: { anim?: Captain | null } }
const kinds = ['neutral', 'rising', 'breaker', 'ender', 'surge'] as const
const blows = ORDER.flatMap(el => kinds.map(kind => heavyMove(el, kind)))

// Heavy attacks run on the attacker's clip clock, outside the light chain.
// Match the current wearer by graph since both faces share a pose input.
function incoming(host: KitHost, graph: object, s: CaptainState): number {
  const pair = host.units() as readonly Duelist[]
  if (pair.length !== 2) return 0
  const a = pair[0], b = pair[1]
  const me = a.figure?.anim?.animator?.motion?.body.graph === graph ? a
    : b.figure?.anim?.animator?.motion?.body.graph === graph ? b : null
  // Heavy exhale suppresses generic cast effort in the face layer. Check
  // the actual drive too so two simultaneous attacks keep their own poses.
  if (!me || me.figure?.anim?.animator?.motion?.casting) return 0
  const foe = me === a ? b : a
  const drive = foe.figure?.anim?.animator?.motion
  const move = drive?.['own']
  if (!foe.alive || foe.stunT > 0 || !drive?.casting || move?.kind !== 'cast' || !move.plan) return 0
  const left = move.plan.lead - move.t
  if (left < 0 || left >= 0.2) return 0

  // A shared clip alone does not identify a heavy. Use its startup and
  // reach from the same move table as the hit, including the extra 30 cm.
  for (let i = 0; i < blows.length; i++) {
    const blow = blows[i]
    if (blow.clip !== move.key || blow.startup !== move.plan.lead) continue
    const reach = foe.reach * blow.reach + 0.3 + me.radius
    const dx = me.x - foe.x, dz = me.z - foe.z
    const distance = Math.sqrt(dx * dx + dz * dz)
    if (distance > reach || distance < 0.001) return 0
    const aim = (dx * Math.sin(foe.yaw) + dz * Math.cos(foe.yaw)) / distance
    if (aim <= 0.2 || Math.abs(heightAt(foe.x, foe.z) + foe.mv.y - s.baseY - s.height) > 1.1) return 0
    const seen = 1 - ramp(Math.abs(s.lookYaw), 0.8, 1.5)
    return seen * ramp(aim, 0.2, 0.8) * (1 - ramp(left, 0.05, 0.2))
  }
  return 0
}

const plugin: FeaturePlugin = {
  id: 'duel-heavy-brace',
  label: 'Brace for an incoming heavy strike',
  mount(ctx) {
    let live = true
    let host: KitHost | undefined
    const clear = KitRunner.prototype.clear
    const capture = KitRunner.prototype.clear = function (this: KitRunner) {
      clear.call(this)
      if (live) host = this['host']
    }

    const faces = new WeakMap<Performance, { tension: number }>()
    const step = Performance.prototype.step
    const brace = Performance.prototype.step = function (this: Performance, dt, state, mood, w, casting, graph, quiet, fine) {
      step.call(this, dt, state, mood, w, casting, graph, quiet, fine)
      if (!host || !(dt > 0)) return
      let face = faces.get(this)
      const s = state as CaptainState
      if (quiet || !graph || mood !== 'focus' || !s.alive || s.stunned || s.staggered || s.downT >= 0
        || casting || s.cast || s.charging || s.blocking || s.comboStep >= 0
        || !s.grounded || s.dodging || s.flying || s.calm || ctx.phase !== 'play' || ctx.paused
        || (ctx.mode !== 'duel' && ctx.mode !== 'trial')) {
        if (face) face.tension = 0
        return
      }

      const target = incoming(host, graph, s)
      if (!target && !face?.tension) return
      if (!face) {
        faces.set(this, face = { tension: 0 })
      }
      // Ease off a miss. A real hit takes over immediately via the mood.
      const tau = target > face.tension ? 0.028 : 0.065
      const k = face.tension = mix(face.tension, target, 1 - Math.exp(-dt / tau))
      if (k < 0.001) {
        face.tension = 0
        return
      }
      const out = this.weights
      const close = 0.31 * k
      out.lid += (1 - out.lid) * close
      out.lower *= 1 - close
      out.inner -= 0.28 * k
      out.press = mix(out.press, 1, k)
    }
    return () => {
      live = false
      host = undefined
      if (Performance.prototype.step === brace) Performance.prototype.step = step
      if (KitRunner.prototype.clear === capture) KitRunner.prototype.clear = clear
    }
  },
}

export default plugin
