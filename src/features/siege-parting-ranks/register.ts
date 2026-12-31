// The ranks open for the hero: attacking a base (War Gate, Attack) the player's own soldiers step out of the way the player
// looks, and close up again behind them and before the enemy. Nothing on the page and nothing to press. README.md.
//
// Only where a soldier is drawn changes. The siege's own rules never see it: whoever is moved is put back before each of its
// steps, and the squads' soldiers are moved in the pictures' list alone.
import { Stage3, type Figure, type Followers, type SiegeMatch } from '../../bases/integration/stage3/index.ts'
import type { FeaturePlugin } from '../types.ts'
import { IO, Parting, Solids } from './rules.ts'

/** What is read of a siege (private there). */
type Stage = Pick<Stage3, 'match' | 'solidsKey' | 'circles'> & { followers: Followers[]; figure(f: Figure, dt: number): void }
/** The grand army draws what its men carry at the end of its own step. */
type Kitted = Followers & { afterStep?: (() => void) | null }

/** Those who only march along: crews at their engines and wagons keep their places. */
const RANKS = new Set(['large-attack-armies', 'astra-siege-grand-army-tactics'])
/** The squad's name of the field's own ranks, who are handed over only while they are drawn (`Living.enlist`). */
const FIELD = 'ranks'
/** Their keys are the grand army's over again. */
const APART = 1_000_000

export class Opening {
  readonly parting = new Parting()
  readonly match: SiegeMatch
  private readonly stage: Stage
  /** the followers who make way; how each of theirs stands by the rules */
  private readonly ranks: readonly Kitted[]
  private readonly moved: Figure[] = []
  private readonly was = new Float64Array(4 * 512)
  private readonly kits: (() => void)[] = []
  private stepping = false
  private due = 0
  private tick = 0
  private solidsKey = NaN
  /** m, squared, to the nearest enemy of the field's own ranks in the last pictures */
  private rankFoe = 900
  private readonly late = (): void => void this.due++
  private readonly undo: () => void

  constructor(stage: Stage) {
    this.stage = stage
    const m = (this.match = stage.match)
    this.ranks = stage.followers.filter((f) => RANKS.has(String(f.info?.().id)))
    const own = m.figures
    const mine = (): readonly Figure[] => {
      const all = own.call(m)
      if (this.stepping) return all
      const { io } = this.parting
      for (let i = 0; i < all.length; i++) {
        const f = all[i]
        if (!f.soldier || f.side !== 'attacker') continue
        this.read(f)
        if (this.parting.show(f.key, f.alive)) this.write(f, io)
      }
      return all
    }
    m.figures = mine
    // (on the siege itself, so before whatever else is told of a soldier: who steps aside walks and does not stand easy)
    const draw = (stage.figure = (f, dt) => {
      if (f.squad === FIELD) this.field(f, dt)
      ;(Stage3.prototype as unknown as Stage).figure.call(stage, f, dt)
    })
    this.undo = () => {
      if (m.figures === mine) m.figures = own
      if (stage.figure === draw) delete (stage as Partial<Stage>).figure
    }
  }

  private read(f: Figure): void {
    const { io } = this.parting
    io[IO.x] = f.x
    io[IO.z] = f.z
    io[IO.yaw] = f.yaw
    io[IO.pace] = f.pace
  }

  private write(f: Figure, from: Float64Array, at = 0): void {
    f.x = from[at]
    f.z = from[at + 1]
    f.yaw = from[at + 2]
    f.pace = from[at + 3]
  }

  /** One of the field's own ranks, placed anew for each picture; whoever draws their shadow reads the place after this. */
  private field(f: Figure, dt: number): void {
    const { parting: p, match: m } = this
    if (m.phase !== 'stage1_outer_siege' || m.result || !f.alive) return
    if (f.side === 'defender') {
      const dx = f.x - p.hero[0]
      const dz = f.z - p.hero[1]
      const d = dx * dx + dz * dz
      if (d < this.rankFoe) this.rankFoe = d
      return
    }
    this.read(f)
    p.step(f.key + APART, dt)
    this.read(f)
    if (p.show(f.key + APART, true)) this.write(f, p.io)
  }

  /** Before the siege's own step: everybody back where they stand by its rules. */
  before(): void {
    this.back()
    this.stepping = true
    for (const r of this.ranks) {
      if (!r.afterStep || r.afterStep === this.late) continue
      this.kits.push(r.afterStep)
      r.afterStep = this.late
    }
  }

  private back(): void {
    const { moved, was } = this
    for (let i = 0; i < moved.length; i++) this.write(moved[i], was, i * 4)
    moved.length = 0
  }

  after(dt: number, looks: number): void {
    this.stepping = false
    const { parting: p, match: m, moved, was } = this
    const { io, hero } = p
    const h = m.hero
    const outer = m.phase === 'stage1_outer_siege' && !m.result
    if (h) {
      const x = h.x - hero[0]
      const z = h.z - hero[1]
      const v = dt > 0 ? Math.sqrt(x * x + z * z) / dt : 0
      // (put somewhere else is no pace)
      if (v < 20) hero[2] += (v - hero[2]) * Math.min(1, 8 * dt)
      hero[0] = h.x
      hero[1] = h.z
    }
    hero[3] = looks
    if (this.tick++ % 8 === 0) this.scan()
    p.lay(outer && !!h?.up, dt)
    if (outer) {
      for (const b of m.bands.values()) {
        if (b.q.side !== 'attack') continue
        for (const s of b.q.members) {
          io[IO.x] = s.x
          io[IO.z] = s.z
          io[IO.yaw] = s.yaw
          io[IO.pace] = s.pace
          p.step(s.id, dt)
        }
      }
    }
    for (const r of this.ranks) {
      for (let i = 0; i < r.figures.length && moved.length < 512; i++) {
        const f = r.figures[i] as Figure
        this.read(f)
        if (f.alive && outer) p.step(f.key, dt)
        this.read(f)
        const at = moved.length * 4
        was[at] = io[0]
        was[at + 1] = io[1]
        was[at + 2] = io[2]
        was[at + 3] = io[3]
        if (!p.show(f.key, f.alive)) continue
        this.write(f, io)
        moved.push(f)
      }
    }
    this.arm()
    if (this.due) for (const kit of this.drawn) kit()
    this.due = 0
  }

  private readonly drawn: (() => void)[] = []

  /** What was held back while the siege took its step is given back. */
  private arm(): void {
    const { kits, drawn } = this
    drawn.length = 0
    let k = 0
    for (const r of this.ranks) if (r.afterStep === this.late) drawn.push((r.afterStep = kits[k++]))
    kits.length = 0
  }

  /** The nearest enemy on the ground, and what is solid. */
  private scan(): void {
    const { match: m, parting: p, stage } = this
    const h = m.hero
    if (!h) return
    let best = this.rankFoe
    this.rankFoe = 900
    const near = (x: number, z: number): void => {
      const dx = x - h.x
      const dz = z - h.z
      best = Math.min(best, dx * dx + dz * dz)
    }
    for (const b of m.bands.values()) if (b.q.side === 'defend' && !b.onWall) for (const s of b.q.members) near(s.x, s.z)
    for (const f of stage.followers) for (const q of f.figures) if (q.side === 'defender' && q.alive && q.lift < 1) near(q.x, q.z)
    for (const c of m.champions) if (c.side === 'defender' && c.up) near(c.x, c.z)
    p.hero[4] = Math.sqrt(best)
    if (stage.solidsKey === this.solidsKey) return
    this.solidsKey = stage.solidsKey
    const { bounds, wall } = m.ground.field
    p.solids = new Solids(bounds.minZ, wall.faceZ, stage.circles())
  }

  dispose(): void {
    this.stepping = false
    this.back()
    this.arm()
    this.undo()
  }
}

/** Puts `make`'s answer in the place of `of[name]`; the function it returns puts the old one back. */
function take<T extends object, K extends keyof T>(of: T, name: K, make: (was: T[K]) => T[K]): () => void {
  const was = of[name]
  const mine = (of[name] = make(was))
  return () => {
    if (of[name] === mine) of[name] = was
  }
}

let now: { stage: Stage3; opening: Opening } | null = null
/** For the checks: how the ranks stand in the siege being fought. */
export const openingNow = (): Opening | null => now?.opening ?? null

const plugin: FeaturePlugin = {
  id: 'siege-parting-ranks',
  label: 'Ranks that make way',
  modes: ['siege'],

  mount(ctx) {
    let live = true
    const end = (): void => {
      now?.opening.dispose()
      now = null
    }
    const undo = [
      take(Stage3.prototype, 'init', (own) => function (this: Stage3) {
        end()
        own.call(this)
        if (live && this.side === 'attacker') now = { stage: this, opening: new Opening(this as unknown as Stage) }
      }),
      take(Stage3.prototype, 'update', (own) => function (this: Stage3, dt) {
        const at = now?.stage === this ? now.opening : null
        if (!at) return own.call(this, dt)
        at.before()
        try {
          own.call(this, dt)
        } finally {
          const e = ctx.camera.matrixWorld.elements
          at.after(dt, Math.atan2(-e[8], -e[10]))
        }
      }),
      take(Stage3.prototype, 'dispose', (own) => function (this: Stage3) {
        if (now?.stage === this) end()
        own.call(this)
      }),
    ]
    return () => {
      live = false
      end()
      for (const f of undo.reverse()) f()
    }
  },
}

export default plugin
