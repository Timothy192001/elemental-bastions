// Back to the front: a hero who falls while attacking a base comes back behind their own squad, and not in the camp more than a
// hundred metres away; in Attack and Defend it is said what happened, and the camera cuts there. No button. README.md.
import { Stage3, type Stage3Host } from '../../bases/integration/stage3/index.ts'
import { TRAPS } from '../../bases/siege/defense/traps/index.ts'
import type { FeaturePlugin } from '../types.ts'
import { WORDS, nearestSquad, wayBack, type Place } from './rules.ts'

/** The game's side of a siege is private there (the test says so if it changes). */
const hostOf = (s: Stage3): Stage3Host => (s as unknown as { h: Stage3Host }).h

/** The wall still stands, or is just coming down. */
const OUTSIDE: ReadonlySet<string> = new Set(['stage1_outer_siege', 'breach_transition'])

/** Where this siege's hero comes back to now; null: where the siege has it. */
export function placeFor(s: Stage3, camp: { x: number; z: number }): Place | null {
  const m = s.match
  const fell = m.hero
  if (s.side !== 'attacker' || !fell || fell.up || !OUTSIDE.has(m.phase)) return null
  const squads = [...m.bands.values()].filter((b) => b.q.side === 'attack' && b.q.members.length).map((b) => b.proxy)
  const foes = m.heroTargets('attacker').filter((t) => !t.thing)
  const dangers = [
    ...m.turrets.turrets.filter((t) => t.hp > 0),
    ...m.traps.traps.map((t) => ({ x: t.x, z: t.z, range: TRAPS[t.kind].radius })),
  ]
  return wayBack(fell, nearestSquad(fell, squads), m.ground.field.lanes, foes, dangers, s.circles(), camp)
}

const plugin: FeaturePlugin = {
  id: 'siege-return-to-front',
  label: 'Fall in a siege, come back with your squad',

  mount() {
    const proto = Stage3.prototype
    const spawn = Object.getOwnPropertyDescriptor(proto, 'spawn')!
    const { update } = proto
    let live = true
    /** the siege whose hero is down, and the road they were last given */
    let down: Stage3 | null = null
    let place: Place | null = null

    const get = function (this: Stage3): Stage3['spawn'] {
      const own = spawn.get!.call(this) as Stage3['spawn']
      if (!live) return own
      place = placeFor(this, own)
      return place ? { x: place.x, z: place.z, yaw: place.yaw } : own
    }
    const step = function (this: Stage3, dt: number): void {
      update.call(this, dt)
      const { hero, result, stage } = this.match
      if (!live || !hero || result) return
      const h = hostOf(this)
      if (!hero.up) {
        if (down === this) return
        down = this
        place = null
        // (computers have this line at the foot of the page; phones hide it there)
        if (document.body.classList.contains('eb-phone')) h.announce(WORDS.fell)
      } else if (down) {
        const same = down === this
        down = null
        const p = same && h.hero()
        if (!p) return
        // the game leaves its camera to fly there: this cuts
        h.placeHero(p.x, p.z, p.yaw)
        h.announce(place ? WORDS.squad(this.match.ground.field.lanes[place.road].name)
          : this.side === 'defender' ? WORDS.gate : stage === 'inner' ? WORDS.breach : WORDS.camp)
      }
    }
    Object.defineProperty(proto, 'spawn', { ...spawn, get })
    proto.update = step
    return () => {
      live = false
      down = place = null
      if (Object.getOwnPropertyDescriptor(proto, 'spawn')?.get === get) Object.defineProperty(proto, 'spawn', spawn)
      if (proto.update === step) proto.update = update
    }
  },
}

export default plugin
