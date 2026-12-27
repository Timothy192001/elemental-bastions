// The numbers of the game's own that hold other values during an arena fight, and get their own back after it. The tables are
// read as each throw leaves the hand, so nothing in the air changes its pace.
import { MIND } from '../arena-combat-balance/rules.ts'
import { DUEL_PACE } from '../../game/duel-pace.ts'
import { KIT } from '../../game/kit.ts'
import { TECH } from '../../game/techniques.ts'
// (four older modules, by the names they have)
import { BENDS as THROWS } from '../../game/bend.ts'
import { FIRE_AIR, FIRE_AIR_FOLLOW, type Act } from '../../game/bending-fireair-moves.ts'
import { SHAPE } from '../../game/bending-world.ts'
import { FLIGHT, SHOWN, flight } from './rules.ts'

interface Dial { readonly row: Record<string, number>; readonly key: string; readonly is: number }
type Row = { speed?: number }

export class Dials {
  private readonly all: Dial[] = []
  private readonly was: number[] = []
  on = false

  constructor() {
    const seen = new Set<object>()
    const set = (row: object, key: string, value: number): void => {
      this.all.push({ row: row as Record<string, number>, key, is: value })
    }
    /** (some moves share one row) */
    const fly = (row: Row | undefined): void => {
      if (!row?.speed || row.speed >= FLIGHT.brisk || seen.has(row)) return
      seen.add(row)
      set(row, 'speed', flight(row.speed))
    }
    // the computer's: thrown by hand, the short throws, two of the great moves
    for (const moves of Object.values(THROWS)) for (const m of Object.values(moves)) if (m.kind === 'projectile' && m.gravity === 0 && !m.ground) fly(m)
    for (const row of Object.values(KIT.jab)) fly(row)
    fly(TECH.volley)
    fly(TECH.cannon)
    // the player's: Stone's slab with its two small ones, and all that Flame and Gale throw. (`use` tells how far ahead to aim)
    fly(SHAPE.slab)
    fly(SHAPE.shard)
    for (const table of [FIRE_AIR, FIRE_AIR_FOLLOW])
      for (const move of Object.values(table)) {
        const bolts = (Object.values(move.acts) as (readonly Act[])[]).flat().filter((a) => a.do === 'bolt')
        for (const b of bolts) fly(b as Row)
        if (bolts.length) fly('use' in move ? move.use : (move as Row))
      }
    // how long a move is shown: the fighters of a team, and the Duel's one foe
    for (const [skill, s] of Object.entries(MIND.tell)) if (s < SHOWN) set(MIND.tell, skill, SHOWN)
    if (DUEL_PACE.least.element < SHOWN) set(DUEL_PACE.least, 'element', SHOWN)
  }

  get size(): number {
    return this.all.length
  }

  turn(on: boolean): void {
    if (on === this.on) return
    this.on = on
    this.all.forEach((d, i) => {
      if (on) this.was[i] = d.row[d.key]
      // (somebody else may have set it since: then it is theirs)
      else if (d.row[d.key] !== d.is) return
      d.row[d.key] = on ? d.is : this.was[i]
    })
  }
}
