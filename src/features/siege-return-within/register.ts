// Back with your guards: a hero who falls defending their base, once the enemy is inside the walls, gets up beside their own
// guards and no longer in the middle of the Spawn Plaza, which is where the enemy stands. No button. README.md.
import { FROM_BASE, turned, type Circle } from '../../bases/integration/stage3/ground.ts'
import { Stage3, type SiegeMatch, type Stage3Host } from '../../bases/integration/stage3/index.ts'
import { INNER_ZONE_NAMES } from '../../bases/siege/inner/index.ts'
import type { FeaturePlugin } from '../types.ts'
import { WORDS, placeWithin, type Spot } from './rules.ts'

/** The game's side of a siege is private there (the test says so if it changes). */
const hostOf = (s: Stage3): Stage3Host => (s as unknown as { h: Stage3Host }).h
/** The base's own layout is the world after half a turn, both ways. */
const across = <T extends Spot>(p: T): T => ({ ...p, x: turned(p.x), z: turned(p.z) })

/** The Plaza's middle, while the enemy is still at the wall: the siege's own place once they are in. */
const PLAZA = { x: 0, z: 14, yaw: FROM_BASE }

export interface Return { x: number; z: number; yaw: number; words: string }

/** Where a defender who is down gets up now; null: where the siege has it. */
export function returnFor(m: SiegeMatch, circles: () => readonly Circle[]): Return | null {
  const { hero, inner } = m
  if (m.o.player !== 'defender' || !hero || hero.up) return null
  // (the wall has just come down: "Fall back to the Plaza!", and not to the gate they pour in by)
  if (m.phase === 'breach_transition') return { ...PLAZA, words: WORDS.quiet }
  if (m.stage !== 'inner' || !inner) return null
  const foes = m.heroTargets('defender').filter((t) => !t.thing).map(across)
  const guards = inner.units.filter((u) => u.side === 'defender' && u.soldiers > 0)
  // (more of them come in through the breach all the time)
  const at = placeWithin(across(hero), { nav: inner.nav, home: inner.fields.citadel, foes: [...foes, inner.entry], squads: guards, solids: circles().map(across) })
  if (!at) return null
  const near = [...inner.zones].sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z))[0]
  const to = foes.sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z))[0] ?? inner.entry
  const w = across(at)
  return { x: w.x, z: w.z, yaw: Math.atan2(at.x - to.x, at.z - to.z), words: at.squad === null ? WORDS.quiet : WORDS.guards(INNER_ZONE_NAMES[near.id]) }
}

const plugin: FeaturePlugin = {
  id: 'siege-return-within',
  label: 'Fall defending your base, come back with your guards',

  mount() {
    const proto = Stage3.prototype
    const spawn = Object.getOwnPropertyDescriptor(proto, 'spawn')!
    const { update } = proto
    let live = true
    /** the siege whose hero is down, and where it last said they get up */
    let down: Stage3 | null = null
    let place: Return | null = null

    const get = function (this: Stage3): Stage3['spawn'] {
      place = live ? returnFor(this.match, () => this.circles()) : null
      return place ? { x: place.x, z: place.z, yaw: place.yaw } : (spawn.get!.call(this) as Stage3['spawn'])
    }
    const step = function (this: Stage3, dt: number): void {
      update.call(this, dt)
      const { hero, result } = this.match
      if (!live || !hero) return
      if (!hero.up) {
        if (down !== this) place = null
        down = this
      } else if (down) {
        const p = down === this && !result && place ? hostOf(this).hero() : undefined
        down = null
        if (!p || !place) return
        // the game leaves its camera to fly there: this cuts
        hostOf(this).placeHero(p.x, p.z, place.yaw)
        hostOf(this).announce(place.words)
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
