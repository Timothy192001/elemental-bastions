// Inside the walls, the soldiers of the large army who came through the breach (`TICK.storm` of them) fight beside the squads
// instead of standing behind them. Pure. Only where each goes, looks and whether they strike is decided here: `LargeArmy`
// moves them, as it does outside. They are seen and not reckoned with, as ever: a blow of theirs hurts nobody.
import type { Figure, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import type { LargeArmy } from '../large-attack-armies/army.ts'
import { TICK } from '../large-attack-armies/army.ts'
import { STREETS, Way, beside, roundTo, type Spot } from './rules.ts'

type Inner = NonNullable<SiegeMatch['inner']>
type Unit = Inner['units'][number]
/** What is private in the army and in the match (the test says so if it changes). */
export interface Army {
  readonly m: SiegeMatch
  readonly state: Uint8Array
  readonly px: Float64Array
  readonly pz: Float64Array
  readonly gx: Float32Array
  readonly gz: Float32Array
  readonly gyaw: Float32Array
  readonly foe: Uint8Array
  yieldTo(i: number, x: number, z: number, room: number): void
}
interface Bodies { readonly innerBodies: ReadonlyMap<string, { readonly bodies: readonly { x: number; z: number; fig: Figure }[] }> }
/** A foe who is no soldier of the match (`siege-bf-enemy-elemental-fighters`). */
export interface Fighter extends Spot { readonly up: boolean; readonly present: boolean; readonly lift: number }

const UP = 1
const STORM = TICK.storm

export class Streets {
  private readonly a: Army
  private readonly ways = new Map<Unit, Way>()
  /** the squad each goes with, and whom they go for */
  private readonly unit: (Unit | null)[] = Array.from({ length: STORM }, () => null)
  private readonly mark: (Spot | null)[] = Array.from({ length: STORM }, () => null)
  private readonly at: Spot = { x: 0, z: 0 }
  private readonly mid: Spot = { x: 0, z: 0 }
  private readonly others: () => readonly Fighter[] | null

  constructor(army: LargeArmy, others: () => readonly Fighter[] | null = () => null) {
    this.a = army as unknown as Army
    this.others = others
  }

  /** For the checks: who is in, who of them is at a foe, a tower or the core, and how far they are from their squad (m). */
  info(): { inside: number; fighting: number; gap: number } {
    const { a, unit } = this
    let [inside, fighting, gap] = [0, 0, 0]
    for (let i = 0; i < STORM; i++) {
      const u = unit[i]
      if (a.state[i] !== UP || !u) continue
      inside++
      fighting += a.foe[i]
      gap += Math.hypot(u.x + a.px[i], u.z + a.pz[i])
    }
    return { inside, fighting, gap: +(gap / Math.max(1, inside)).toFixed(1) }
  }

  /** Before the army's own step: the squads have gone on. */
  step(): void {
    const { inner } = this.a.m
    if (!inner) return
    for (const u of inner.units) {
      if (u.side !== 'attacker' || u.soldiers <= 0) continue
      let way = this.ways.get(u)
      if (!way) this.ways.set(u, (way = new Way()))
      way.put(this.middle(u))
    }
  }

  /** (the rules inside have the base turned half round) */
  private middle(u: Spot): Spot {
    this.mid.x = -u.x
    this.mid.z = -u.z
    return this.mid
  }

  /** How many go with `u`, whoever `i` is left out. */
  private with(u: Unit, i: number): number {
    let n = 0
    for (let k = 0; k < STORM; k++) if (k !== i && this.a.state[k] === UP && this.unit[k] === u) n++
    return n
  }

  /** The squad `i` goes with: the same one while it stands, then the nearest that has few with it. */
  private squadOf(i: number, inner: Inner): Unit | null {
    const { a, unit } = this
    const had = unit[i]
    if (had && had.soldiers > 0) return had
    let best: Unit | null = null
    let least = Infinity
    for (const u of inner.units) {
      if (u.side !== 'attacker' || u.soldiers <= 0) continue
      const dx = -u.x - a.px[i]
      const dz = -u.z - a.pz[i]
      const d = Math.sqrt(dx * dx + dz * dz) + 6 * this.with(u, i)
      if (d < least) [least, best] = [d, u]
    }
    unit[i] = best
    return best
  }

  /** Their number among those who go with the same squad, as few as there are now: gaps close when somebody falls. */
  private number(i: number, u: Unit): number {
    let n = 0
    for (let k = 0; k < i; k++) if (this.a.state[k] === UP && this.unit[k] === u) n++
    return n
  }

  /** The same among all whose squads fight `target`. */
  private numberAt(i: number, target: string): number {
    let n = 0
    for (let k = 0; k < i; k++) if (this.a.state[k] === UP && !this.mark[k] && this.unit[k]?.target === target) n++
    return n
  }

  private worth(i: number, p: Spot, u: Unit): number {
    const { a, mark } = this
    const dx = p.x - a.px[i]
    const dz = p.z - a.pz[i]
    const d = Math.sqrt(dx * dx + dz * dz)
    const ux = p.x + u.x
    const uz = p.z + u.z
    if (d > STREETS.notice || ux * ux + uz * uz > STREETS.leash * STREETS.leash) return Infinity
    let n = 0
    for (let k = 0; k < STORM; k++) if (k !== i && mark[k] === p && a.state[k] === UP) n++
    if (n >= STREETS.most) return Infinity
    return d + n * STREETS.shared - (mark[i] === p ? STREETS.faithful : 0)
  }

  private foeFor(i: number, u: Unit, inner: Inner): Spot | null {
    const { innerBodies } = this.a.m as unknown as Bodies
    let best: Spot | null = null
    let least = Infinity
    for (const e of inner.units) {
      if (e.side !== 'defender' || e.soldiers <= 0) continue
      const got = innerBodies.get(e.id)
      if (got) for (const b of got.bodies) {
        const d = this.worth(i, b, u)
        if (d < least) [least, best] = [d, b]
      }
    }
    const others = this.others()
    if (others) for (const f of others) {
      if (!f.up || !f.present || f.lift > 0.5) continue
      const d = this.worth(i, f, u)
      if (d < least) [least, best] = [d, f]
    }
    return best
  }

  /** After the army has decided for `i`, who is through the breach. */
  decide(i: number): void {
    const { a, at, mark } = this
    const { inner } = a.m
    if (!inner) return
    const u = this.squadOf(i, inner)
    mark[i] = null
    if (!u) return
    const n = this.number(i, u)
    const count = this.with(u, i) + 1
    const x = a.px[i]
    const z = a.pz[i]
    const { innerBodies } = a.m as unknown as Bodies
    for (const g of innerBodies.values()) for (const b of g.bodies) a.yieldTo(i, b.x, b.z, STREETS.room)
    for (const t of inner.turrets) a.yieldTo(i, -t.x, -t.z, STREETS.ring.foot)
    const foe = (mark[i] = this.foeFor(i, u, inner))
    if (foe) {
      // (round to the side they are on already; dead ahead, one to the right and the next to the left)
      beside(foe.x, foe.z, x, z, (n % 2 ? -1 : 1) * STREETS.side * Math.min(1, this.far(i, foe) / 5), STREETS.blow, at)
      return this.go(i, foe, STREETS.blow + STREETS.near)
    }
    const mid = this.middle(u)
    if (u.doing === 'fight' && u.target) {
      const core = u.target === 'core'
      let thing: Spot | null = core ? inner.core : null
      if (!core) for (const t of inner.turrets) if (t.id === u.target) thing = t
      if (thing) {
        const { ring } = STREETS
        const tx = -thing.x
        const tz = -thing.z
        // (squads that fight the same thing share the room round it)
        const k = this.numberAt(i, u.target)
        const row = Math.floor(k / ring.row)
        beside(tx, tz, mid.x, mid.z, roundTo(k % ring.row, ring.half, ring.row), (core ? ring.core : ring.turret) + row * ring.rank, at)
        a.m.collide(at, 0.6 + (core ? row * ring.rank : 0), true)
        mid.x = tx
        mid.z = tz
        return this.go(i, mid, (core ? ring.core : ring.turret) + STREETS.near)
      }
    }
    // nobody left to go for: they cover the squad, looking outward
    if (u.doing !== 'march') {
      const by = u.doing === 'hold' ? (Math.PI * 2 * (n + 0.5)) / count : u.yaw + roundTo(n, STREETS.cover, count)
      const far = u.radius + STREETS.guard
      at.x = mid.x + Math.sin(by) * far
      at.z = mid.z + Math.cos(by) * far
      this.put(i, by)
      return
    }
    this.ways.get(u)?.behind(mid, u.radius + STREETS.gap + Math.floor(n / 2) * STREETS.pair, n % 2 ? -STREETS.file : STREETS.file, at)
    this.put(i, u.yaw + Math.PI)
  }

  private far(i: number, p: Spot): number {
    const dx = p.x - this.a.px[i]
    const dz = p.z - this.a.pz[i]
    return Math.sqrt(dx * dx + dz * dz)
  }

  /** To `at`, facing `to`; and at it from `reach` metres on, also where others keep them off their own spot. */
  private go(i: number, to: Spot, reach: number): void {
    this.put(i, Math.atan2(to.x - this.a.px[i], to.z - this.a.pz[i]))
    if (this.far(i, to) < reach) this.a.foe[i] = 1
  }

  private put(i: number, yaw: number): void {
    const { a, at } = this
    a.gx[i] = at.x
    a.gz[i] = at.z
    a.gyaw[i] = yaw
  }
}
