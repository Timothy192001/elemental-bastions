// The field works of one siege (pure): they stand where `siege-field-army` has posted its squads, and a stand is lost
// for good when its squad has fallen or given ground. They only read the siege: solid they are for the player's fighter
// alone (squads walk straight at their goal and hung on them for so long that sieges were lost by it). Without that army
// there is nothing to mark, and no works.
import type { Figure, Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { isOpen } from '../../bases/siege/field/index.ts'
import { PREFIX } from '../siege-field-army/siege.ts'
import { WORKS, solidsOf, worksOf, type Solid, type Work } from './rules.ts'

/** Seconds between two looks at the squads. */
const LOOK = 0.25

export class FieldWorks implements Followers {
  readonly match: SiegeMatch
  /** nobody marches here */
  readonly figures: readonly Figure[] = []
  readonly works: readonly Work[]
  /** which stands are lost, in the order of `works` */
  readonly lost: boolean[]
  /** the outer wall is still fought for */
  open = true
  private readonly solid: readonly Solid[]
  private wait = 0

  constructor(m: SiegeMatch) {
    this.match = m
    const { field } = m.ground
    const stands = [...m.bands.values()].filter((b) => b.id.startsWith(PREFIX)).map((b) => ({ id: b.id, x: b.proxy.x, z: b.proxy.z }))
    this.works = worksOf(field, stands, (x, z, r) => isOpen(field, x, z, r))
    this.lost = this.works.map(() => false)
    this.solid = solidsOf(this.works)
    m.solidsKey++
  }

  step(dt: number): void {
    const { match: m } = this
    if (!this.open || !(dt > 0) || m.phase === 'intro_cutscene') return
    if (m.stage !== 'outer' || m.result) {
      // (from here on the fight is behind the wall: nobody runs into them any more)
      this.open = false
      m.solidsKey++
      return
    }
    if ((this.wait -= dt) > 0) return
    this.wait = LOOK
    for (let i = 0; i < this.works.length; i++) {
      if (this.lost[i]) continue
      const { stand } = this.works[i]
      const b = m.bands.get(stand.id)
      this.lost[i] = !b?.q.members.length || b.proxy.z > stand.z + WORKS.lost
    }
  }

  /** What the player's fighter cannot walk through. */
  solids(out: Solid[]): void {
    if (this.open) for (const s of this.solid) out.push({ x: s.x, z: s.z, r: s.r })
  }

  info(): Record<string, unknown> {
    return { id: 'siege-field-works', open: this.open, works: this.works.map((w, i) => ({ id: w.stand.id, x: +w.stand.x.toFixed(1), z: +w.stand.z.toFixed(1), rows: w.rows.map((r) => [+r.x.toFixed(1), +r.z.toFixed(1)]), flag: !!w.flag, lost: this.lost[i] })) }
  }

  dispose(): void {
    this.open = false
  }
}
