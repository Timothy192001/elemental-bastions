// One raid's garrison answers an order at once (pure: no page). Two things, both laid over that raid's own objects and
// taken off again:
// - The ways are worked out on a grid of the whole city, which was surveyed anew whenever the gate began to open or shut:
//   70 ms in one frame on a fast computer. Only the cells about the gate can change, so only those are looked at.
// - Under an order to go out, everybody stood where they were until the portcullis was up. Now they come down from the walls
//   meanwhile and form up behind the gate.
import type { RampartRoutes, Soldier, WayPoint } from '../../bases/city-expansion/wall-defense/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { musterSpots, type Spot } from './rules.ts'

type Raided = Pick<CityDefense, 'walls' | 'gate'>

/** What the ways keep to themselves. */
interface Grid {
  open: Uint8Array
  gateWas: boolean
  minX: number
  minZ: number
  w: number
  h: number
  free(x: number, z: number): boolean
  refresh(): void
}

/** m about the gate in which the doors, open or shut, make a difference (the leaves swing clear of the passage) */
const ABOUT = 4

/** Puts `refresh` that looks at the gate's cells only in place of the full survey. Returns what takes it off again; null
 *  if the ways are made in another way now, or a stair stands by the gate: then they stay as they were. */
export function quickSurvey(routes: RampartRoutes, walls: Raided['walls']): (() => void) | null {
  const r = routes as unknown as Grid
  const { gate, stairs } = walls.space.plan
  const x0 = gate.minX - ABOUT, x1 = gate.maxX + ABOUT, z0 = gate.minZ - ABOUT, z1 = gate.maxZ + ABOUT
  if (!(r.open instanceof Uint8Array) || typeof r.free !== 'function' || typeof r.refresh !== 'function' || r.open.length !== r.w * r.h) return null
  // (a stair's cells are shut however free the ground is; the outermost cells reach a metre further)
  if (stairs.some((s) => s.ramp.minX - 1.3 < x1 && s.ramp.maxX + 1.3 > x0 && s.ramp.minZ - 1.3 < z1 && s.ramp.maxZ + 1.3 > z0)) return null
  const quick = (): void => {
    r.gateWas = walls.space.gateWay
    const i0 = Math.max(0, Math.floor(x0 - r.minX)), i1 = Math.min(r.w - 1, Math.ceil(x1 - r.minX))
    const j0 = Math.max(0, Math.floor(z0 - r.minZ)), j1 = Math.min(r.h - 1, Math.ceil(z1 - r.minZ))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) r.open[j * r.w + i] = r.free(r.minX + i + 0.5, r.minZ + j + 0.5) ? 1 : 0
  }
  r.refresh = quick
  return () => {
    if (r.refresh === quick) delete (r as Partial<Grid>).refresh
  }
}

interface Going {
  to: Spot
  /** null: not worked out yet; empty: there */
  way: WayPoint[] | null
}

/** Ways worked out a step, as the garrison itself does. */
const WAYS = 2

export class ArmyFlow {
  /** those who form up behind the gate, by their number */
  private readonly going = new Map<number, Going>()
  private known: Raided['walls']['posts'] = null
  private readonly raid: Raided
  private readonly undo: (() => void)[] = []

  constructor(raid: Raided) {
    this.raid = raid
    const { garrison } = raid.walls
    const undo = quickSurvey(garrison.routes, raid.walls)
    if (undo) this.undo.push(undo)
    const { step } = garrison
    const mine: typeof step = (dt, foes) => {
      this.muster()
      step.call(garrison, dt, foes)
    }
    garrison.step = mine
    this.undo.push(() => {
      if (garrison.step === mine) garrison.step = step
    })
  }

  /** How many are forming up now. */
  get mustering(): number {
    return this.going.size
  }

  private get wayOut(): boolean {
    const { gate, walls } = this.raid
    return gate.doorsFree && gate.portcullis.state === 'raised' && walls.space.gateWay
  }

  /** Before each step of the garrison. */
  private muster(): void {
    const { walls } = this.raid
    if (walls.posts !== this.known) {
      this.known = walls.posts
      this.going.clear()
      if (walls.posts?.gate === 'open' && !this.wayOut) this.fallIn()
    }
    if (!this.going.size) return
    if (this.wayOut) return this.release()
    let ways = WAYS
    for (const s of walls.garrison.soldiers) {
      const g = this.going.get(s.id)
      if (!g || s.hp <= 0) continue
      // (none of them looks for a way out while there is none: it would lead round by the back of the city)
      s.retry = 1
      if (!g.way && ways-- > 0) g.way = walls.garrison.routes.route(s, { ...g.to, up: false }) ?? []
      // the last point is not walked to the end: there the garrison would take them for being at their post
      if (g.way?.length === 1 && (g.way[0].x - s.x) ** 2 + (g.way[0].z - s.z) ** 2 < 0.25) g.way = []
      s.path = g.way?.length ? g.way : null
    }
  }

  /** A place each, spears in front, for all who are to go out and are still inside. */
  private fallIn(): void {
    const { garrison, space } = this.raid.walls
    const { gate } = space.plan
    const men = garrison.living.filter((s) => s.post && !s.post.up && s.post.z > gate.maxZ && (space.isUp(s.y) || s.z < gate.minZ))
    const order = (s: Soldier): number => (s.role === 'guard' ? 0 : 1)
    men.sort((a, b) => order(a) - order(b) || a.post!.x - b.post!.x)
    musterSpots(men.length, gate.minZ).forEach((p, i) => this.going.set(men[i].id, { to: space.clearGround(p.x, p.z, 0.4), way: null }))
  }

  /** The gate is up: out with them, from wherever they are. */
  private release(): void {
    for (const s of this.raid.walls.garrison.soldiers) {
      if (!this.going.has(s.id)) continue
      s.path = null
      s.arrived = false
      s.stuck = s.retry = 0
    }
    this.going.clear()
  }

  dispose(): void {
    if (this.going.size) this.release()
    for (const u of this.undo.splice(0)) u()
  }
}
