import type { CaptainState } from '../../game/captain.ts'
import { DRIVE } from '../../game/motion-drive.ts'
import { ramp } from '../../game/motion-math.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { TECH, quakeClear } from '../../game/techniques.ts'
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
type Watch = { root: HeroFace['root']; wearer?: Fighter; brace: number }

function incoming(runner: TechniqueRunner, me: Fighter, s: CaptainState): number {
  if (me.mv.y > quakeClear()) return 0
  const yaw = me.drawYaw + me.hipYaw + s.twist + s.lookYaw * (1 - ramp(Math.abs(s.lookYaw), DRIVE.behind[0], DRIVE.behind[1]))
  const fx = Math.sin(yaw), fz = Math.cos(yaw)
  const waves = runner['quakes'], host = runner['host'], Q = TECH.quake
  let strongest = 0
  for (let i = 0; i < waves.length; i++) {
    const q = waves[i]
    if (q.hit.has(me.id) || !host.foe(me.faction, q.c.faction)) continue
    const seen = ramp(-q.dx * fx - q.dz * fz, 0.1, 0.65)
    if (!seen) continue

    // Project into the same strip as stepQuakes. Both its leading edge
    // and a sidestep into the strip can determine first contact.
    const x = me.x - q.x, z = me.z - q.z
    const gap = x * q.dx + z * q.dz - q.went - me.radius
    const closing = Q.speed - me.mv.vx * q.dx - me.mv.vz * q.dz
    if (gap < 0 || closing <= 0) continue
    let time = gap / closing
    const side = x * q.dz - z * q.dx, drift = me.mv.vx * q.dz - me.mv.vz * q.dx
    const reach = Q.width + me.radius
    const lateral = side + time * drift
    if (Math.abs(lateral) > reach) {
      if (lateral * drift >= 0) continue
      const delay = (Math.abs(lateral) - reach) / Math.abs(drift)
      if (delay * closing > 2 * me.radius) continue
      time += delay
    }
    if (q.went + time * Q.speed > Q.range) continue
    strongest = Math.max(strongest, seen * (1 - ramp(time, 0.065, 0.26)))
  }
  return strongest
}

const plugin: FeaturePlugin = {
  id: 'stone-wave-brace',
  label: 'Brace for an approaching Earth Wave',
  mount(ctx) {
    let live = true, quiet = getSettings().reduceMotion
    let runner: TechniqueRunner | undefined
    const watches = new WeakMap<FaceClock, Watch>()
    const off = onSettingsChange(s => { quiet = s.reduceMotion })
    const clear = swap(TechniqueRunner.prototype, 'clear', own => function (this: TechniqueRunner) {
      own.call(this)
      if (live) runner = this
    })
    const find = swap(HeroFace, 'find', own => (root, seed) => {
      const face = own(root, seed)
      if (live && face) watches.set(face.clock, { root, brace: 0 })
      return face
    })
    const step = swap(FaceClock.prototype, 'step', own => function (this: FaceClock, dt, state, cue) {
      const watch = live && dt > 0 && runner ? watches.get(this) : undefined
      if (!watch || !runner || (!runner['quakes'].length && !watch.brace)) return own.call(this, dt, state, cue)
      const s = state as CaptainState
      if (quiet || ctx.paused || ctx.phase !== 'play' || (ctx.mode !== 'duel' && ctx.mode !== 'trial')
        || !s.alive || !s.grounded || s.calm || s.stunned || s.staggered || s.downT >= 0 || s.flying
        || s.dodging || s.blocking || s.comboStep >= 0 || s.charging || s.cast || cue?.won) {
        watch.brace = 0
        return own.call(this, dt, state, cue)
      }

      const roster = runner['host'].units() as readonly Fighter[]
      let me: Fighter | undefined
      for (let i = 0; i < roster.length; i++) {
        const f = roster[i]
        if (f.alive && f.figure?.anim?.root === watch.root) {
          me = f
          break
        }
      }
      if (me !== watch.wearer) {
        watch.wearer = me
        watch.brace = 0
      }
      const target = me ? incoming(runner, me, s) : 0
      // Postpone only a due natural blink. A fresh hit still owns the flinch.
      if (target && this['blinkT'] < 0 && this['nextBlink'] <= dt) this['nextBlink'] = dt + Number.EPSILON
      const w = own.call(this, dt, state, cue)
      if (this.mood !== 'focus' && this.mood !== 'calm') {
        watch.brace = 0
        return w
      }

      const tau = target > watch.brace ? 0.026 : 0.065
      watch.brace += (target - watch.brace) * (1 - Math.exp(-dt / tau))
      if (watch.brace < 0.001) watch.brace = 0
      const down = Math.max(0, w.pitch + 0.12) * watch.brace
      const close = 1.5 * down + 0.1 * watch.brace
      w.pitch -= down
      w.lid += (1 - w.lid) * close
      w.lower *= 1 - close
      w.inner -= 0.2 * watch.brace
      w.press += (1 - w.press) * 0.75 * watch.brace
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
