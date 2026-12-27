// The player's guard as the match's runner passes it by, once a tick: gives each press its faction's timing, and reads how a
// press was timed once its blow has come. Nothing is made in a tick.
import { toFaction, type FactionId } from '../../bases/core/index.ts'
import type { ElementId } from '../../game/elements.ts'
import { EDGES, READ, TRIAL2, gradeOf, keepOpen, openGuard, perfectOf, windowOf, type Grade, type Guard, type Reading } from './timing.ts'

/** What is read of the player's fighter: the game's own object. */
export interface Me {
  readonly alive: boolean
  readonly faction: ElementId
  readonly x: number
  readonly z: number
  readonly mv: { readonly y: number }
  readonly grd: Guard & { readonly perfect: boolean }
  /** counters: blows parried, blows a guard took, blows that went in, and the side the last of those came from */
  readonly parries: number
  readonly guardHits: number
  readonly hitsN: number
  readonly hitSideV: string
}

/** Trial 2's own guard: seconds it has been up (-1: down), whether it parries now, seconds since it was let down. */
export interface OwnGuard { readonly guard: number; crisp: boolean; readonly lowered: number }

/** What is read of the runner; the player is the first of its sides. `open`: null in Trial 2 only. */
export interface Runner {
  readonly open: unknown
  readonly input: { readonly blocking: boolean }
  readonly sides: readonly { readonly f: { readonly body: { readonly el?: ElementId }; readonly state: OwnGuard } }[]
}

const LONG = 99

export class GuardWatch {
  me: Me | null = null
  faction: FactionId = 'stone'
  readonly read: Reading = { n: 0, grade: 'parry', lead: 0, window: 0, perfect: 0 }
  /** what was read so far, for checks */
  readonly made: Record<Grade, number> = { perfect: 0, parry: 0, early: 0, late: 0 }
  /** seconds of the page's time since the last tick: a gap means that what has been counted meanwhile is old */
  idle = 0
  private parries = 0
  private guardHits = 0
  private hits = 0
  /** the press under way: its age when last looked at, and its window */
  private since = LONG
  private window = 0
  private perfect = 0
  private kept = false
  private down = false
  /** seconds since a blow came in from the front with no guard up */
  private unmet = LONG
  /** Trial 2: this press parries until its guard is this old (s) */
  private until = -1

  reset(): void {
    this.me = null
    this.since = this.unmet = LONG
    this.until = -1
    this.kept = this.down = false
  }

  /** Before the runner's tick: what became of the last one. */
  before(r: Runner, me: Me, live: boolean, dt: number): void {
    if (this.me !== me || this.idle > 0.3) {
      this.reset()
      this.me = me
      this.count(me)
      this.down = r.input.blocking
    }
    this.idle = 0
    const { grd } = me
    const own = r.open ? null : r.sides[0].f.state
    const f = (this.faction = toFaction(r.sides[0].f.body.el ?? me.faction))
    const age = own ? (own.guard < 0 ? LONG : own.guard) : grd.sincePress
    if (!own && age < this.since) {
      // a fresh press
      openGuard(grd, EDGES[f])
      this.window = grd.window
      this.perfect = grd.perfectLen
      this.kept = false
    }
    this.since = age

    this.unmet += dt
    const up = own ? own.guard >= 0 : grd.holding
    if (live && me.alive) {
      if (me.parries > this.parries) {
        this.tell(gradeOf(true, own ? false : grd.perfect, age, this.window), age)
        if (!this.kept && EDGES[f].after > 0) {
          this.kept = true
          if (!own) keepOpen(grd, EDGES[f])
          else if (up) this.until = age + EDGES[f].after
        }
      } else if (me.guardHits > this.guardHits) {
        // (with no guard up it was Auto block that took it)
        if (up) this.tell(gradeOf(false, false, age, this.window), age)
        else this.unmet = 0
      }
      if (me.hitsN > this.hits && !up && me.hitSideV === 'front') this.unmet = 0
      const { blocking } = r.input
      if (blocking && !this.down && this.unmet <= READ.late) {
        // (this press meets nothing more: it is shown against the window it would have had)
        this.window = windowOf(f, !!own)
        this.perfect = perfectOf(f, !!own)
        this.tell('late', -this.unmet)
        this.unmet = LONG
      }
      this.down = blocking
    }
    this.count(me)
  }

  /** After it: Trial 2's guard lies in the runner, and has just had its tick. */
  after(r: Runner): void {
    if (r.open) return
    const s = r.sides[0].f.state
    if (s.guard < 0) {
      this.until = -1
      return
    }
    const f = this.faction
    if (this.since === LONG || s.guard < this.since) {
      // a fresh press
      if (EDGES[f].forgiven && s.lowered >= TRIAL2.again) s.crisp = true
      this.window = windowOf(f, true)
      this.perfect = 0
      this.until = s.crisp ? this.window : -1
      this.kept = false
      this.since = s.guard
    }
    if (s.guard <= this.until) s.crisp = true
  }

  private count(me: Me): void {
    this.parries = me.parries
    this.guardHits = me.guardHits
    this.hits = me.hitsN
  }

  private tell(grade: Grade | null, lead: number): void {
    if (!grade) return
    const { read } = this
    read.n++
    read.grade = grade
    read.lead = lead
    // (against an element that has the edge on yours the game's window is a little shorter: what was not parried was outside it)
    read.window = grade === 'early' ? Math.min(this.window, lead) : this.window
    read.perfect = Math.min(this.perfect, read.window)
    this.made[grade]++
  }
}
