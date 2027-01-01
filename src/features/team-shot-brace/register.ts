import type { CaptainState } from '../../game/captain.ts'
import { KIT, jabRadius } from '../../game/kit.ts'
import { KitRunner, type KitUnit } from '../../game/kit-run.ts'
import { DRIVE } from '../../game/motion-drive.ts'
import { ramp } from '../../game/motion-math.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { swap } from '../arena-combat-balance/listen.ts'
import arena from '../arena-team-modes/register.ts'
import { HeroFace } from '../hero-facial-expressions/hero-face.ts'
import { FaceClock } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

type Shot = KitRunner['jabs'][number]
type Fighter = KitUnit & {
  drawYaw: number
  hipYaw: number
  mv: { vx: number; vz: number }
  figure?: { anim?: { root: HeroFace['root'] } }
}
type Watch = { root: HeroFace['root']; wearer?: Fighter; brace: number }

// First contact in the moving fighter's frame. As in stepJabs, the shot
// follows the ground and its lift is measured from the local surface.
function contact(j: Shot, f: Fighter, speed: number, r: number): number {
  if (j.lift < f.mv.y - r - 0.2 || j.lift > f.mv.y + 2.1 + r) return Infinity
  const x = j.x - f.x, z = j.z - f.z
  const vx = j.dx * speed - f.mv.vx, vz = j.dz * speed - f.mv.vz
  const radius = r + f.radius
  const gap = x * x + z * z - radius * radius
  if (gap <= 0) return 0
  const closing = -(x * vx + z * vz)
  if (closing <= 0) return Infinity
  const disc = closing * closing - (vx * vx + vz * vz) * gap
  return disc < 0 ? Infinity : gap / (closing + Math.sqrt(disc))
}

function danger(kit: KitRunner, roster: readonly Fighter[], index: number, s: CaptainState): number {
  const me = roster[index]
  const turn = 1 - ramp(Math.abs(s.lookYaw), DRIVE.behind[0], DRIVE.behind[1])
  const yaw = me.drawYaw + me.hipYaw + s.twist + s.lookYaw * turn
  const fx = Math.sin(yaw), fz = Math.cos(yaw)
  const shots = kit['jabs'], host = kit['host']
  let strongest = 0
  next: for (let i = 0; i < shots.length; i++) {
    const j = shots[i]
    if (!host.foe(me.faction, j.c.faction)) continue
    const x = j.x - me.x, z = j.z - me.z
    const ahead = x * fx + z * fz
    if (ahead <= 0) continue
    const tune = KIT.jab[j.el], speed = tune.speed * (1 - j.power * 0.25)
    const radius = jabRadius(j.el, j.power)
    const time = contact(j, me, speed, radius)
    if (time >= 0.16 || j.went + speed * time > tune.range * (1 + j.power * 0.3)) continue

    // A teammate can cross the shot first, even outside our field of view.
    for (let k = 0; k < roster.length; k++) {
      const other = roster[k]
      if (other === me || !other.alive || !host.foe(other.faction, j.c.faction)) continue
      const first = contact(j, other, speed, radius)
      if (first < time || (first === time && k < index)) continue next
    }
    const seen = ramp(ahead / Math.sqrt(x * x + z * z), 0.1, 0.65)
    strongest = Math.max(strongest, seen * (1 - ramp(time, 0.04, 0.16)))
  }
  return strongest
}

const plugin: FeaturePlugin = {
  id: 'team-shot-brace',
  label: 'Brace for incoming shots in team duels',
  mount(ctx) {
    let live = true, quiet = getSettings().reduceMotion
    const off = onSettingsChange(s => { quiet = s.reduceMotion })
    const faces = new WeakMap<FaceClock, Watch>()
    let kit: KitRunner | undefined
    const clear = swap(KitRunner.prototype, 'clear', own => function (this: KitRunner) {
      own.call(this)
      if (live) kit = this
    })
    const find = swap(HeroFace, 'find', own => (root, seed) => {
      const face = own(root, seed)
      if (live && face) faces.set(face.clock, { root, brace: 0 })
      return face
    })
    const step = swap(FaceClock.prototype, 'step', own => function (this: FaceClock, dt, state, cue) {
      const watch = live && dt > 0 ? faces.get(this) : undefined
      if (!watch || !kit) return own.call(this, dt, state, cue)
      const fight = arena.fight
      const s = state as CaptainState
      if (!fight || fight.result || quiet || ctx.mode !== 'duel' || ctx.phase !== 'play' || ctx.paused
        || !s.alive || !s.grounded || s.calm || s.dodging || s.flying || s.stunned || s.staggered
        || s.downT >= 0 || s.blocking || s.comboStep >= 0 || s.charging || s.cast || cue?.won) {
        watch.brace = 0
        return own.call(this, dt, state, cue)
      }
      if (!kit['jabs'].length && !watch.brace) return own.call(this, dt, state, cue)

      const roster = kit['host'].units() as readonly Fighter[]
      let index = 0
      for (; index < roster.length; index++) {
        const f = roster[index]
        if (f.alive && f.figure?.anim?.root === watch.root) break
      }
      const me = roster[index]
      if (me !== watch.wearer) {
        watch.wearer = me
        watch.brace = 0
      }
      const target = me && kit['jabs'].length ? danger(kit, roster, index, s) : 0
      // Defer only a due natural blink. A hit can still startle immediately.
      if (target && this['blinkT'] < 0 && this['nextBlink'] <= dt) this['nextBlink'] = dt + Number.EPSILON
      const w = own.call(this, dt, state, cue)
      if (this.mood !== 'focus' && this.mood !== 'calm') {
        watch.brace = 0
        return w
      }

      // Match the solo duel's squeeze and slower release after a miss.
      const tau = target > watch.brace ? 0.025 : 0.075
      watch.brace += (target - watch.brace) * (1 - Math.exp(-dt / tau))
      if (watch.brace < 0.001) watch.brace = 0
      const close = 0.23 * watch.brace
      w.lid += (1 - w.lid) * close
      w.lower *= 1 - close
      w.inner -= close
      w.press += (1 - w.press) * 0.8 * watch.brace
      return w
    })
    return () => {
      live = false
      kit = undefined
      step()
      find()
      clear()
      off()
    }
  },
}

export default plugin
