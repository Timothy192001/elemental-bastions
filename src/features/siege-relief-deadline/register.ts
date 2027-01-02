import { INNER, troopsInside, zoneState, type InnerState } from '../../bases/siege/inner/index.ts'
import { STREETS } from '../siege-after-breach/rules.ts'
import { StreetFight } from '../siege-after-breach/siege.ts'
import type { FeaturePlugin } from '../types.ts'

const late = 'Too late to stop their last wave.'

function tooLate(s: InnerState): boolean {
  const ground = zoneState(s, 'barracks')
  // Existing orders handle captures and reserves already on the field.
  if (ground.taken || !s.relief) return false

  // Reinforcements leave before capture on the same tick. Missing the
  // next wave is fine if there is another one still to stop.
  const later = Math.ceil(s.relief / INNER.relief.wave) - 1
  const first = Math.max(1, Math.ceil(s.reliefWait / INNER.tick))
  const ticks = first - 1 + later * Math.ceil(INNER.relief.every / INNER.tick)

  // Give the whole army and hero credit for standing there immediately,
  // unopposed. Count fresh troops from the first tick they could arrive.
  // Only abandon a raid that cannot succeed even under those assumptions.
  const c = INNER.capture
  const crew = Math.min(c.crew, troopsInside(s, 'attacker') + c.hero)
  const before = Math.max(0, Math.ceil(s.reserveWait / INNER.tick) - 1)
  const extra = Math.min(c.crew - crew, s.reserve)
  const effort = ticks * crew + Math.max(0, ticks - before) * extra
  return ground.progress + effort * INNER.tick / (c.crew * c.zone) < 1 - 1e-6
}

const plugin: FeaturePlugin = {
  id: 'siege-relief-deadline',
  label: 'Stop Cut Off Help when the last wave cannot be prevented',
  mount() {
    let live = true
    const proto = StreetFight.prototype
    const give = proto.give
    const check = proto.give = function (this: StreetFight, id) {
      // Refuse before the new plan clears any earlier orders.
      if (live && id === 'help' && !(this.detour === id && this.part === 'detour')) {
        const m = this.match
        const s = m.inner
        if (m.stage === 'inner' && s && !s.result && m.timeLeft >= STREETS.late &&
            tooLate(s) && troopsInside(s, 'attacker') > 0) return late
      }
      return give.call(this, id)
    }

    // The normal plan check has already removed squads reassigned by the
    // player. Use its own advance so those orders and Split Up stay intact.
    const send = proto['send']
    const advance = proto['send'] = function (this: StreetFight) {
      const s = this.match.inner
      const resume = live && this.detour === 'help' && this.part === 'detour' && s && tooLate(s)
      if (resume) this['begin']('storm')
      send.call(this)
      if (resume) this.say(late + ' Storm on!')
    }
    return () => {
      live = false
      if (proto.give === check) proto.give = give
      if (proto['send'] === advance) proto['send'] = send
    }
  },
}

export default plugin
