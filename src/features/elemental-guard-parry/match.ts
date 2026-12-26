// A one-on-one match (Duel, Trial, Trial 2) through the game's hooks: whose guard was struck, how well it was timed, and
// how long whoever struck into it stands open. The game staggers a parried fist itself; a parried shot let its thrower
// off, and that is the one thing changed here (`shotStagger`), through the hook that holds a foe still.
import { toFaction, type FactionId } from '../../bases/core/index.ts'
import type { ElementId } from '../../game/elements.ts'
import { surfaceAt } from '../../game/terrain.ts'
import type { FeatureContext } from '../types.ts'
import type { Show } from './show.ts'
import { BLOCK, COUNTER, IDLE, metIn, shotStagger, type Grade, type Met, type Tally } from './rules.ts'

interface Side { id: number; x: number; z: number; hp: number; alive: boolean }
interface DuelInfo { active: boolean; phase?: string; player?: Side; foe?: Side }
interface Unit { y: number; stunT: number; downT: number }
interface Pair { me?: { guard?: boolean } | null; foe?: { guard?: boolean } | null }

const DUELS: ReadonlySet<string> = new Set(['duel', 'trial', 'trial2'])
const PHASES: ReadonlySet<string> = new Set(['intro', 'play', 'ending'])
export const matchOn = (ctx: FeatureContext): boolean => DUELS.has(ctx.mode) && PHASES.has(ctx.phase)

export class MatchGuards {
  private readonly ctx: FeatureContext
  private readonly show: Show
  private readonly me: Side
  private readonly foe: Side
  private readonly theirs: FactionId
  private readonly mySpot = { x: 0, y: 0, z: 0 }
  private readonly foeSpot = { x: 0, y: 0, z: 0 }
  private readonly was: Tally
  private perfectAt: number
  /** the window that is open on the foe: seconds it opened with (0: none), and those it has left */
  private window = 0
  private left = 0
  private sinceGiven = 99
  private idle = 0
  /** the match was looked at in the frame before this one */
  private near = false

  private constructor(ctx: FeatureContext, show: Show, me: Side, foe: Side) {
    this.ctx = ctx
    this.show = show
    this.me = me
    this.foe = foe
    this.theirs = toFaction(ctx.hook<{ id: number; f: ElementId }[]>('fighterSpots').find((f) => f.id === foe.id)?.f ?? ctx.element)
    this.was = this.tally(this.struck(), this.auto())
    this.perfectAt = this.perfects(-1).at
  }

  /** The match that is on, or null while it is still being set up. */
  static find(ctx: FeatureContext, show: () => Show): MatchGuards | null {
    if (!matchOn(ctx)) return null
    const d = ctx.hook<DuelInfo>('duelInfo')
    return d.active && d.player && d.foe ? new MatchGuards(ctx, show(), d.player, d.foe) : null
  }

  /** Once a frame. False: this match is over, or another one has begun. */
  update(dt: number): boolean {
    const { ctx, show } = this
    if (!matchOn(ctx)) return false
    if (ctx.paused) return true
    show.looks.step(dt)
    this.sinceGiven += dt
    const struck = this.struck()
    const auto = this.auto()
    const quiet = struck === this.was.struck && auto === this.was.auto && this.window <= 0 && !show.looks.live
    // (the match's own report is a dozen numbers made anew at each look: only for somebody to see)
    const near = this.near
    this.near = !quiet
    if (quiet && (this.idle += dt) < IDLE) return true
    this.idle = 0
    const d = ctx.hook<DuelInfo>('duelInfo')
    const { player: me, foe } = d
    if (!d.active || me?.id !== this.me.id || foe?.id !== this.foe.id) return false
    // (what they lost while nobody looked was no answer to this parry)
    const dealt = near ? this.foe.hp - foe.hp : 0
    Object.assign(this.me, me)
    Object.assign(this.foe, foe)
    this.stand(this.mySpot, me)
    this.stand(this.foeSpot, foe)

    if (struck !== this.was.struck || auto !== this.was.auto) {
      const met = this.look(struck, auto)
      // (nothing is given before the count, between two rounds or to somebody who has fallen)
      if (met.mine !== null) this.caught(met.mine, d.phase === 'fight' && me.alive && foe.alive)
      if (met.theirs !== null) show.met(this.theirs, met.theirs, this.lifted(this.foeSpot, foe.id), this.mySpot)
    }
    if (this.window > 0) this.open(dealt, dt)
    return true
  }

  /** The player's guard was struck. */
  private caught(grade: Grade, fighting: boolean): void {
    const { ctx, show, foe } = this
    show.met(toFaction(ctx.element), grade, this.lifted(this.mySpot, this.me.id), this.foeSpot)
    if (grade === BLOCK || !fighting) return
    const u = this.unit(foe.id)
    if (!u || u.downT >= 0) return
    const give = shotStagger(grade, u.stunT, this.sinceGiven)
    if (give > 0) {
      ctx.hook('stillFoes', give - COUNTER.tail)
      this.sinceGiven = 0
    } else if (u.stunT < COUNTER.open) return
    this.window = this.left = Math.max(give, u.stunT)
  }

  private open(dealt: number, dt: number): void {
    const { show, foe, foeSpot, mySpot } = this
    const u = this.unit(foe.id)
    if (!u || !foe.alive || u.downT >= 0 || u.stunT <= 0) {
      this.window = 0
      return
    }
    const mine = toFaction(this.ctx.element)
    // (`stillFoes` counts in a way of its own, so the ring keeps its own time and only the end is the game's)
    this.left = Math.max(this.left - dt, 0.02)
    this.lifted(foeSpot, foe.id, u)
    if (dealt <= COUNTER.blow) return show.looks.ring(mine, foeSpot, this.left / this.window)
    // taken: the ring bursts
    this.window = 0
    show.counter(mine, foeSpot, mySpot)
  }

  private look(struck: number, auto: number): Met {
    const { ctx, was } = this
    const now = this.tally(struck, auto)
    const p = this.perfects(this.perfectAt)
    this.perfectAt = p.at
    let met = metIn(was, now, p.mine, p.theirs)
    if (ctx.mode === 'trial2' && met.mine !== null) {
      // (that mode does not count the foe's guard apart: it is whoever holds one)
      const two = ctx.hook<Pair>('trial2Info')
      if (two.foe?.guard && !two.me?.guard) met = { mine: null, theirs: met.mine }
    }
    Object.assign(was, now)
    return met
  }

  private struck(): number {
    return this.ctx.hook<{ made: { struck: number } }>('guardInfo').made.struck
  }

  /** blows that Auto block took for the player: no wall stands for those */
  private auto(): number {
    return this.ctx.hook<{ blocked: number }>('autoBlock').blocked
  }

  private tally(struck: number, auto: number): Tally {
    const bots = this.ctx.hook<{ blocks: number; parries: number }>('botSkill')
    // (counted whether or not anything is to be heard)
    const parried = this.ctx.hook<{ sounds: Record<string, number> }>('mixInfo').sounds['hit:parried/me'] ?? 0
    return { struck, parried, botBlocks: bots.blocks, botParries: bots.parries, auto }
  }

  /** Perfect parries since `after`, by whom. */
  private perfects(after: number): { at: number; mine: boolean; theirs: boolean } {
    const out = { at: after, mine: false, theirs: false }
    for (const e of this.ctx.hook<{ last: { t: number; kind: string; by: number }[] }>('fightInfo').last) {
      if (e.kind !== 'perfect-parry' || e.t <= after) continue
      out.at = Math.max(out.at, e.t)
      if (e.by === this.me.id) out.mine = true
      else out.theirs = true
    }
    return out
  }

  private unit(id: number): Unit | null {
    return this.ctx.hook<Unit | null>('unit', id)
  }

  private stand(at: { x: number; y: number; z: number }, s: Side): void {
    at.x = s.x
    at.z = s.z
    at.y = surfaceAt(s.x, s.z)
  }

  /** ... and as high as they are off the ground now. */
  private lifted(at: { x: number; y: number; z: number }, id: number, u = this.unit(id)): { x: number; y: number; z: number } {
    at.y = surfaceAt(at.x, at.z) + (u?.y ?? 0)
    return at
  }
}
