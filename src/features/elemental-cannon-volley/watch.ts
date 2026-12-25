// The raid's cannons and their shells, read and never written: who fired since the last look and under which order, and
// where those very shells came down. Nothing is allocated between two shots.
import { muzzleOf, type Impact, type SoldierOrder, type WallCannon } from '../../bases/city-expansion/wall-defense/index.ts'
import type { Shot } from '../../bases/city-expansion/wall-defense/siegeShots.ts'
import { DEFENSIVE } from './rules.ts'

export interface Walls {
  readonly order: SoldierOrder | null
  readonly cannons: { readonly list: readonly WallCannon[] }
  readonly shots: { readonly flying: readonly Shot[]; readonly impacts: readonly Impact[] }
}

export interface Hears {
  fired(cannon: WallCannon, muzzle: ReturnType<typeof muzzleOf>): void
  landed(impact: Impact): void
}

/** Shells followed at once: eight cannons, and the longest flight is shorter than two loads. */
const SHELLS = 24

export class Watch {
  /** per cannon: its last shot went out under a defensive order */
  readonly ours: boolean[]
  private readonly walls: Walls
  private readonly hears: Hears
  private readonly since: number[]
  private readonly shells: (Shot | null)[] = new Array<Shot | null>(SHELLS).fill(null)
  private newest = 0

  constructor(walls: Walls, hears: Hears) {
    this.walls = walls
    this.hears = hears
    this.since = walls.cannons.list.map((c) => c.since)
    this.ours = walls.cannons.list.map(() => false)
    for (const s of walls.shots.flying) this.newest = Math.max(this.newest, s.id)
  }

  /** As often as you like: each shot and each burst is told once. */
  look(): void {
    const { list } = this.walls.cannons
    const { order, shots } = this.walls
    let any = false
    for (let i = 0; i < list.length; i++) {
      const c = list[i]
      const again = c.since < this.since[i]
      this.since[i] = c.since
      if (!again) continue
      any = true
      this.ours[i] = !!order && DEFENSIVE.has(order)
      if (!this.ours[i]) continue
      this.follow(c)
      this.hears.fired(c, muzzleOf(c))
    }
    if (any) for (let i = 0; i < shots.flying.length; i++) this.newest = Math.max(this.newest, shots.flying[i].id)
    this.land()
  }

  /** Its shell: the nearest of those that were not there at the last shot. */
  private follow(c: WallCannon): void {
    let best: Shot | null = null
    let near = Infinity
    for (const s of this.walls.shots.flying) {
      if (s.id <= this.newest || s.spec.source !== 'cannon' || s.spec.look === 'shard') continue
      const d = Math.hypot(s.p.x - c.x, s.p.z - c.z)
      if (d >= near) continue
      best = s
      near = d
    }
    if (!best) return
    const free = this.shells.indexOf(null)
    if (free >= 0) this.shells[free] = best
  }

  /** (a shell stays where it burst, so its place is the burst's to the last digit) */
  private land(): void {
    const { impacts, flying } = this.walls.shots
    for (let k = 0; k < SHELLS; k++) {
      const s = this.shells[k]
      if (!s) continue
      let hit: Impact | null = null
      for (let i = 0; i < impacts.length; i++) if (impacts[i].x === s.p.x && impacts[i].z === s.p.z) hit = impacts[i]
      if (hit) this.hears.landed(hit)
      if (hit || !flying.includes(s)) this.shells[k] = null
    }
  }
}
