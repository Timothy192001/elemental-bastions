// A team duel (2 against 2, 3 against 3: src/features/arena-team-modes/) as the crowd sees it. Such a fight has no rounds and
// its duel's one foe is off the field, so everybody's health is read by their number, and whose side they are on by their
// element. It knows nothing of that feature: it only sees that others are about.
import { toFaction, type FactionId } from '../../bases/core/index.ts'
import type { ElementId } from '../../game/elements.ts'
import type { FeatureContext } from '../types.ts'
import { bigness } from './rules.ts'
import type { Side, Told } from './watch.ts'

export interface Spot { id: number; f: ElementId; x: number; z: number }

interface Fighter { side: FactionId; x: number; z: number; hp: number; most: number; up: boolean }

export class TeamWatch {
  private readonly ctx: FeatureContext
  private readonly told: Told
  private readonly mine: FactionId
  private readonly theirs: FactionId
  private readonly all = new Map<number, Fighter>()
  private over = false

  constructor(ctx: FeatureContext, told: Told, mine: FactionId, theirs: FactionId) {
    this.ctx = ctx
    this.told = told
    this.mine = mine
    this.theirs = theirs
    told.start()
  }

  /** `charge`: how long the player's last throw was held back. `wins`: the match's, written as the fight ends. */
  update(me: Side, spots: readonly Spot[], charge: number, wins: readonly [number, number]): void {
    const { all } = this
    for (const s of spots) {
      const f = all.get(s.id)
      if (f) {
        f.x = s.x
        f.z = s.z
      } else if (toFaction(s.f) === this.mine || toFaction(s.f) === this.theirs) all.set(s.id, { side: toFaction(s.f), x: s.x, z: s.z, hp: 0, most: 0, up: true })
    }
    if (!all.has(me.id)) all.set(me.id, { side: this.mine, x: me.x, z: me.z, hp: 0, most: 0, up: true })
    for (const [id, f] of all) {
      if (!f.up) continue
      let hp = me.hp
      if (id === me.id) {
        f.x = me.x
        f.z = me.z
      } else {
        const now = this.ctx.hook<{ hp: number; alive: boolean } | null>('unit', id)
        hp = now?.alive ? now.hp : 0
      }
      const lost = f.hp - hp
      f.hp = hp
      f.most = Math.max(f.most, hp)
      const by = f.side === this.mine ? this.theirs : this.mine
      if (hp <= 0) {
        f.up = false
        this.told.blow(by, f.side, 1, f.x, f.z, 0, 0)
        if (!this.over && !this.standing(f.side)) this.end(by, f.side, true, f.x, f.z)
      } else if (lost > 0) {
        const big = bigness(lost / f.most, false, by === this.mine ? charge : 0)
        if (big) this.told.blow(by, f.side, big, f.x, f.z, 0, 0)
      }
    }
    // (time ran out: the match says who has won)
    if (!this.over && wins[0] !== wins[1]) this.end(wins[0] > wins[1] ? this.mine : this.theirs, wins[0] > wins[1] ? this.theirs : this.mine, false, 0, 0)
  }

  private standing(side: FactionId): boolean {
    for (const f of this.all.values()) if (f.up && f.side === side) return true
    return false
  }

  private end(won: FactionId, lost: FactionId, ko: boolean, x: number, z: number): void {
    this.over = true
    this.told.round(won, lost, ko, x, z)
  }
}
