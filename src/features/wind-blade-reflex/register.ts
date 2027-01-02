import type { CaptainState } from '../../game/captain.ts'
import { DRIVE } from '../../game/motion-drive.ts'
import { ramp } from '../../game/motion-math.ts'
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
type Watch = { root: HeroFace['root']; wearer?: Fighter; squeeze: number }
const LEAD = 0.16

function incoming(runner: TechniqueRunner, me: Fighter, s: CaptainState): number {
  const blades = runner['blades'], host = runner['host'], tune = TECH.blade
  const feet = s.baseY + me.mv.y
  const yaw = me.drawYaw + me.hipYaw + s.twist + s.lookYaw * (1 - ramp(Math.abs(s.lookYaw), DRIVE.behind[0], DRIVE.behind[1]))
  const fx = Math.sin(yaw), fz = Math.cos(yaw)
  let strongest = 0
  for (let i = 0; i < blades.length; i++) {
    const b = blades[i]
    // The crescent can cut several fighters, but each only once.
    if (b.hit.has(me.id) || !host.foe(me.faction, b.c.faction) || b.y < feet - 0.5 || b.y > feet + 2.4) continue
    const x = me.x - b.x, z = me.z - b.z
    const along = x * b.dx + z * b.dz
    const closing = tune.speed - me.mv.vx * b.dx - me.mv.vz * b.dz
    if (along <= 0 || closing <= 0) continue

    // Intersect the moving fighter with the same strip as stepBlades.
    // A sidestep can enter the tip after the front reaches the fighter.
    let time = Math.max(0, (along - me.radius) / closing)
    const side = x * b.dz - z * b.dx
    const drift = me.mv.vx * b.dz - me.mv.vz * b.dx
    const at = side + drift * time
    const excess = Math.abs(at) - (tune.width + me.radius)
    if (excess > 0) {
      if (at * drift >= 0) continue
      time += excess / Math.abs(drift)
      if (time * closing > along + me.radius) continue
    }
    if (time >= LEAD || b.went + time * tune.speed > tune.range) continue

    // Judge visibility at the closest point of the wide edge. Its centre
    // may already be out of sight as the tip sweeps across the face.
    const tip = Math.max(-tune.width, Math.min(tune.width, side))
    const dx = b.dz * tip - x, dz = -b.dx * tip - z
    const seen = ramp((fx * dx + fz * dz) / Math.sqrt(dx * dx + dz * dz), 0.12, 0.7)
    strongest = Math.max(strongest, seen * (1 - ramp(time, 0.045, LEAD)))
  }
  return strongest
}

const plugin: FeaturePlugin = {
  id: 'wind-blade-reflex',
  label: 'Narrow the eyes before a Wind Blade reaches the face',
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
      if (live && face) watches.set(face.clock, { root, squeeze: 0 })
      return face
    })
    const step = swap(FaceClock.prototype, 'step', own => function (this: FaceClock, dt, state, cue) {
      const watch = live && dt > 0 && runner ? watches.get(this) : undefined
      if (!watch || !runner || (!runner['blades']?.length && !watch.squeeze)) return own.call(this, dt, state, cue)
      const s = state as CaptainState
      if (quiet || ctx.paused || ctx.phase !== 'play' || !s.alive || !s.grounded || s.calm || s.stunned
        || s.staggered || s.downT >= 0 || s.flying || s.dodging || s.blocking || s.comboStep >= 0
        || s.charging || s.cast || cue?.won) {
        watch.squeeze = 0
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
        watch.squeeze = 0
      }
      const target = me && runner['blades']?.length ? incoming(runner, me, s) : 0
      // Only defer a due blink. An active blink or a new hit still wins.
      if (target && this['blinkT'] < 0 && this['nextBlink'] <= dt) this['nextBlink'] = dt + Number.EPSILON
      const w = own.call(this, dt, state, cue)
      if (this.mood !== 'focus' && this.mood !== 'calm') {
        watch.squeeze = 0
        return w
      }

      const tau = target > watch.squeeze ? 0.023 : 0.07
      watch.squeeze += (target - watch.squeeze) * (1 - Math.exp(-dt / tau))
      if (watch.squeeze < 0.001) watch.squeeze = 0
      const k = watch.squeeze
      // Lift the lower lid into the remaining opening, leaving the iris visible.
      w.lid += (1 - w.lid) * 0.31 * k
      w.lower *= 1 - 0.31 * k
      w.lower += (1 - w.lid - w.lower) * 0.65 * k
      w.knit += (1 - w.knit) * 0.7 * k
      w.press += (1 - w.press) * 0.65 * k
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
