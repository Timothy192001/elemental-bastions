// The Merchant Caravans of a city: they roll in through the gate by the clock, stand in the court and trade, and roll out
// again. This joins the rules (schedule, deals, trade) to what is seen (train, people, celebration) and to the screen.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import type { InteractionPoint, PolyCollider } from '../../walker/index.ts'
import { Celebration } from './celebration.ts'
import type { GoodId } from './goods.ts'
import { CaravanMaterials } from './materials.ts'
import { robedTrader, type CaravanPerson, type PersonMaker } from './people.ts'
import { DAY, dayOf, essenceRate, priceHistory, priceTrend } from './prices.ts'
import { Route, STARTER_GATE, WAGON, gateRoute, placed, type CourtOptions, type Pose, type RoutePoint, type TeamPose } from './route.ts'
import { caravanAt, tripAt, tripTime, type CaravanMoment, type CaravanPhase, type Visit } from './schedule.ts'
import { CARAVAN_THEMES } from './theme.ts'
import { buyDeal, exchangeGold, exchangeQuote, newTrade, offersAt, type CaravanDesk, type CaravanReceipt, type CaravanResult, type DealOffer, type ExchangeQuote, type TradeHost } from './trade.ts'
import { buildTrain, type CaravanTrain } from './train.ts'
import { CaravanUI } from './ui.ts'

export const CARAVAN_ZONE = 'market-caravan'

export type CaravanEvent =
  | { readonly kind: CaravanPhase; readonly visit: Visit }
  | { readonly kind: 'sold'; readonly receipt: CaravanReceipt }

export interface CaravanOptions {
  readonly faction: FactionId
  readonly seed: number
  /** The player's purse and save. Left out: the caravans come and go, but nothing can be bought. */
  readonly host?: TradeHost
  /** The city's gate (`STARTER_GATE` by default), or a way of its own and where along it the caravan stands. */
  readonly gate?: CourtOptions
  readonly route?: { readonly points: readonly RoutePoint[]; readonly stop: RoutePoint }
  /** 1 to 3; 2 by default. */
  readonly wagons?: number
  /** On foot beside them: 2 by default, 1 on `low`. */
  readonly people?: number
  /** null: nobody. By default the visitors' own fighters in robes. */
  readonly person?: PersonMaker | null
  readonly detail?: 'low' | 'high'
  readonly ground?: (x: number, z: number) => number
  /** ms; the device's clock by default. */
  readonly now?: () => number
  readonly reducedMotion?: boolean
  /** Where the trading screen goes: the page by default, null for none. */
  readonly ui?: HTMLElement | null
  readonly onEvent?: (e: CaravanEvent) => void
}

interface Walker { person: CaravanPerson; x: number; z: number; yaw: number; speed: number; placed: boolean }

/** ms of building a frame may be made to wait for. */
const SLICE = 3
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

export class MerchantCaravanSystem {
  readonly group = new THREE.Group()
  readonly faction: FactionId
  readonly seed: number
  /** The trading screen; made when it is first opened. */
  ui: CaravanUI | null = null
  private readonly o: CaravanOptions
  private readonly low: boolean
  private readonly wagons: number
  private readonly route: Route
  private readonly stop: number
  private readonly trip: { in: number; out: number }
  private readonly out: number
  /** Which side of a wagon looks into the court. */
  private readonly inner: 1 | -1
  private readonly materials: CaravanMaterials
  private readonly party: Celebration
  private readonly ground: (x: number, z: number) => number
  private readonly now: () => number
  private clock: number
  private time = 0
  private moment: CaravanMoment
  private train: { visit: number; it: CaravanTrain } | null = null
  private job: { visit: number; steps: Generator<void, CaravanTrain> } | null = null
  private walkers: Walker[] = []
  private hired = -1
  private cheer = 0
  private disposed = false
  private solid: PolyCollider[] = []
  private readonly at = new THREE.Vector3()

  constructor(o: CaravanOptions) {
    this.o = o
    this.faction = o.faction
    this.seed = o.seed >>> 0
    this.low = o.detail === 'low'
    this.wagons = Math.min(3, Math.max(1, Math.floor(o.wagons ?? 2)))
    this.ground = o.ground ?? (() => 0)
    this.now = o.now ?? Date.now
    const way = o.route ?? gateRoute(o.gate ?? STARTER_GATE)
    this.route = new Route(way.points)
    // the first wagon stands just past the stop, its tailgate looking at it: there is a way through behind it
    this.stop = this.route.nearest(way.stop.x, way.stop.z) - (WAGON.back + (WAGON.nose - WAGON.spacing)) / 2
    this.out = this.route.length - this.stop + (this.wagons - 1) * WAGON.spacing
    this.trip = { in: tripTime(this.stop), out: tripTime(this.out) }
    const turn = (s: number): number => { const a = this.route.at(s), b = this.route.at(s + 0.6); return Math.atan2(b.x - a.x, b.z - a.z) }
    this.inner = wrap(turn(this.stop + 2) - turn(this.stop - 3)) < 0 ? -1 : 1
    this.materials = new CaravanMaterials(this.low)
    this.party = new Celebration(this.materials.coin, this.low, o.reducedMotion ?? false)
    this.group.name = 'merchant-caravans'
    this.group.add(this.party.group)
    this.clock = this.now()
    this.moment = caravanAt(this.faction, this.seed, this.clock, this.trip)
  }

  get phase(): CaravanPhase { return this.moment.phase }
  /** The visit under way; while away, the next one. */
  get visit(): Visit { return this.moment.visit }
  /** Seconds until the phase changes. */
  get left(): number { return this.moment.left }
  /** Whether customers are served right now. */
  get trading(): boolean { return this.moment.phase === 'trading' }

  /** What cannot be walked through now. The same list until something moves; `onEvent` tells when they stand. */
  get colliders(): readonly PolyCollider[] { return this.solid }

  /** Where the walker is offered a trade. Empty unless the caravan stands. */
  get interactions(): readonly InteractionPoint[] {
    const t = this.trading ? this.train?.it.teams[0] : undefined
    if (!t) return []
    return [{ zoneId: CARAVAN_ZONE, label: `Trade: ${this.visit.house}`, ...this.customer(t), range: 2.3 }]
  }
  private customer(t: TeamPose): { x: number; z: number } {
    return placed(t.wagon, this.inner * 1.5, WAGON.back - 1.5)
  }

  /** Once a frame. `player`: where they are, so that the merchant looks up and serves them. */
  update(dt: number, player?: { readonly x: number; readonly z: number }): void {
    if (this.disposed || !(dt >= 0)) return
    const step = Math.min(dt, 0.1)
    this.time += step
    // the wagons roll by an even clock of their own that keeps up with the real one
    const real = this.now()
    const ahead = this.clock + dt * 1000
    this.clock = Math.abs(real - ahead) > 1500 ? real : ahead + (real - ahead) * Math.min(1, dt)
    const before = this.moment
    this.moment = caravanAt(this.faction, this.seed, this.clock, this.trip)
    this.build(false)
    const { phase, visit, since } = this.moment
    const here = this.train?.visit === visit.number && phase !== 'away'
    if (this.train) {
      const { it } = this.train
      it.group.visible = here
      if (here) {
        let s: number = this.stop, speed = 0
        if (phase === 'arriving') ({ at: s, speed } = tripAt(this.stop, since))
        else if (phase === 'leaving') {
          const t = tripAt(this.out, since)
          s = this.stop + t.at
          speed = t.speed
        }
        // (the tailgates are up again before the wagons move)
        it.update(step, s, speed, phase === 'trading' && this.moment.left > 1.6)
        this.walk(step, it, speed, phase, player)
      }
    }
    for (const w of this.walkers) w.person.root.visible = here && w.placed
    this.block(here)
    this.materials.update(step, this.time)
    this.party.update(step)
    this.cheer = Math.max(0, this.cheer - step)
    this.ui?.update(step)
    if (before.phase !== phase || before.visit.number !== visit.number) this.o.onEvent?.({ kind: phase, visit })
  }

  /** Builds the visit's caravan a few milliseconds a frame; it is usually done minutes before it is seen. */
  private build(all: boolean): void {
    const n = this.moment.visit.number
    if (this.train && this.train.visit !== n) {
      this.train.it.dispose()
      this.train = null
    }
    if (this.job && this.job.visit !== n) {
      this.job.steps.return(undefined as never)
      this.job = null
    }
    if (this.train) return
    this.job ??= {
      visit: n,
      steps: buildTrain({ visitor: this.visit.visitor, seed: this.visit.seed, wagons: this.wagons, low: this.low, materials: this.materials, route: this.route, ground: this.ground }),
    }
    const from = performance.now()
    while (all || performance.now() - from < SLICE) {
      const r = this.job.steps.next()
      if (!r.done) continue
      this.job = null
      r.value.group.visible = false
      this.train = { visit: n, it: r.value }
      this.group.add(r.value.group)
      void this.hire(n)
      return
    }
  }

  /** Builds what is still missing at once (behind a loading screen), and waits for the people. */
  async ready(): Promise<void> {
    if (this.disposed) return
    this.build(true)
    await this.hire(this.moment.visit.number)
    this.update(0)
  }

  /** Puts every shader through the graphics card's compiler before the first caravan is seen. */
  async warm(renderer: THREE.WebGLRenderer, camera: THREE.Camera, scene: THREE.Scene): Promise<void> {
    await this.ready()
    if (this.disposed) return
    const hidden: THREE.Object3D[] = []
    this.group.traverse((x) => { if (!x.visible) hidden.push(x) })
    for (const x of hidden) x.visible = true
    try {
      // (three.js gathers what it needs before it first waits: nothing is ever drawn in this state)
      const done = renderer.compileAsync(this.group, camera, scene)
      for (const x of hidden) x.visible = false
      await done
    } finally {
      for (const x of hidden) x.visible = false
      this.update(0)
    }
  }

  private hiring: Promise<void> = Promise.resolve()
  private hire(n: number): Promise<void> {
    if (this.hired === n) return this.hiring
    this.hired = n
    for (const w of this.walkers.splice(0)) w.person.dispose()
    const make = this.o.person === undefined ? robedTrader : this.o.person
    if (!make) return (this.hiring = Promise.resolve())
    const { visitor, seed } = this.visit
    const count = Math.min(this.wagons, Math.max(0, Math.floor(this.o.people ?? (this.low ? 1 : 2))))
    this.hiring = (async () => {
      for (let i = 0; i < count; i++) {
        const person = await make(visitor, (seed + i * 104729) >>> 0).catch(() => null)
        if (!person) return
        if (this.disposed || this.hired !== n) return person.dispose()
        person.root.visible = false
        this.group.add(person.root)
        this.walkers.push({ person, x: 0, z: 0, yaw: 0, speed: 0, placed: false })
      }
    })()
    return this.hiring
  }

  private walk(dt: number, it: CaravanTrain, speed: number, phase: CaravanPhase, player?: { readonly x: number; readonly z: number }): void {
    this.walkers.forEach((w, i) => {
      const t = it.teams[i]
      if (!t) return
      // beside the oxen's shoulders on the road; the merchant by the tailgate, the drover by the beasts' heads when they stand
      const post = phase === 'trading' && this.moment.left > 5
      const road = placed(t.pole, this.inner * 1.32, WAGON.ox + 0.1)
      const want = !post ? road : i === 0 ? placed(t.wagon, this.inner * 1.08, WAGON.back - 0.42) : placed(t.pole, this.inner * 1.2, WAGON.ox + 0.95)
      if (!w.placed) {
        w.placed = true
        w.x = want.x; w.z = want.z
        w.yaw = t.pole.yaw
      }
      const dx = want.x - w.x, dz = want.z - w.z, far = Math.hypot(dx, dz)
      const most = far > 4 ? 2.4 : Math.max(speed * 1.35, 1.25)
      const pace = Math.min(most, far * 2.4 + speed * 0.98)
      w.speed += Math.min(Math.abs(pace - w.speed), 2.6 * dt) * Math.sign(pace - w.speed)
      if (far < 0.05 && speed < 0.05) w.speed = 0
      const go = Math.min(far, w.speed * dt)
      if (far > 1e-4) { w.x += (dx / far) * go; w.z += (dz / far) * go }
      const customer = this.customer(t)
      let face = t.pole.yaw
      if (far > 0.35 && w.speed > 0.2 && speed < 0.3) face = Math.atan2(dx, dz)
      else if (post && i === 0) face = Math.atan2(customer.x - w.x, customer.z - w.z)
      else if (post) face = t.pole.yaw + this.inner * 1.1
      w.yaw += wrap(face - w.yaw) * (1 - Math.exp(-dt * 5))
      const { root } = w.person
      root.position.set(w.x, this.ground(w.x, w.z), w.z)
      root.rotation.y = w.yaw
      const off = player ? Math.hypot(player.x - w.x, player.z - w.z) : Infinity
      const look = off < 7 ? wrap(Math.atan2(player!.x - w.x, player!.z - w.z) - w.yaw) : 0
      const greets = i === 0 && post && (off < 3.4 || this.cheer > 0)
      w.person.update(dt, w.speed, Math.abs(look) < 1.7 ? look : 0, greets, (this.low ? 1 : 0) + (off < 9 || !player ? 0 : off < 22 ? 1 : 2))
    })
  }

  private solidKey = ''
  private block(here: boolean): void {
    const it = here ? this.train?.it : undefined
    const first = it?.teams[0]?.wagon
    const key = first ? `${this.moment.phase === 'trading'}|${first.x.toFixed(1)}|${first.z.toFixed(1)}|${this.walkers.length}` : ''
    if (key === this.solidKey) return
    this.solidKey = key
    this.solid = []
    if (!it) return
    const hull = (p: Pose, w: number, z0: number, z1: number, height: number): PolyCollider => ({
      kind: 'poly', height, points: ([[-w, z0], [w, z0], [w, z1], [-w, z1]] as const).map(([x, z]) => { const q = placed(p, x, z); return [q.x, q.z] as const }),
    })
    it.teams.forEach((t, i) => {
      const gate = this.trading ? 0.44 : 0
      this.solid.push(hull(t.wagon, 1.02, WAGON.back - gate, WAGON.front, 2.6), hull(t.pole, 0.9, 0.5, WAGON.nose - WAGON.base - 0.15, 1.5))
      if (i === 0 && this.trading && this.walkers.length) this.solid.push(hull({ ...placed(t.wagon, this.inner * 1.08, WAGON.back - 0.42), yaw: t.wagon.yaw }, 0.24, -0.24, 0.24, 1.8))
    })
  }

  // ---- trading ----

  private desk(): CaravanDesk | null {
    const held = this.o.host?.read()
    if (!held) return null
    return { wallet: held.wallet, caps: held.caps, trade: held.trade ?? newTrade(this.faction, this.seed), now: this.clock, visitor: this.trading ? this.visit.visitor : null }
  }
  /** The day's deals and what each costs right now. */
  deals(): DealOffer[] {
    return offersAt(this.desk()?.trade ?? newTrade(this.faction, this.seed), this.clock, this.trading ? this.visit.visitor : null)
  }
  /** What `essence` costs in gold right now; null for an amount that cannot be weighed out. */
  quote(essence: number): ExchangeQuote | null {
    return exchangeQuote(this.desk()?.trade ?? newTrade(this.faction, this.seed), essence, this.clock, this.trading ? this.visit.visitor : null)
  }
  buy(dealId: string, expect?: number): CaravanResult {
    return this.strike((d) => buyDeal(d, dealId, expect))
  }
  exchange(essence: number, expect?: number): CaravanResult {
    return this.strike((d) => exchangeGold(d, essence, expect))
  }
  private strike(how: (d: CaravanDesk) => CaravanResult): CaravanResult {
    const desk = this.disposed ? null : this.desk()
    if (!desk || !this.trading) return { ok: false, error: { reason: 'no-caravan' } }
    const r = how(desk)
    if (!r.ok) return r
    if (!this.o.host!.commit({ wallet: r.wallet, trade: r.trade }, r.receipt)) return { ok: false, error: { reason: 'not-stored' } }
    this.celebrate()
    this.o.onEvent?.({ kind: 'sold', receipt: r.receipt })
    return r
  }

  /** Coins over the tailgate, motes, the lamps flare up and the merchant opens a hand. */
  celebrate(): void {
    const t = this.train?.it.teams[0]
    if (!t || this.phase === 'away') return
    const at = placed(t.wagon, 0, WAGON.back - 0.3), to = this.customer(t)
    const y = this.ground(at.x, at.z)
    this.party.start(this.at.set(at.x, y + WAGON.floor + 0.08, at.z), Math.atan2(to.x - at.x, to.z - at.z), y, CARAVAN_THEMES[this.visit.visitor].glow)
    this.materials.flare = 1
    this.cheer = 2.6
  }

  /** Opens the trading screen for the caravan's own zone. False: not this zone, or nobody is trading. */
  interact(zoneId: string): boolean {
    if (zoneId !== CARAVAN_ZONE || this.disposed || !this.trading || !this.o.host || this.o.ui === null) return false
    this.ui ??= new CaravanUI({
      view: () => {
        const held = this.o.host!.read()
        const { visitor, house } = this.visit
        return {
          house, visitor, now: this.clock, gold: held.wallet.gold, essence: held.wallet.essence, offers: this.deals(),
          leaves: this.trading ? this.moment.left : null,
          rate: this.rate(held.trade?.weighed[String(dayOf(this.clock))] ?? 0),
          rates: priceHistory(this.faction, this.seed, 'essence', this.clock),
          trend: (g: GoodId) => priceTrend(this.faction, this.seed, g, this.clock),
        }
      },
      quote: (n) => this.quote(n),
      buy: (id, expect) => this.buy(id, expect),
      exchange: (n, expect) => this.exchange(n, expect),
    }, this.o.ui ?? document.body, this.o.reducedMotion ?? false)
    this.ui.open()
    return true
  }
  private rate(taken: number): number {
    return essenceRate(this.faction, this.seed, this.clock, taken, this.trading ? this.visit.visitor : null)
  }

  /** 1 by day, 0 at night: the lamps are lit. */
  setDaylight(day: number): void {
    this.materials.setDaylight(day)
  }

  info(): { phase: CaravanPhase; visitor: FactionId; left: number; built: boolean; people: number; meshes: number; triangles: number; dealsChangeIn: number } {
    let meshes = 0, triangles = 0
    this.train?.it.group.traverse((x) => {
      const m = x as THREE.InstancedMesh
      if (!m.isMesh) return
      meshes++
      triangles += ((m.geometry.index?.count ?? 0) / 3) * (m.isInstancedMesh ? m.count : 1)
    })
    return { phase: this.phase, visitor: this.visit.visitor, left: this.left, built: !!this.train, people: this.walkers.length, meshes, triangles, dealsChangeIn: (DAY - (this.clock % DAY)) / 1000 }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.hired = -1
    this.job?.steps.return(undefined as never)
    this.job = null
    this.train?.it.dispose()
    this.train = null
    for (const w of this.walkers.splice(0)) w.person.dispose()
    this.solid = []
    this.party.dispose()
    this.materials.dispose()
    this.ui?.dispose()
    this.ui = null
    this.group.removeFromParent()
    this.group.clear()
  }
}

export function createCaravanSystem(options: CaravanOptions): MerchantCaravanSystem {
  return new MerchantCaravanSystem(options)
}
