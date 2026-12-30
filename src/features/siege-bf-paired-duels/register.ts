import { joinSieges, Stage3, type SiegeMatch, type Followers } from '../../bases/integration/stage3/index.ts'
import { TROOPS } from '../../bases/integration/stage3/troops.ts'
import type { FactionId } from '../../bases/core/index.ts'
import type { Soldier } from '../../bases/siege/squads/index.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { Front, type Band } from './front.ts'

interface Combat {
  blows(dt: number): void
  wound(b: Band, s: Soldier, damage: number, knock: number, x: number, z: number, faction: FactionId | null, shake?: boolean): boolean
}

export class Duels implements Followers {
  readonly figures = []
  readonly front: Front
  readonly match: SiegeMatch
  private live = true
  private striking = false
  private readonly undo: (() => void)[] = []

  constructor(m: SiegeMatch) {
    this.match = m
    const f = this.front = new Front(m)
    const army = m.army, driver = army.steering
    const step = army.step, steer = driver.steer
    const march = army.step = dt => {
      if (!this.live || m.stage !== 'outer' || !(dt > 0)) return step.call(army, dt)
      f.plan()
      step.call(army, dt)
      if (f.pairs) f.faceFoes(dt)
    }
    const aim = driver.steer = (s, dt, out) => {
      if (this.live && f.pairs && m.stage === 'outer' && f.steer(s as Soldier, dt, out)) return
      steer.call(driver, s, dt, out)
    }
    // Keep the existing range test, hero priority, cooldown, animation,
    // morale and death path. Only redirect a melee hit inside blows().
    const combat = m as unknown as Combat
    const blows = combat.blows, wound = combat.wound
    const trade = combat.blows = dt => {
      this.striking = this.live && f.pairs > 0
      try { blows.call(combat, dt) } finally { this.striking = false }
    }
    const hit = combat.wound = (b, s, damage, knock, x, z, faction, shake) => {
      if (this.striking && knock === 3) {
        const i = f.striker(x, z)
        const j = f.target(i)
        if (i && j !== s.id && (j || f.partner[s.id])) {
          const source = f.men[i], target = f.men[j]
          const dx = target ? target.x - x : 0, dz = target ? target.z - z : 0
          if (!target?.alive || dx * dx + dz * dz >= TROOPS.reach * TROOPS.reach) {
            // A different duel crossed the gap. Wait until in reach.
            f.kits[i].cool = 0.12
            f.kits[i].swing = -1
            return false
          }
          if (b.q.side === 'defend') {
            damage *= Math.min(1, m.stances.squadEffect(f.bands[j].id).taken) / Math.min(1, m.stances.squadEffect(b.id).taken)
          }
          source.yaw = Math.atan2(dx, dz)
          b = f.bands[j]
          s = target
        }
      }
      return wound.call(combat, b, s, damage, knock, x, z, faction, shake)
    }
    this.undo.push(() => {
      if (army.step === march) army.step = step
      if (driver.steer === aim) driver.steer = steer
      if (combat.blows === trade) combat.blows = blows
      if (combat.wound === hit) combat.wound = wound
    })
  }

  // Optional marching columns are scenery. Cap their leading edge per
  // road before slots, collision, strides and equipment are computed.
  columns(all: readonly Followers[]): void {
    for (const group of all) {
      const column = group as Followers & {
        fronts?: Float64Array
        advance?(dt: number): void
        order?: string
      }
      const fronts = column.fronts, advance = column.advance
      if (!advance || fronts?.length !== 3 || column.figures.length < 12) continue
      const hold = column.advance = dt => {
        advance.call(column, dt)
        if (!this.live || this.match.stage !== 'outer' || column.order === 'hold' || column.order === 'rally') return
        for (let lane = 0; lane < 3; lane++) {
          const lead = column.figures[4 * lane]
          if (!lead?.alive) continue
          const stop = this.front.screen(lead.x, lead.z, 7)
          fronts[lane] = Math.min(fronts[lane], stop - 5)
        }
      }
      this.undo.push(() => { if (column.advance === hold) column.advance = advance })
    }
  }

  step(): void {} // Both hooks run inside the match, before this follower step.
  info() {
    return { id: 'siege-bf-paired-duels', pairs: this.front.pairs, doubles: this.front.doubles }
  }
  dispose(): void {
    this.live = false
    for (const release of this.undo) release()
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-bf-paired-duels',
  label: 'Paired fights along the siege front',
  modes: ['siege'],
  mount() {
    let current: Duels | null = null
    const clear = () => {
      current?.dispose()
      current = null
    }
    const unwatch = onSettingsChange(s => { if (current) current.front.still = s.reduceMotion })
    const leave = joinSieges(m => {
      clear()
      if (m.o.player !== 'attacker') return null
      current = new Duels(m)
      current.front.still = getSettings().reduceMotion
      return current
    })
    const proto = Stage3.prototype
    const init = proto.init, dispose = proto.dispose
    const start = proto.init = function (this: Stage3) {
      init.call(this)
      if (this.match === current?.match) current.columns(this['followers'])
    }
    const end = proto.dispose = function (this: Stage3) {
      if (this.match === current?.match) clear()
      dispose.call(this)
    }
    return () => {
      leave()
      unwatch()
      clear()
      if (proto.init === start) proto.init = init
      if (proto.dispose === end) proto.dispose = dispose
    }
  },
}
export default plugin
