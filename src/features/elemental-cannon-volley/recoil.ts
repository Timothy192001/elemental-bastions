// The kick as it is seen. The ramparts draw their cannons from a list; this hands them the same cannons a moment further
// on in their recoil, with the mouth's nod on top. The cannons themselves, their aim and their loading are not touched, and
// the better guns of `wall-cannon-upgrades`, which draw from the same list, kick along.
import type { WallCannon } from '../../bases/city-expansion/wall-defense/index.ts'
import { kickAge, nodAt } from './rules.ts'

export interface Guns {
  update(list: readonly WallCannon[], time: number): void
}

export class Recoil {
  /** (false with Reduce motion) */
  nods = true
  private readonly guns: Guns
  private readonly seen: WallCannon[]
  private readonly ours: readonly boolean[]
  private readonly nod: number
  private readonly before: () => void
  private under: Guns['update']
  private laid: Guns['update'] | null = null
  private off = false

  /** `ours`: per cannon, whether its last shot is one of the volley's. `before`: called ahead of each drawing. */
  constructor(guns: Guns, list: readonly WallCannon[], ours: readonly boolean[], nod: number, before: () => void) {
    this.guns = guns
    this.seen = list.map((c) => ({ ...c }))
    this.ours = ours
    this.nod = nod
    this.before = before
    this.under = guns.update
    this.lay()
  }

  /** Once a frame: somebody who came later may have laid theirs over ours, and would draw from the plain list. */
  lay(): void {
    const { guns } = this
    if (guns.update === this.laid) return
    const under = (this.under = guns.update)
    guns.update = this.laid = (list, time) => {
      // (one of our own from before is still further down: it has the list from here already)
      if (this.off || list === this.seen) return under.call(guns, list, time)
      this.before()
      for (let i = 0; i < list.length && i < this.seen.length; i++) this.copy(list[i], this.seen[i], this.ours[i])
      under.call(guns, this.seen, time)
    }
  }

  private copy(c: WallCannon, s: WallCannon, ours: boolean): void {
    s.yaw = c.yaw
    s.pitch = ours && this.nods ? c.pitch + nodAt(c.since, this.nod) : c.pitch
    s.load = c.load
    s.loadTime = c.loadTime
    s.since = ours ? kickAge(c.since) : c.since
    s.gunner = c.gunner
  }

  dispose(): void {
    const { guns } = this
    // (under somebody else's it stays, and only passes on)
    this.off = true
    if (guns.update !== this.laid) return
    if (Object.getPrototypeOf(guns)?.update === this.under) delete (guns as Partial<Guns>).update
    else guns.update = this.under
  }
}
