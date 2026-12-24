// Which marks are on the ground now: one standard for each order that runs (it is drawn out again when the order ends).
import type { FactionId } from '../../core/index.ts'
import { OrderMarks, type MarkView } from './marks.ts'
import type { ArmySim, Duty } from './sim.ts'

export class MarksKeeper {
  private readonly draw: OrderMarks
  private readonly sim: ArmySim
  private readonly heightAt: (x: number, z: number) => number
  private readonly views = new Map<Duty, MarkView>()
  /** how clearly each soldier's place is chalked, 0..1 */
  private readonly chalk: Float32Array

  constructor(sim: ArmySim, faction: FactionId, glow: number, quality: 'low' | 'high', shadow: boolean, heightAt: (x: number, z: number) => number) {
    this.sim = sim
    this.heightAt = heightAt
    this.chalk = new Float32Array(sim.soldiers.length)
    this.draw = new OrderMarks(faction, glow, sim.soldiers.length, quality, shadow)
  }

  get group(): OrderMarks['group'] {
    return this.draw.group
  }

  update(dt: number): void {
    const { sim, views, draw } = this, live = new Set(sim.duties)
    for (const d of live) if (d.order && !views.has(d)) views.set(d, { ...d.mark, y: this.heightAt(d.mark.x, d.mark.z), age: 0, up: 1 })
    draw.begin(sim.time)
    for (const [d, v] of views) {
      v.age += dt
      // The hero's standard only shows where the call was made; the escort's place is wherever the hero is.
      const ends = !live.has(d) || (d.order === 'RALLY_TO_HERO' && v.age > 5)
      if (ends) v.up -= dt / 0.7
      if (v.up <= 0) {
        if (!live.has(d)) views.delete(d)
        continue
      }
      draw.standard(v)
    }
    sim.soldiers.forEach((s, i) => {
      const order = s.squad < 0 ? null : sim.duties[s.squad].order
      const fixed = order === 'HOLD_COURTYARD' || order === 'MARCH_TO_WAR_GATE' || (order === 'GARRISON_TOWERS' && !s.goal.rail) || (order === 'DRILL_FORMATION' && !sim.duties[s.squad].arrived)
      const want = fixed && !s.placed ? 1 : 0
      this.chalk[i] += (want - this.chalk[i]) * Math.min(1, dt * (want ? 4 : 5))
      if (this.chalk[i] > 0.02) draw.slot(s.goal.x, this.heightAt(s.goal.x, s.goal.z), s.goal.z, this.chalk[i])
    })
    draw.end()
  }

  dispose(): void {
    this.draw.dispose()
  }
}
