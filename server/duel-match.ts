// Online 1v1: one match, start to finish. Pure: no sockets, no clock, no node.
//
// The fight itself is the game's own: `src/game/bending-sim.ts` (two fighters by the rules of Trial 2), `duel.ts` (the
// rounds) and, for a bot, `bending-ai.ts`. This file puts the players' wishes in, adds what that small sim leaves to
// the game (the boost, the flip and the ground pound), and writes down what happened. Nothing a page says is ever taken as a fact:
// a page can only wish, so a move without the stamina, a second flip or a run of 50 m/s simply do not happen.

import { BEND_KITS, BEND_ORDER, WALL_MOVES, isWet, kitFor, stancesOf, type BendMoveId } from '../src/game/bending-moves.ts'
import { BENDING, guarding } from '../src/game/bending.ts'
import { groundPound } from '../src/game/bending-world.ts'
import { FIGHT, askedMove } from '../src/game/bending-fight.ts'
import { SIM, newSim, newWish, simCtx, stepSim, type BendSim, type SimFighter, type SimWish } from '../src/game/bending-sim.ts'
import { newBendAi, stepBendAi, type AiSide, type AiView, type BendAi } from '../src/game/bending-ai.ts'
import { newDuel, stepDuel, timeLeft, type DuelState } from '../src/game/duel.ts'
import { KIT, canPound } from '../src/game/kit.ts'
import { MOVE, flipOf } from '../src/game/move.ts'
import type { Difficulty } from '../src/game/bot-skill.ts'
import { NET, type FighterSnap, type GuardResult, type InputFrame, type MatchPhase, type NetElement, type NetEvent, type NetRounds, type Seat, type SideStats, type SnapMsg } from '../src/net/protocol.ts'

export const DT = 1 / NET.tickHz

const RULES = {
  /** input frames kept waiting: one is played per tick, so a burst keeps its order; past this many they are run together */
  queue: 8,
  /** nothing heard for this long (s): the stick is let go */
  stale: 0.5,
  /** a Punch pressed a moment too early still comes out (s) */
  punch: 0.32,
  /** the second jump (a clean boost) and the third (the flip), against the first */
  boost: MOVE.doubleJumpSpeed / MOVE.jumpSpeed,
  flip: MOVE.flipSpeed / MOVE.jumpSpeed,
  /** rounds beyond the agreed ones that draws may add; then nobody wins */
  extra: 2,
} as const

/** The moves an element has on its buttons: only its own, as in the game. */
const MOVES: Record<NetElement, ReadonlySet<BendMoveId>> = {
  earth: new Set(BEND_KITS.earth.order), water: new Set(BEND_KITS.water.order), fire: new Set(BEND_KITS.fire.order), air: new Set(BEND_KITS.air.order),
}
/** ... and what a bot of that element fights with (the same lists as `bending-run.ts` FOE_MOVES, which needs a page). */
const BOT_MOVES: Record<NetElement, readonly BendMoveId[]> = {
  water: [...BEND_ORDER.filter(isWet), ...BEND_KITS.water.signatures, 'dodge', 'break-free'],
  earth: [...BEND_ORDER.filter((id) => !isWet(id)), ...BEND_KITS.earth.signatures, 'break-free'],
  fire: [...BEND_KITS.fire.order, 'break-free'],
  air: [...BEND_KITS.air.order, 'break-free'],
}

export interface MatchSide {
  el: NetElement
  /** set: an AI plays this side, this well */
  bot?: Difficulty
}

interface Player extends MatchSide {
  queue: InputFrame[]
  /** the last frame queued, and the last one played */
  seen: number
  ack: number
  held: InputFrame
  quiet: number
  punch: number
  /** in the air by their own jump; the boost is spent; the flip is spent; diving */
  leapt: boolean
  boosted: boolean
  flipped: boolean
  diving: boolean
  wish: SimWish
  ai: BendAi | null
  view: AiView | null
  stats: SideStats
}

const STILL: InputFrame = { s: 0, x: 0, z: 0, sp: false, g: false }
const newStats = (): SideStats => ({ damage: 0, thrown: 0, landed: 0, blocked: 0 })
const r2 = (v: number): number => Math.round(v * 100) / 100 || 0
const r3 = (v: number): number => Math.round(v * 1000) / 1000 || 0

export class DuelMatch {
  readonly duel: DuelState
  sim: BendSim
  /** set once: who won the match (2 = nobody) */
  winner: Seat | 2 | null = null
  /** what happened since the caller last emptied it */
  readonly events: NetEvent[] = []
  private readonly players: [Player, Player]
  private readonly seed: number
  private readonly most: number

  constructor(o: { sides: readonly [MatchSide, MatchSide]; rounds: NetRounds; seed: number }) {
    this.seed = o.seed
    this.duel = newDuel(o.rounds)
    this.most = o.rounds + RULES.extra
    const player = (s: MatchSide): Player => ({
      ...s, queue: [], seen: 0, ack: 0, held: { ...STILL }, quiet: 0, punch: 0, leapt: false, boosted: false, flipped: false, diving: false, wish: newWish(), ai: null, view: null, stats: newStats(),
    })
    this.players = [player(o.sides[0]), player(o.sides[1])]
    this.sim = this.freshSim()
  }

  get stats(): [SideStats, SideStats] {
    return [this.players[0].stats, this.players[1].stats]
  }

  get phase(): MatchPhase {
    return this.duel.phase
  }

  ack(seat: Seat): number {
    return this.players[seat].ack
  }

  /** A rematch: the page goes on counting its frames from here. */
  startAt(seat: Seat, frame: number): void {
    this.players[seat].seen = this.players[seat].ack = frame
  }

  /** What a page wants from here on. Frames it has sent before, or out of order, count for nothing. */
  input(seat: Seat, frames: readonly InputFrame[]): void {
    const p = this.players[seat]
    if (p.bot) return
    for (const f of frames) {
      if (f.s <= p.seen) continue
      p.seen = f.s
      p.queue.push(f)
    }
    while (p.queue.length > RULES.queue) {
      // too far behind: two frames as one, and no button is lost but an earlier move for a later one
      const a = p.queue.shift()!
      const b = p.queue[0]
      p.queue[0] = { ...b, m: b.m ?? a.m, j: b.j || a.j, p: b.p || a.p }
    }
  }

  /** A player's page is gone: nothing is held any more. */
  letGo(seat: Seat): void {
    const p = this.players[seat]
    p.queue.length = 0
    p.held = { ...STILL, st: p.held.st }
    p.punch = 0
  }

  /** The match ends now (somebody gave up or stayed away). */
  end(winner: Seat | 2): void {
    this.winner ??= winner
    this.duel.phase = 'done'
  }

  private freshSim(): BendSim {
    const lead = this.players.map((p) => (p.bot ? FIGHT.lead[p.bot] : FIGHT.lead.player)) as [number, number]
    const was = this.sim as BendSim | undefined
    const sim = newSim(this.seed + this.duel.round * 7919, lead)
    this.players.forEach((p, i) => {
      const f = sim.fighters[i]
      f.body.el = p.el
      f.state.stance = was?.fighters[i].state.stance ?? stancesOf(BEND_KITS[kitFor(p.el)])[0]
      p.leapt = p.boosted = p.flipped = p.diving = false
      p.punch = 0
      p.ai = p.bot ? newBendAi(p.bot, BOT_MOVES[p.el], this.seed + this.duel.round * 7919 + i * 31) : null
      p.view = null
    })
    return sim
  }

  /** One tick (`DT` seconds). */
  step(): void {
    if (this.winner !== null) return
    const live = this.duel.phase === 'fight'
    const frames = this.players.map((p) => this.nextFrame(p))
    if (live) this.fight(frames)
    const [a, b] = this.sim.fighters
    const e = stepDuel(this.duel, DT, a.hp / FIGHT.health, b.hp / FIGHT.health)
    if (e === 'hajime') this.events.push({ k: 'hajime', round: this.duel.round })
    if (e === 'round-end') {
      const w = this.duel.lastWinner
      this.events.push({ k: 'round', w: w === 'player' ? 0 : w === 'foe' ? 1 : 2, wins: [...this.duel.wins] })
    }
    if (e === 'next') {
      if (this.duel.round > this.most) this.end(this.duel.wins[0] === this.duel.wins[1] ? 2 : this.duel.wins[0] > this.duel.wins[1] ? 0 : 1)
      else this.sim = this.freshSim()
    }
    if (this.duel.phase === 'done') this.winner ??= this.duel.status === 'won' ? 0 : 1
  }

  /** The next thing the player asked for; what is held stays held until they say otherwise (or say nothing for long). */
  private nextFrame(p: Player): InputFrame {
    const f = p.queue.shift()
    if (f) {
      p.held = f
      p.ack = f.s
      p.quiet = 0
      return f
    }
    p.quiet += DT
    if (p.quiet > RULES.stale) p.held = { ...STILL, st: p.held.st }
    return { ...p.held, m: undefined, j: false, p: false }
  }

  // ---- a tick of the fight --------------------------------------------------------------------------------------

  private fight(frames: InputFrame[]): void {
    const sim = this.sim
    const before = sim.fighters.map((f) => ({ up: f.body.y > 0.01, guard: guarding(f.state), hp: f.hp, stun: f.stun }))
    this.players.forEach((p, i) => (p.bot ? this.think(p, i as Seat) : this.wishOf(p, i as Seat, frames[i])))
    const wish = this.players.map((p) => p.wish) as [SimWish, SimWish]
    stepSim(sim, DT, wish)
    this.players.forEach((p, i) => this.after(p, i as Seat, before[i]))
    this.report(before)
  }

  private wishOf(p: Player, i: Seat, f: InputFrame): void {
    const me = this.sim.fighters[i]
    const st = me.state
    const w = p.wish
    const ctx = simCtx(me)
    if (f.st && stancesOf(BEND_KITS[kitFor(p.el)]).includes(f.st)) st.stance = f.st
    // (a move of another element is no move at all)
    const move = f.m && MOVES[p.el].has(f.m) ? f.m : null
    w.x = w.pressX = f.x
    w.z = w.pressZ = f.z
    w.sprint = f.sp
    w.guard = f.g
    w.press = askedMove(st, ctx, move ? [move] : [], !!f.j)
    w.jump = !!f.j
    p.punch = f.p ? RULES.punch : Math.max(0, p.punch - DT)
    w.punch = p.punch > 0
    this.leap(p, i, me, w)
  }

  /** The second jump (a boost), the third (a flip), each once per jump, and the ground pound out of either. */
  private leap(p: Player, i: Seat, me: SimFighter, w: SimWish): void {
    const b = me.body
    if (b.y <= 0.01) return
    const free = me.carry.free && me.stun <= 0 && me.state.frozen <= 0
    if (!free) p.diving = false
    if (p.diving) {
      this.dive(me, w)
      return
    }
    if (w.jump && free && p.leapt && !p.boosted) {
      p.boosted = true
      me.vy = Math.max(me.vy, SIM.jump * RULES.boost)
      this.events.push({ k: 'boost', by: i })
    } else if (w.jump && free && p.leapt && !p.flipped) {
      p.flipped = true
      me.vy = Math.max(me.vy, SIM.jump * RULES.flip)
      const sin = Math.sin(b.yaw)
      const cos = Math.cos(b.yaw)
      this.events.push({ k: 'flip', by: i, dir: flipOf(w.x * sin + w.z * cos, w.z * sin - w.x * cos) })
    }
    if (w.punch && free && canPound(false, p.boosted, b.y) && me.state.stamina >= BENDING.pound) {
      me.state.stamina -= BENDING.pound
      me.state.rest = 0
      p.diving = true
      p.punch = 0
      this.dive(me, w)
    }
    w.jump = false
  }

  private dive(me: SimFighter, w: SimWish): void {
    me.vy = Math.min(me.vy, -KIT.pound.dive)
    me.vx = me.vz = 0
    w.x = w.z = 0
    w.press = null
    w.punch = w.jump = w.guard = false
  }

  private after(p: Player, i: Seat, was: { up: boolean; guard: boolean }): void {
    const me = this.sim.fighters[i]
    const b = me.body
    if (p.wish.jump && !was.up && b.y > 0 && me.vy > 0 && me.carry.free) {
      p.leapt = true
      this.events.push({ k: 'jump', by: i })
    }
    if (b.y <= 0.01) {
      if (p.diving && me.hp > 0) {
        // (its blows are dealt with everybody else's, in the next tick)
        const second = stancesOf(BEND_KITS[kitFor(p.el)])[1]
        groundPound(this.sim.world, b, this.sim.fighters.map((f) => f.body), me.state.stance === second)
        this.sim.world.fx.length = 0
        this.events.push({ k: 'pound', by: i })
      }
      p.leapt = p.boosted = p.flipped = p.diving = false
    }
    if (me.blowAt === this.sim.time) {
      p.punch = 0
      this.events.push({ k: 'punch', by: i, n: me.blow })
    }
    if (guarding(me.state) !== was.guard) this.events.push({ k: 'guard', by: i, on: !was.guard })
    if (me.step.denied && !p.bot) this.events.push({ k: 'deny', by: i, why: me.step.denied })
  }

  /** What the sim noted down this tick, in the page's words. */
  private report(before: { hp: number; stun: number }[]): void {
    const sim = this.sim
    for (const c of sim.casts) {
      const by = c.by as Seat
      this.events.push({ k: 'cast', by, id: c.id, follow: c.follow })
      if (WALL_MOVES.includes(c.id)) this.events.push({ k: 'wall', by, id: c.id, sent: c.follow })
      this.players[by].stats.thrown++
    }
    const lost = [0, 0]
    for (const b of sim.blows) {
      const guard: GuardResult = b.damage >= b.hit.damage || b.hit.damage <= 0 ? null : b.damage > 0 ? 'block' : 'parry'
      this.hit(b.by as Seat, b.hit.move, b.damage, guard, b.froze, b.hit.x, b.hit.y, b.hit.z)
      lost[b.to] += b.damage
    }
    for (const p of sim.punches) {
      const to = sim.fighters[1 - p.by].body
      this.hit(p.by as Seat, 'punch', p.damage, null, false, to.x, to.y + 1.3, to.z)
      lost[1 - p.by] += p.damage
    }
    // (a punch that met Block is not in the sim's list: it shows in the health, or in the stun of the one parried)
    sim.fighters.forEach((f, i) => {
      if (f.blowAt !== sim.time || sim.punches.some((p) => p.by === i)) return
      const foe = sim.fighters[1 - i]
      const more = before[1 - i].hp - foe.hp - lost[1 - i]
      const parried = f.stun > before[i].stun && !sim.blows.some((b) => b.to === i)
      if (more > 1e-6 || parried) this.hit(i as Seat, 'punch', Math.max(0, more), parried ? 'parry' : 'block', false, foe.body.x, foe.body.y + 1.3, foe.body.z)
    })
    sim.casts.length = sim.blows.length = sim.punches.length = 0
  }

  private hit(by: Seat, id: (NetEvent & { k: 'hit' })['id'], dmg: number, guard: GuardResult, froze: boolean, x: number, y: number, z: number): void {
    const to = (1 - by) as Seat
    this.events.push({ k: 'hit', by, to, id, dmg: r2(dmg), guard, froze, x: r2(x), y: r2(y), z: r2(z) })
    const s = this.players[by].stats
    s.damage += dmg
    if (guard) this.players[to].stats.blocked++
    else s.landed++
  }

  // ---- the bot --------------------------------------------------------------------------------------------------

  private think(p: Player, i: Seat): void {
    const [me, foe] = [this.sim.fighters[i], this.sim.fighters[1 - i]]
    p.view ??= { me: newSide(), foe: newSide(), id: me.body.id, side: i, things: [], time: 0, ring: SIM.ring }
    look(me, p.view.me)
    look(foe, p.view.foe)
    p.view.things = this.sim.world.things
    p.view.time = this.sim.time
    const out = stepBendAi(p.ai!, p.view, DT, p.wish)
    if (out.jump && me.body.y > 0.01) out.jump = false
  }

  // ---- what the pages are told ----------------------------------------------------------------------------------

  /** How things stand, for one of the two (`events`: what happened since the last time). */
  snapshot(seat: Seat, ms: number, events: readonly NetEvent[], ping: [number, number], hold: SnapMsg['hold']): SnapMsg {
    const sim = this.sim
    const cd: SnapMsg['cd'] = {}
    const mine = sim.fighters[seat].state
    for (const id of MOVES[this.players[seat].el]) if (mine.cd[id] > 0) cd[id] = r2(mine.cd[id])
    return {
      t: 'snap', ms: Math.round(ms), ph: this.duel.phase, round: this.duel.round, wins: [...this.duel.wins], left: r2(timeLeft(this.duel)),
      f: [this.fighter(0), this.fighter(1)],
      th: sim.world.things.filter((t) => t.pt >= 0).map((t) => ({
        id: t.id, k: t.kind, el: t.el, by: t.side as Seat, x: r2(t.x), z: r2(t.z), y: r2(t.y), yaw: r3(t.yaw), half: r2(t.half), deep: r2(t.deep), high: r2(t.high), r: r2(t.r), len: r2(t.len),
        ph: t.phase, hp: t.maxHp > 0 ? r2(Math.max(0, t.hp / t.maxHp)) : 1,
      })),
      ev: events.filter((e) => e.k !== 'deny' || e.by === seat),
      ack: this.players[seat].ack, cd, ping, hold,
    }
  }

  private fighter(i: Seat): FighterSnap {
    const f = this.sim.fighters[i]
    const s = f.state
    const b = f.body
    return {
      x: r3(b.x), z: r3(b.z), y: r3(b.y), vx: r2(f.vx + f.kx + f.carry.vx), vz: r2(f.vz + f.kz + f.carry.vz), yaw: r3(b.yaw), hp: r2(f.hp), sta: r2(s.stamina), stance: s.stance,
      m: s.id, fr: r2(s.frame), fo: s.follow, n: s.serial, g: guarding(s), ice: r2(s.frozen), stun: r2(f.stun),
    }
  }

}

function newSide(): AiSide {
  return { x: 0, z: 0, y: 0, yaw: 0, vx: 0, vz: 0, hp: 1, grounded: true, stun: 0, bend: null as unknown as AiSide['bend'] }
}

function look(f: SimFighter, o: AiSide): void {
  o.x = f.body.x
  o.z = f.body.z
  o.y = f.body.y
  o.yaw = f.body.yaw
  o.vx = f.vx + f.carry.vx
  o.vz = f.vz + f.carry.vz
  o.hp = f.hp / FIGHT.health
  o.grounded = f.body.y <= 0.01
  o.stun = f.stun
  o.bend = f.state
  o.el = f.body.el
}
