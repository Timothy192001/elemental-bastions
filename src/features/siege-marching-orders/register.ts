// A squad that is ordered away from the hero goes. The ten places round the hero (`siege-bf-player-in-line`) took any soldier
// near them, whatever their squad had been told: a squad whose road began beside a standing hero never set out. Now such
// soldiers are left to their order, unless the hero goes the same way. No button, nothing on the page. See README.md.
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { Line } from '../siege-bf-player-in-line/line.ts'
import type { FeaturePlugin } from '../types.ts'
import { goesAway } from './rules.ts'

/** What `Line` keeps to itself (tests/siege-marching-orders.vitest.ts fails if it changes). */
interface Inside {
  readonly m: SiegeMatch
  readonly pace: { vx: number; vz: number }
  readonly alone: boolean
  readonly press: number
  /** what each soldier's squad is this step, by the soldier's id */
  readonly kind: Uint8Array
  choose(hx: number, hz: number): void
}
/** `Line`'s own number for a soldier who may stand with the hero, and one that it has no use for (it counts to 5). */
const ALLY = 1
const AWAY = 6

const plugin: FeaturePlugin = {
  id: 'siege-marching-orders',
  label: 'Squads leave the hero when they are ordered away',
  modes: ['siege'],

  mount() {
    const proto = Line.prototype as unknown as Inside
    const { choose } = proto
    let line: Inside | null = null
    let from = ALLY
    let to = AWAY
    let live = true

    const mark = (band: Parameters<typeof goesAway>[1]): void => {
      if (!line || band.q.side !== 'attack' || !goesAway(line.m, band, line.pace.vx, line.pace.vz)) return
      const { kind } = line
      const men = band.q.members
      for (let i = 0; i < men.length; i++) if (kind[men[i].id] === from) kind[men[i].id] = to
    }
    const pick = (proto.choose = function (this: Inside, hx, hz) {
      // (a hero cut off from their line is still helped, and a surge past a beaten fighter is still joined: both are short)
      if (!live || this.alone || this.press > 0) return choose.call(this, hx, hz)
      line = this
      from = ALLY
      to = AWAY
      this.m.bands.forEach(mark)
      try {
        choose.call(this, hx, hz)
      } finally {
        // (only while the places are given out: they still step out of a running hero's way)
        from = AWAY
        to = ALLY
        this.m.bands.forEach(mark)
        line = null
      }
    })
    return () => {
      live = false
      if (proto.choose === pick) proto.choose = choose
    }
  },
}

export default plugin
