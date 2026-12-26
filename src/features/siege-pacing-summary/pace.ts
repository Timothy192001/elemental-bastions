// The tempo of a base siege, Attack and Defend (pure), on the siege's own clock (`joinSieges`). Two things only:
//
// Outside, a Shield March went the whole way behind its shields, at a third of a walk, most of it over a field that no gun
// reaches. Now the shields go up where the guns begin to reach; until there the squads walk.
// Inside, each wave begins with fresh men on the other side: the next of them come soon after it does. Not more of them, and
// the last wait for the last wave (hurried on all along they were used up by then, and nobody was left at the Citadel).
import type { Figure, Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { TEMPO } from './rules.ts'

export class SiegePace implements Followers {
  readonly figures: readonly Figure[] = []
  private readonly m: SiegeMatch
  private readonly undo: (() => void)[] = []
  private known = 0
  /** waves inside that have begun */
  private inside = 0
  private live = true

  constructor(m: SiegeMatch) {
    this.m = m
    this.muster()
  }

  /** Squads that are new on the field: a reserve comes up when one is gone. */
  private muster(): void {
    const { bands } = this.m
    if (bands.size === this.known) return
    let i = 0
    for (const { q, march } of bands.values()) {
      if (i++ < this.known || q.side !== 'attack') continue
      const { raise } = march
      const mine: typeof raise = (x, z, yaw, n) => (this.live && this.away(x, z) ? false : raise.call(march, x, z, yaw, n))
      march.raise = mine
      // (somebody laid theirs over this since: then it stays and only passes on)
      this.undo.push(() => {
        if (march.raise === mine) march.raise = raise
      })
    }
    this.known = bands.size
  }

  /** Is this spot still out of reach of everything that shoots? */
  private away(x: number, z: number): boolean {
    if (z > FACE - TEMPO.wall) return false
    const guns = this.m.turrets.turrets
    for (let i = 0; i < guns.length; i++) {
      const t = guns[i]
      const dx = t.x - x
      const dz = t.z - z
      const near = t.range + TEMPO.shields
      if (t.hp > 0 && dx * dx + dz * dz < near * near) return false
    }
    return true
  }

  step(_dt: number): void {
    const { m } = this
    if (m.stage === 'outer') return this.muster()
    const s = m.inner
    if (!s || m.stage !== 'inner') return
    const k = s.zones[1].taken ? 1 : 0
    if (k < this.inside) return
    this.inside = k + 1
    if (m.o.player !== 'defender') s.reliefWait = Math.min(s.reliefWait, TEMPO.relief[k])
    if (m.o.player !== 'attacker') s.reserveWait = Math.min(s.reserveWait, TEMPO.reserve[k])
  }

  dispose(): void {
    this.live = false
    for (const undo of this.undo) undo()
  }
}
