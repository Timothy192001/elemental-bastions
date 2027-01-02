// One siege's rams against the garrison outside its wall (pure: no page, no Three). The ram train of `siege-ram-catapult`
// is found among the siege's followers, by its shape alone; without it this does nothing. README.md.
import { FACE } from '../../bases/integration/stage3/ground.ts'
import type { Figure, Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { isFit, type MarchOptions } from '../../bases/siege/squads/index.ts'
import { SALLY, goesFor, inWay, paceWith, placeAt, tooFar } from './rules.ts'

type Band = SiegeMatch['bands'] extends Map<string, infer B> ? B : never
type Squad = Band['q']

/** What is used of an engine of the ram train (its `Engine`). */
export interface RamLike {
  readonly kind: string
  state: string
  x: number
  z: number
  yaw: number
  rolled: number
}
/** What is used of the ram train (its `SiegeTrain`): the same siege, and its engines, rams and trebuchets. */
export interface TrainLike {
  readonly match: SiegeMatch
  readonly engines: readonly RamLike[]
}

export function isTrain(f: unknown, m: SiegeMatch): f is TrainLike {
  const t = f as Partial<TrainLike> | null
  return !!t && typeof t === 'object' && t.match === m && Array.isArray(t.engines)
}

const standing = (e: RamLike): boolean => e.state === 'rolling' || e.state === 'working'

/** A squad sent at a ram. Made once, used again. */
interface Job {
  band: Band | null
  ram: RamLike | null
  slot: number
  /** where it set out from */
  hx: number
  hz: number
  /** its own route, one place long, written in place; what it walked before, given back when it is let go */
  readonly route: [{ x: number; z: number }]
  readonly opts: MarchOptions
  saved: Squad['route'] | null
  savedYaw: number | null
  savedShape: Squad['shape']
}

const NO_FIGURES: readonly Figure[] = []

export class RamSally implements Followers {
  readonly match: SiegeMatch
  readonly figures = NO_FIGURES
  /** Squads go for rams only in the player's own attack: the player's own guard in a defence is theirs to order. */
  readonly sallies: boolean
  train: TrainLike | null = null
  say: (text: string) => void = () => {}
  /** squads sent out at rams, and the seconds rams stood held in the road */
  sent = 0
  held = 0
  private readonly rams: RamLike[] = []
  private readonly pace: number[] = []
  private readonly last: number[] = []
  private readonly inWayOf: number[] = []
  private readonly jobs: Job[] = []
  /** squads their own commander took back, and until when they are left alone */
  private readonly resting = new Map<string, number>()
  private clock = 0
  private wait = 0
  private told = false
  // (the look's walk over the bands, bound once: no closure is made in a tick)
  private lookRam: RamLike | null = null
  private lookIndex = 0
  private readonly countBand = (b: Band): void => this.count(b)
  private readonly offerBand = (b: Band): void => this.offer(b)

  constructor(m: SiegeMatch) {
    this.match = m
    this.sallies = m.o.player === 'attacker'
    for (let i = 0; i < SALLY.jobs; i++) {
      this.jobs.push({ band: null, ram: null, slot: 0, hx: 0, hz: 0, route: [{ x: 0, z: 0 }], opts: { yaw: 0, shape: 'line' }, saved: null, savedYaw: null, savedShape: 'line' })
    }
  }

  /** The siege's followers are all made: find the ram train among them. */
  link(followers: readonly unknown[]): void {
    for (const f of followers) if (f !== this && isTrain(f, this.match)) this.train = f
  }

  /** Every tick, with the other followers: the rams' pace (whatever their train did since the last). */
  step(dt: number): void {
    const m = this.match
    if (!(dt > 0) || !this.train || m.stage !== 'outer' || m.result) return
    this.clock += dt
    this.keepPace(dt)
  }

  /**
   * After the stage's whole tick, so after every other follower: who stands in the rams' way, and who goes for them. The
   * field army and the outposts give their squads their own orders in their steps; a ram ahead of the army comes first.
   */
  settle(dt: number): void {
    const m = this.match
    if (!(dt > 0) || !this.train) return
    if (m.stage !== 'outer' || m.result) {
      if (this.busy()) this.letAllGo()
      return
    }
    if ((this.wait -= dt) > 0) return
    this.wait = SALLY.look
    this.findRams()
    this.weigh()
    if (this.sallies) this.send()
  }

  /** Every tick: a ram with soldiers in its way rolls slower, or not at all. Its train has rolled it on since the last. */
  private keepPace(dt: number): void {
    for (let i = 0; i < this.rams.length; i++) {
      const e = this.rams[i]
      if (e.state !== 'rolling') {
        this.last[i] = -1
        continue
      }
      const was = this.last[i]
      if (was >= 0 && this.pace[i] < 1) {
        const moved = e.rolled - was
        if (moved > 0) e.rolled = was + moved * this.pace[i]
        if (this.pace[i] === 0) this.held += dt
      }
      this.last[i] = e.rolled
    }
  }

  /** The rams of the train, as it brings them in waves. */
  private findRams(): void {
    const list = this.train!.engines
    for (let i = 0; i < list.length; i++) {
      const e = list[i]
      if (e.kind !== 'ram' || this.rams.indexOf(e) >= 0) continue
      this.rams.push(e)
      this.pace.push(1)
      this.last.push(-1)
      this.inWayOf.push(0)
    }
  }

  /** Who stands in each ram's way now. */
  private weigh(): void {
    for (let i = 0; i < this.rams.length; i++) {
      const e = this.rams[i]
      this.inWayOf[i] = 0
      if (e.state === 'rolling') {
        this.lookRam = e
        this.lookIndex = i
        this.match.bands.forEach(this.countBand)
      }
      const pace = paceWith(this.inWayOf[i])
      if (pace === 0 && this.pace[i] !== 0 && !this.told) {
        this.told = true
        this.say(this.sallies ? 'Their garrison blocks the ram! Clear the road for it.' : 'Your guard has stopped their ram on the road!')
      }
      this.pace[i] = pace
    }
    this.lookRam = null
  }

  private count(b: Band): void {
    const e = this.lookRam!
    if (b.q.side !== 'defend' || b.onWall) return
    const men = b.q.members
    for (let k = 0; k < men.length; k++) {
      const s = men[k]
      if (isFit(s) && inWay(e.x, e.z, e.yaw, s.x, s.z)) this.inWayOf[this.lookIndex]++
    }
  }

  // ---- squads sent out (the player's attack only) ----

  /** An attacker or their hero within reach of the squad's middle: a fight it is in already. */
  private inContact(b: Band): boolean {
    const p = b.proxy
    const r = SALLY.contact * SALLY.contact
    const h = this.match.hero
    if (h?.up) {
      const dx = h.x - p.x
      const dz = h.z - p.z
      if (dx * dx + dz * dz < r) return true
    }
    const list = this.match.scene.squads
    for (let i = 0; i < list.length; i++) {
      const q = list[i]
      const dx = q.x - p.x
      const dz = q.z - p.z
      if (dx * dx + dz * dz < r) return true
    }
    return false
  }

  private busy(): boolean {
    for (let i = 0; i < this.jobs.length; i++) if (this.jobs[i].band) return true
    return false
  }

  private send(): void {
    // who is let go: the ram is down, too far, the squad is gone or its own commander gave it another order
    for (let i = 0; i < this.jobs.length; i++) {
      const j = this.jobs[i]
      const b = j.band
      if (!b) continue
      const e = j.ram!
      if (this.inContact(b)) {
        // the escort is on them: back to their own commander's orders (it goes for whoever is near), and they fight
        this.resting.set(b.id, this.clock + SALLY.rest)
        this.free(j, true)
      } else if (!standing(e) || !b.q.members.length || b.q.broken || tooFar(j.hx, j.hz, e.x, e.z)) this.free(j, true)
    }
    // who goes: for each ram still standing, the nearest squads outside the wall, up to `per`
    for (let i = 0; i < this.rams.length; i++) {
      const e = this.rams[i]
      if (!standing(e)) continue
      while (this.on(e) < SALLY.per) {
        this.lookRam = e
        this.pick = null
        this.pickD = Infinity
        this.match.bands.forEach(this.offerBand)
        if (!this.pick || !this.take(this.pick, e)) break
      }
    }
    this.lookRam = null
    this.pick = null
    // where those who go stand, as the ram moves
    for (let i = 0; i < this.jobs.length; i++) {
      const j = this.jobs[i]
      if (j.band) this.lead(j)
    }
  }

  private pick: Band | null = null
  private pickD = Infinity

  private offer(b: Band): void {
    const e = this.lookRam!
    const q = b.q
    if (q.side !== 'defend' || b.onWall || q.broken || q.members.length < SALLY.least) return
    const p = b.proxy
    // (the cheap tests first: this is asked of every squad, four times a second)
    if (!goesFor(p.x, p.z, e.x, e.z, e.state === 'rolling', FACE)) return
    const dx = e.x - p.x
    const dz = e.z - p.z
    const d = dx * dx + dz * dz
    if (d >= this.pickD || this.jobOf(b) >= 0 || (this.resting.get(b.id) ?? 0) > this.clock || this.inContact(b)) return
    this.pickD = d
    this.pick = b
  }

  private on(e: RamLike): number {
    let n = 0
    for (let i = 0; i < this.jobs.length; i++) if (this.jobs[i].ram === e && this.jobs[i].band) n++
    return n
  }

  private slotTaken(e: RamLike, slot: number): boolean {
    for (let i = 0; i < this.jobs.length; i++) if (this.jobs[i].band && this.jobs[i].ram === e && this.jobs[i].slot === slot) return true
    return false
  }

  private jobOf(b: Band): number {
    for (let i = 0; i < this.jobs.length; i++) if (this.jobs[i].band === b) return i
    return -1
  }

  private take(b: Band, e: RamLike): boolean {
    let j: Job | null = null
    for (let i = 0; i < this.jobs.length && !j; i++) if (!this.jobs[i].band) j = this.jobs[i]
    if (!j) return false
    // (the lowest place free by this ram: the first across its road, then its sides)
    let slot = 0
    while (this.slotTaken(e, slot)) slot++
    j.band = b
    j.ram = e
    j.slot = slot
    j.hx = b.proxy.x
    j.hz = b.proxy.z
    j.saved = b.q.route
    j.savedYaw = b.q.endYaw
    j.savedShape = b.q.shape
    j.route[0].x = j.route[0].z = Infinity
    this.sent++
    if (!this.told) {
      this.told = true
      this.say('Their garrison is going for your ram! Guard it.')
    }
    return true
  }

  /** Its place by the ram, written again only once the ram has moved on a little. */
  private lead(j: Job): void {
    const e = j.ram!
    const at = j.route[0]
    const x = at.x
    const z = at.z
    placeAt(e.x, e.z, e.yaw, e.state === 'rolling', j.slot, at)
    // (nobody walks into the wall)
    if (at.z > FACE - 1.2) at.z = FACE - 1.2
    const dx = at.x - x
    const dz = at.z - z
    if (dx * dx + dz * dz < SALLY.same * SALLY.same && j.band!.q.route === j.route) return
    // facing the ram: the first meets it head on, the others turn in on it
    j.opts.yaw = Math.atan2(e.x - at.x, e.z - at.z)
    j.opts.shape = 'line'
    this.match.army.march(j.band!.q, j.route, j.opts)
  }

  private free(j: Job, giveBack: boolean): void {
    const b = j.band!
    if (giveBack && b.q.route === j.route && j.saved && b.q.members.length) {
      this.match.army.march(b.q, j.saved, { yaw: j.savedYaw ?? undefined, shape: j.savedShape })
    }
    j.band = null
    j.ram = null
    j.saved = null
  }

  private letAllGo(): void {
    for (let i = 0; i < this.jobs.length; i++) if (this.jobs[i].band) this.free(this.jobs[i], false)
  }

  info(): Record<string, unknown> {
    const squads: string[] = []
    for (const j of this.jobs) if (j.band) squads.push(j.band.id)
    return {
      id: 'astra-siege-overhaul-finish-audit', linked: !!this.train, sallies: this.sallies, sent: this.sent, held: +this.held.toFixed(1), squads,
      rams: this.rams.map((e, i) => ({ state: e.state, x: +e.x.toFixed(1), z: +e.z.toFixed(1), inWay: this.inWayOf[i], pace: this.pace[i], on: this.on(e) })),
    }
  }
}
