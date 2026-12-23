// Trial 2: the bending in the real game. game.ts walks the bodies and shows what a blow does to one; everything between
// the buttons and those two goes through here. Each tick:
//   1. `drive(fighter, stick, live, dt)`, once per fighter while the fighters move: what they want (the player's buttons
//      or the opponent's brain), the move under way (`bending.ts`), and what it asks of their feet (`bending-fight.ts`)
//   2. game.ts moves the body by its own rules (walls, falling), then `settle(fighter)`: cover keeps bodies out
//   3. `step(dt)`, once: the slabs, walls, spikes and water go on (`bending-world.ts`); blows go to the host,
//      happenings to the looks, the sounds and the shake
//   4. `draw()`, once the bodies are posed for this frame: the looks follow the hands
// The numbers and rules are all in the pure files; `bending-sim.ts` plays the same fight without any of this.

import type * as THREE from 'three'
import type { CueAt } from './element-sfx.ts'
import type { PadStyle } from './gamepad.ts'
import type { Difficulty } from './bot-skill.ts'
import type { MoveState } from './move.ts'
import { BENDING, followNow, guarding, hudState, press, untouchable, type BendCtx, type BendState, type PlanBook } from './bending.ts'
import { BEND_FOLLOW } from './bending-follow.ts'
import { BEND_KITS, BEND_ORDER, clipAt, isRide, isWet, kitFor, stancesOf, type BendMoveId, type BendPlan } from './bending-moves.ts'
import { clearBendWorld, coverBetween, groundPound, heightNow, hurtCover, isCover, keepOut, newBendWorld, stepBendWorld, type BendBody, type BendEl, type BendHit, type BendSource, type BendWorld, type ThingKind } from './bending-world.ts'
import { FIGHT, aimYaw, askedMove, carryFighter, guardBlow, guardCovers, hopRide, newBendFighter, newCarry, resetBendFighter, stepFighter, strideNow, takeBlow, type BendCarry, type BendFighter, type BlowEffect } from './bending-fight.ts'
import { newAiOut, newBendAi, stepBendAi, type AiOut, type AiSide, type AiView, type BendAi } from './bending-ai.ts'
import { bendCues } from './bending-sfx.ts'
import { withPack } from '../audio/combat-events.ts'
import type { BendBodies, BendKit, BendLook } from './bending-look.ts'
import { BendEarthVisuals } from './bending-earth-visuals.ts'
import { BendWaterVisuals } from './bending-water-visuals.ts'
import { BendInput, bendKit, useBendKit } from './bending-input.ts'
import { BendFlowVisuals } from './bending-flow-visuals.ts'
import { BendHud } from './bending-hud.ts'
import { DUEL } from './duel.ts'
import { heightAt } from './terrain.ts'
import type { CamPost } from './bending-cam.ts'

export type { BendEl } from './bending-world.ts'

/** A fighter as the bending sees them (the game's own `Fighter` is one). */
export interface BendActor {
  id: number
  x: number
  z: number
  yaw: number
  alive: boolean
  hp: number
  maxHp: number
  /** seconds of stun left */
  stunT: number
  mv: MoveState
}

/** A blow on a fighter: one of a move's (`BendHit`) or a punch. */
export type BendStrike = Omit<BendHit, 'move' | 'kind' | 'el' | 'by' | 'to'> & { move: BendSource | 'punch'; el: BendEl | null; feel?: BendPlan['feel'] }

/** What the runner needs of the game. */
export interface BendHost extends BendBodies {
  /** A blow lands on a fighter: their health, the shove, and everything it looks and sounds like. */
  blow(to: BendActor, by: BendActor, s: BendStrike, effect: BlowEffect): void
  /** A sound at a spot (heights above the ground). */
  sound(cue: CueAt, x: number, y: number, z: number): void
  /** The ground shakes there: the camera with it, by distance. */
  shake(x: number, z: number, strength: number): void
  /** Something heavy goes over the grass there (0..1). */
  grass(x: number, z: number, strength: number): void
}

/** Which moves the opponent bends with. */
export const FOE_MOVES: Record<BendEl, readonly BendMoveId[]> = {
  water: [...BEND_ORDER.filter((id) => isWet(id)), 'dodge', 'break-free'],
  earth: [...BEND_ORDER.filter((id) => !isWet(id)), 'break-free'],
  fire: [...BEND_KITS.fire.order, 'break-free'],
  air: [...BEND_KITS.air.order, 'break-free'],
}

/**
 * How hard a thing lays the grass flat, and where: across its width (share of `half` to either side of its middle; none:
 * the middle only). Whatever moves presses again every `GRASS_STEP` metres.
 */
const GRASS: Partial<Record<ThingKind, { k: number; across?: number }>> = {
  tide: { k: 1, across: 0.5 }, half: { k: 0.85 }, ride: { k: 0.6 }, iceline: { k: 0.55 }, spikes: { k: 0.7, across: 0.45 },
  bolt: { k: 0.35 }, firewall: { k: 0.6, across: 0.55 }, twister: { k: 1 }, whirl: { k: 0.5 },
  wall: { k: 0.8, across: 0.55 }, icewall: { k: 0.7, across: 0.55 }, spout: { k: 0.8 }, wedge: { k: 0.7 }, face: { k: 0.6 },
}
const GRASS_STEP = 1.3
/** a Water Spout is drawn as two streams of water, each this far from its middle (m) */
const SPOUT_APART = 0.16

/** The practice foe: whole again this fast (share of full health a second), this long after the last blow (s); then they
 * walk back to where they started (m/s; from more than `stray` m off). */
const PRACTICE = { heal: 0.7, quiet: 1.4, stamina: 40, walk: 0.7, stray: 1.2 }

export interface BendBegin {
  player: BendActor
  foe: BendActor
  /** the timing the clips of each body ask for: the player's, the foe's */
  books: readonly [PlanBook, PlanBook]
  /** what each of them bends */
  el: BendEl
  foeEl: BendEl
  skill: Difficulty
  /** the foe only stands there, and heals */
  practice: boolean
  seed: number
}

/** The way the player's stick points, in the world (length 0..1). */
export interface BendStick {
  x: number
  z: number
  sprint: boolean
  /** Jump went down */
  jump: boolean
  /** riding their element through the air now */
  riding: boolean
}

/** What a fighter's body is to do this tick. */
export interface BendDrive {
  /** no move holds the feet: they walk (x, z: the way, length 0..1) at `speed` m/s, jump and punch */
  free: boolean
  x: number
  z: number
  speed: number
  sprint: boolean
  jump: boolean
  punch: boolean
  /** the speed a move gives the body (m/s), and the height it holds the feet at (m; -1: the game's own) */
  vx: number
  vz: number
  y: number
  /** the way the move faces; null: face the foe as usual */
  yaw: number | null
  /** Block is up; and there is breath for riding the element in the air */
  guard: boolean
  ride: boolean
  /** a move began in this tick */
  started: BendMoveId | null
}

interface Side {
  actor: BendActor
  f: BendFighter
  carry: BendCarry
  /** seconds the water still slows the legs */
  soak: number
  wish: AiOut
  view: AiSide
  /** seconds since the last blow landed on them */
  quiet: number
  /** the practice foe, on the way back to their place */
  away: boolean
  lead: number
  drive: BendDrive
  /** the move (its serial) whose last frames are over because they walk, jump or punch out of them */
  left: number
  /** how hard each move was meant to be felt when it was last thrown (its export's shake and hit-stop) */
  feel: Partial<Record<BendSource, BendPlan['feel']>>
}

/** The feel of a move the export says nothing about. */
const USUAL = { shake: 1, stop: 1 }

/** What the player did with it, for the end screen. */
export interface BendStats {
  thrown: number
  landed: number
  freezes: number
  damage: Partial<Record<BendSource, number>>
}

export class BendRunner {
  readonly world: BendWorld = newBendWorld(1)
  readonly input = new BendInput()
  private hud: BendHud
  private readonly looks: BendLook[]
  private readonly water: BendWaterVisuals
  /** the fighters' bodies for the looks; a number below 0 is one of the streams of a Water Spout, and its top their feet */
  private readonly seen: BendBodies = {
    part: (id, part, out) => {
      if (id >= 0) return this.host.part(id, part, out)
      const t = this.world.things.find((o) => o.id === Math.floor(-id / 2))
      if (!t || t.phase !== 'live') return false
      const off = (-id % 2 ? 1 : -1) * SPOUT_APART
      const x = t.x + Math.cos(t.yaw) * off
      const z = t.z - Math.sin(t.yaw) * off
      out.set(x, heightAt(x, z) + t.high - Math.abs(off - SPOUT_APART) * 0.8, z)
      return true
    },
  }
  /** the player, then the foe; empty when Trial 2 is not being played */
  private sides: Side[] = []
  private bodies: BendBody[] = []
  private ai: BendAi | null = null
  private begun: BendBegin | null = null
  private rounds = 0
  /** seconds into the round, and since the page was opened (the looks' own clock: it never jumps back) */
  private t = 0
  private time = 0
  /** seconds stepped that the looks have not been shown yet */
  private pending = 0
  private stats: BendStats = { thrown: 0, landed: 0, freezes: 0, damage: {} }
  /** blows the player's cover took in the rounds before this one */
  private stopped = 0
  /** the casts that have landed: a move and which one of it (`casts`) */
  private casts: Partial<Record<BendSource, number>> = {}
  private hits = new Set<string>()
  /** where each thing last laid the grass flat */
  private pressed = new Map<number, { x: number; z: number }>()
  private warmed: Promise<void> | null = null

  constructor(
    kit: BendKit,
    private host: BendHost,
    private readonly parent: HTMLElement,
  ) {
    this.water = new BendWaterVisuals(kit)
    this.looks = [new BendEarthVisuals(kit), this.water, new BendFlowVisuals(kit)]
    this.hud = new BendHud(parent, this.input)
  }

  get on(): boolean {
    return this.sides.length > 0
  }

  setTier(tier: 'low' | 'medium' | 'high'): void {
    for (const l of this.looks) l.setTier(tier)
  }

  /** Compile the shaders of every shape (behind the loading screen; once a page visit). Never rejects: what could not be
   *  compiled now is on its first use. */
  warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
    this.warmed ??= (async () => {
      for (const l of this.looks) await l.warm(renderer, scene, camera)
    })().catch(() => {
      this.warmed = null
    })
    return this.warmed
  }

  // ---- a match --------------------------------------------------------------------------------------------------

  /** A match: who fights, with which clips. Every round, the first too, then starts with `round()`. */
  begin(o: BendBegin): void {
    this.begun = o
    this.rounds = 0
    this.sides = [o.player, o.foe].map((actor, i): Side => ({
      actor, f: newBendFighter(actor.id, i, o.books[i]), carry: newCarry(), soak: 0, wish: newAiOut(), quiet: 9, away: false,
      lead: i === 0 ? FIGHT.lead.player : FIGHT.lead[o.skill], left: -1, feel: {},
      view: { x: 0, z: 0, y: 0, yaw: 0, vx: 0, vz: 0, hp: 1, grounded: true, stun: 0, bend: null as unknown as BendState },
      drive: { free: true, x: 0, z: 0, speed: 0, sprint: false, jump: false, punch: false, vx: 0, vz: 0, y: -1, yaw: null, guard: false, ride: false, started: null },
    }))
    this.bodies = this.sides.map((s) => s.f.body)
    this.sides.forEach((s, i) => {
      s.view.bend = s.f.state
      s.f.body.el = i ? o.foeEl : o.el
      s.f.state.stance = stancesOf(BEND_KITS[kitFor(s.f.body.el)])[0]
    })
    this.stats = { thrown: 0, landed: 0, freezes: 0, damage: {} }
    this.stopped = 0
    this.casts = {}
    this.hits.clear()
    if (bendKit() !== BEND_KITS[kitFor(o.el)]) {
      // another bender, other buttons
      useBendKit(kitFor(o.el))
      this.hud.dispose()
      this.hud = new BendHud(this.parent, this.input)
    }
    this.input.setActive(true)
    this.hud.show(true)
    this.hud.pick(o.el === 'water' ? 'water' : bendKit().families[0]) // (on a phone: the player's own element first)
  }

  /** Both back at their marks (game.ts has put them there): the field cleared, stamina full, nothing under way. */
  round(): void {
    const o = this.begun
    if (!o || !this.on) return
    this.stopped += this.world.stops[this.sides[0].actor.id] ?? 0
    clearBendWorld(this.world)
    for (const l of this.looks) l.clear()
    for (const s of this.sides) {
      resetBendFighter(s.f)
      Object.assign(s.carry, newCarry())
      s.soak = 0
      s.quiet = 9
      this.place(s)
    }
    this.t = this.pending = 0
    this.rounds++
    // a fresh brain each round: rested, and with other ideas
    this.ai = o.practice ? null : newBendAi(o.skill, FOE_MOVES[o.foeEl], o.seed + this.rounds * 7919)
  }

  /** The duel is over: the buttons and the HUD go, what stands on the field stays for the last picture. */
  leave(): void {
    this.input.setActive(false)
    this.hud.show(false)
  }

  /** The mode is left. */
  stop(): void {
    if (!this.on) return
    this.sides = []
    this.bodies = []
    this.ai = null
    this.begun = null
    this.pending = 0
    clearBendWorld(this.world)
    for (const l of this.looks) l.clear()
    this.leave()
  }

  private side(a: BendActor): Side {
    return this.sides[0].actor === a ? this.sides[0] : this.sides[1]
  }

  private place(s: Side): void {
    const b = s.f.body
    b.x = s.actor.x
    b.z = s.actor.z
    b.y = s.actor.mv.y + s.f.air
    b.yaw = s.actor.yaw
    b.alive = s.actor.alive
  }

  // ---- 1. what a fighter does -----------------------------------------------------------------------------------

  /** One fighter's tick; `stick` for the player, null for the foe; `live`: the round is on. */
  drive(a: BendActor, stick: BendStick | null, live: boolean, dt: number): BendDrive {
    const s = this.side(a)
    const foe = s === this.sides[0] ? this.sides[1] : this.sides[0]
    const st = s.f.state
    const b = s.f.body
    this.place(s)
    s.soak = Math.max(0, s.soak - dt)
    s.quiet += dt
    // (before the round and after it both stand still, but a move under way is seen through)
    const ctx: BendCtx = { grounded: a.mv.grounded, stun: a.stunT, live: a.alive }
    const w = s.wish
    if (stick) {
      st.stance = this.input.stance
      ctx.riding = stick.riding
      this.wishPlayer(w, st, ctx, stick)
    }
    else if (this.ai && live) stepBendAi(this.ai, this.viewFor(s, foe), dt, w)
    else {
      Object.assign(w, NOTHING)
      if (live && this.begun?.practice) this.walkHome(s, w)
    }
    if (!live) {
      st.want = w.press = null
      w.punch = w.jump = w.guard = false
    }
    ctx.guard = w.guard
    if (w.press) press(st, w.press, w.pressX, w.pressZ)
    AIM.x = foe.actor.x
    AIM.z = foe.actor.z
    AIM.vx = foe.actor.mv.vx + foe.carry.vx
    AIM.vz = foe.actor.mv.vz + foe.carry.vz
    const out = stepFighter(this.world, s.f, dt, ctx, aimYaw(st.id ?? st.want, a.x, a.z, AIM, s.lead), this.bodies)
    if (stick) this.input.stance = st.stance // (a move of the other one takes its stance along)
    if (!live) b.immune = true // nothing that is still in the air counts any more
    if (out.started && stick) {
      this.stats.thrown++
      this.casts[out.started] = (this.casts[out.started] ?? 0) + 1
    }
    if (w.jump) hopRide(s.f)
    if (out.started) s.feel[out.started] = st.plan?.feel
    if (out.started && strideNow(st) > 0) {
      // from a run straight into a walking cast: the speed is handed over, not lost
      s.f.walkX = a.mv.vx
      s.f.walkZ = a.mv.vz
      a.mv.vx = a.mv.vz = 0
    }
    const walkX = s.f.walkX
    const walkZ = s.f.walkZ
    const c = carryFighter(this.world, s.f, dt, w.x, w.z, foe.actor, s.carry)
    if (c.free && (walkX || walkZ) && !out.started) {
      a.mv.vx += walkX
      a.mv.vz += walkZ
    }
    if (this.begun?.practice) this.rest(s, dt)
    const d = s.drive
    d.free = c.free && a.stunT <= 0
    d.x = w.x
    d.z = w.z
    d.guard = guarding(st)
    d.ride = d.free && st.stamina > 0 && st.frozen <= 0
    d.sprint = w.sprint && !d.guard
    d.speed = (d.guard ? BENDING.guard.slow : 1) * (d.sprint ? FIGHT.sprint : FIGHT.walk) * (s.soak > 0 ? FIGHT.soak.slow : 1)
    d.jump = d.free && w.jump
    // (the player's early press is kept a moment by game.ts; the foe punches between moves only)
    d.punch = stick ? w.punch : d.free && w.punch && !st.id && !d.guard
    if (st.id && d.free && (Math.hypot(w.x, w.z) > 0.25 || d.jump || d.punch)) s.left = st.serial
    d.vx = c.vx
    d.vz = c.vz
    d.y = c.y
    d.yaw = c.free ? null : b.yaw
    d.started = out.started
    return d
  }

  private wishPlayer(w: AiOut, st: BendState, ctx: BendCtx, stick: BendStick): void {
    const p = this.input.take()
    const jump = p.jump || stick.jump
    w.x = w.pressX = stick.x
    w.z = w.pressZ = stick.z
    w.sprint = stick.sprint
    w.press = askedMove(st, ctx, p.moves, jump)
    w.punch = p.punch
    w.jump = jump
    w.guard = this.input.blocking
  }

  private view: AiView | null = null
  private viewFor(me: Side, foe: Side): AiView {
    for (const s of [me, foe]) {
      const a = s.actor
      const v = s.view
      v.x = a.x
      v.z = a.z
      v.y = a.mv.y
      v.yaw = a.yaw
      v.vx = a.mv.vx + s.carry.vx
      v.vz = a.mv.vz + s.carry.vz
      v.hp = a.alive ? a.hp / a.maxHp : 0
      v.grounded = a.mv.grounded
      v.stun = a.stunT
    }
    this.view ??= { me: me.view, foe: foe.view, id: 0, side: 1, things: this.world.things, time: 0, ring: DUEL.ring }
    this.view.me = me.view
    this.view.foe = foe.view
    this.view.id = me.actor.id
    this.view.things = this.world.things
    this.view.time = this.t
    return this.view
  }

  /** Practice: the foe heals when left alone, and the player's stamina comes back quicker. */
  private walkHome(s: Side, w: AiOut): void {
    const x = FIGHT.start - s.actor.x
    const z = -s.actor.z
    const far = Math.hypot(x, z)
    if (far < PRACTICE.stray) s.away = false
    else if (far > PRACTICE.stray * 2 && s.quiet > PRACTICE.quiet * 1.5) s.away = true
    if (!s.away || s.quiet < PRACTICE.quiet) return
    w.x = (x / far) * PRACTICE.walk
    w.z = (z / far) * PRACTICE.walk
  }

  private rest(s: Side, dt: number): void {
    const a = s.actor
    if (s.quiet > PRACTICE.quiet && a.alive) a.hp = Math.min(a.maxHp, a.hp + a.maxHp * PRACTICE.heal * dt)
    const st = s.f.state
    if (!st.id) st.stamina = Math.min(BENDING.stamina.max, st.stamina + PRACTICE.stamina * dt)
  }

  // ---- 2. where it stands ---------------------------------------------------------------------------------------

  /** The body has moved: cover that is not theirs to stand in pushes it out. */
  settle(a: BendActor): void {
    const b = this.side(a).f.body
    const out = keepOut(this.world, a.x, a.z, a.mv.y, b.r)
    if (out) {
      a.x = out.x
      a.z = out.z
    }
    b.x = a.x
    b.z = a.z
    b.y = a.mv.y + this.side(a).f.air
  }

  /** A punch lands now (`k`: how hard, 1 = an ordinary one): on the cover in its way, on the foe, or on nothing. */
  punch(a: BendActor, k: number): 'cover' | 'hit' | 'miss' {
    const me = this.side(a)
    const foe = me === this.sides[0] ? this.sides[1] : this.sides[0]
    const o = foe.actor
    const p = FIGHT.punch
    const dx = Math.sin(a.yaw)
    const dz = Math.cos(a.yaw)
    const c = coverBetween(this.world, a.x, a.z, a.x + dx * p.reach, a.z + dz * p.reach, 1, 0.1, -1, a.id)
    if (c) hurtCover(this.world, c.thing, p.breaks * k)
    const tx = o.x - a.x
    const tz = o.z - a.z
    const d = Math.hypot(tx, tz) || 1
    if (d > p.reach + 0.2 || Math.abs(o.mv.y - a.mv.y) > 1.2 || (tx * dx + tz * dz) / d < 0.35 || foe.f.body.immune || !o.alive) return c ? 'cover' : 'miss'
    if (coverBetween(this.world, a.x, a.z, o.x, o.z, 1)) return 'cover'
    const s: BendStrike = {
      move: 'punch', el: null, damage: p.damage * k, knock: p.knock * k, dirX: dx, dirZ: dz, launch: 0, chill: 0, soak: false, shatter: false,
      heavy: false, x: o.x - (tx / d) * 0.35, y: o.mv.y + 1.25, z: o.z - (tz / d) * 0.35, fromX: a.x, fromZ: a.z,
    }
    if (guardCovers(foe.f, a.x, a.z)) {
      const e = guardBlow(foe.f, s.damage)
      if (e.guard === 'parry') a.stunT = Math.max(a.stunT, BENDING.guard.parried)
      this.land(foe, me, s, e)
    } else this.land(foe, me, s, NO_EFFECT)
    return 'hit'
  }

  private land(to: Side, by: Side, s: BendStrike, e: BlowEffect): void {
    if (e.guard) s = { ...s, damage: s.damage * e.take, launch: 0, chill: 0, soak: false }
    to.quiet = 0
    // the practice foe never goes down: at the last blow they are whole again
    if (this.begun?.practice && to.actor.hp - s.damage <= 1) to.actor.hp = to.actor.maxHp
    this.host.blow(to.actor, by.actor, s, e)
  }

  // ---- 3. the field ---------------------------------------------------------------------------------------------

  /** Everything the moves have made goes on one tick. */
  step(dt: number): void {
    if (!this.on || dt <= 0) return
    // several ticks before the next picture (the test hook): the looks see every one of them
    if (this.pending > 0) this.draw()
    const w = this.world
    this.t += dt
    this.time += dt
    for (const s of this.sides) {
      const b = s.f.body
      b.x = s.actor.x
      b.z = s.actor.z
      b.y = s.actor.mv.y + s.f.air
      b.alive = s.actor.alive
    }
    stepBendWorld(w, dt, this.bodies)
    this.trample()
    const [me, foe] = this.sides
    for (const h of w.hits) {
      const to = h.to === me.actor.id ? me : foe
      const by = h.by === me.actor.id ? me : foe
      const e = takeBlow(w, to.f, h, by.f.body.side)
      if (e.guard === 'parry' && h.kind === 'gauntlets') by.actor.stunT = Math.max(by.actor.stunT, BENDING.guard.parried)
      if (h.soak && !e.guard) to.soak = FIGHT.soak.time
      if (by === me) {
        this.stats.damage[h.move] = (this.stats.damage[h.move] ?? 0) + h.damage * e.take
        if (e.froze) this.stats.freezes++
        const cast = `${h.move}${this.casts[h.move] ?? 0}`
        if (!this.hits.has(cast)) {
          this.hits.add(cast)
          this.stats.landed++
        }
      }
      const feel = by.feel[h.move]
      this.land(to, by, feel ? { ...h, feel } : h, e)
    }
    w.hits.length = 0
    for (const e of w.fx) {
      for (const l of this.looks) l.event(e, this.seen)
      if (e.type === 'launch' && e.kind === 'spout') {
        const t = w.things.find((o) => o.kind === 'spout' && o.by === e.by && o.phase === 'live')
        if (t) for (const k of [0, 1]) this.water.spout(-(t.id * 2 + k), this.seen)
      }
      for (const q of withPack(e, bendCues(e))) this.host.sound(q, e.x, e.y, e.z)
      const k = (e.by === me.actor.id ? me : foe).feel[e.move] ?? USUAL
      if (e.shake * k.shake > 0) this.host.shake(e.x, e.z, e.shake * k.shake)
    }
    w.fx.length = 0
    this.pending += dt
  }

  /** A Ground Pound comes down: the ground, the water or the ice under them answers. */
  pound(a: BendActor): void {
    const s = this.side(a)
    this.place(s)
    s.f.body.el = s === this.sides[0] ? this.begun!.el : this.begun!.foeEl
    this.casts['ground-pound'] = (this.casts['ground-pound'] ?? 0) + 1
    groundPound(this.world, s.f.body, this.bodies, s.f.state.stance === stancesOf(BEND_KITS[kitFor(s.f.body.el)])[1])
  }

  /** Stamina for it, if there is enough (a Ground Pound's dive). */
  spend(id: number, cost: number): boolean {
    const st = this.state(id)
    if (!st || st.stamina < cost) return false
    st.stamina -= cost
    st.rest = 0
    return true
  }

  /** What stands up out of the ground or runs over it lays the grass flat. */
  private trample(): void {
    for (const t of this.world.things) {
      const g = GRASS[t.kind]
      if (!g || t.phase === 'end' || t.pt < 0) continue
      const sin = Math.sin(t.yaw)
      const cos = Math.cos(t.yaw)
      // (a line of ice stays where it began: its front runs)
      const run = t.kind === 'iceline' ? t.len : 0
      const x = t.x + sin * run
      const z = t.z + cos * run
      const last = this.pressed.get(t.id)
      if (last && Math.hypot(last.x - x, last.z - z) < GRASS_STEP) continue
      if (this.pressed.size > 60) this.pressed.clear()
      this.pressed.set(t.id, { x, z })
      const off = (g.across ?? 0) * t.half
      if (off < 0.5) this.host.grass(x, z, g.k)
      else for (const s of [-1, 1]) this.host.grass(x + cos * off * s, z - sin * off * s, g.k)
    }
  }

  // ---- 4. what is seen ------------------------------------------------------------------------------------------

  /** The bodies are posed: the looks catch up with the last tick. */
  draw(): void {
    if (!this.on || this.pending <= 0) return
    for (const l of this.looks) l.sync(this.world.things, this.seen, this.pending, this.time)
    this.pending = 0
  }

  updateHud(dt: number, padStyle: PadStyle, live: boolean): void {
    if (!this.on) return
    const { f, actor } = this.sides[0]
    this.hud.update({ ...hudState(f.state, { grounded: actor.mv.grounded, stun: live ? actor.stunT : 0, live: actor.alive }, bendKit().order), device: this.input.device(), padStyle }, dt)
  }

  /** A fighter's bending state (for the pose), or null. */
  state(id: number): BendState | null {
    return this.sides.find((s) => s.actor.id === id)?.f.state ?? null
  }

  /** The body is to show the move under way (not once they have walked, jumped or punched out of its last frames). */
  shows(id: number): boolean {
    const s = this.sides.find((v) => v.actor.id === id)
    return !!s && s.f.state.id !== null && s.left !== s.f.state.serial
  }

  /** Water shoots up under a fighter's feet (a water bender's second jump); false while there is no bending. */
  spout(id: number): boolean {
    if (this.on) this.water.spout(id, this.host)
    return this.on
  }

  /** Held fast in ice: the body stops where it is (until a Break-Free moves it again). */
  iced(id: number): boolean {
    const st = this.state(id)
    return !!st && st.frozen > 0 && st.id !== 'break-free'
  }

  /** How far round a move has turned a fighter's body (radians): added to the way they face when they are drawn. */
  spin(id: number): number {
    return this.sides.find((s) => s.actor.id === id)?.f.spin ?? 0
  }

  /** How far the legs have taken over from the move's own planted ones (0..1: walking while the arms cast). */
  legs(id: number): number {
    return this.sides.find((s) => s.actor.id === id)?.f.legs ?? 0
  }

  /** How hard a fighter leans into the turn of the slab they ride (-1..1, + = to their left). */
  lean(id: number): number {
    const f = this.sides.find((s) => s.actor.id === id)?.f
    return f && isRide(f.state.id) && !f.state.follow ? f.lean : 0
  }

  /** Whether water still slows a fighter's legs. */
  soaked(id: number): boolean {
    return (this.sides.find((s) => s.actor.id === id)?.soak ?? 0) > 0
  }

  private readonly posts: CamPost[] = []

  /** Every wall that stands now as a row of round posts (the camera keeps out of them; they shade the grass). */
  walls(): readonly CamPost[] {
    this.posts.length = 0
    for (const t of this.world.things) {
      if (!isCover(t)) continue
      const n = Math.max(1, Math.ceil(t.half / 0.45))
      const r = Math.max(0.45, t.deep + 0.15)
      for (let i = 0; i < n; i++) {
        const u = n < 2 ? 0 : ((i / (n - 1)) * 2 - 1) * Math.max(0, t.half - r * 0.6)
        const x = t.x + Math.cos(t.yaw) * u
        const z = t.z - Math.sin(t.yaw) * u
        this.posts.push({ x, z, r, top: heightAt(x, z) + heightNow(t) })
      }
    }
    return this.posts
  }

  /** Cover stands between two spots at chest height (the camera looks over the player's own wall then). */
  covered(ax: number, az: number, bx: number, bz: number): boolean {
    return coverBetween(this.world, ax, az, bx, bz, 1) !== null
  }

  /** The end screen's numbers. */
  record(): { thrown: number; landed: number; stopped: number; freezes: number; best: BendSource | null } {
    const d = this.stats.damage
    let best: BendSource | null = null
    for (const id of Object.keys(d) as BendSource[]) if (best === null || d[id]! > d[best]!) best = id
    const me = this.sides[0]
    return {
      thrown: this.stats.thrown, landed: this.stats.landed, freezes: this.stats.freezes, best,
      stopped: this.stopped + (me ? (this.world.stops[me.actor.id] ?? 0) : 0),
    }
  }

  // ---- the test hook --------------------------------------------------------------------------------------------

  /** A fighter presses a move now, whatever their buttons or brain say. */
  force(who: 'me' | 'foe', id: BendMoveId, fresh: boolean, x = 0, z = 0): void {
    const s = this.sides[who === 'me' ? 0 : 1]
    if (!s) return
    if (fresh) {
      s.f.state.stamina = BENDING.stamina.max
      s.f.state.cd[id] = 0
    }
    press(s.f.state, id, x, z)
  }

  /** The foe only stands there from now on (or fights again). */
  hold(on: boolean): void {
    const o = this.begun
    if (!o) return
    this.ai = on ? null : newBendAi(o.skill, FOE_MOVES[o.foeEl], o.seed)
  }

  info(): Record<string, unknown> {
    const one = (s: Side) => {
      const st = s.f.state
      return {
        id: s.actor.id, el: s.f.body.el, stance: st.stance, guard: guarding(st), move: st.id, frame: +st.frame.toFixed(1), clip: st.plan ? clipAt(st.plan, st.frame, st.mirrored).clip : null, follow: st.follow, next: st.id && followNow(st) ? BEND_FOLLOW[st.id]!.name : null, lean: +s.f.lean.toFixed(2), stamina: +st.stamina.toFixed(1), frozen: +st.frozen.toFixed(2), chill: st.chill,
        soak: +s.soak.toFixed(2), free: s.carry.free, carry: [+s.carry.vx.toFixed(2), +s.carry.vz.toFixed(2), +s.carry.y.toFixed(2)], spin: +s.f.spin.toFixed(2),
        hp: +s.actor.hp.toFixed(1), stun: +s.actor.stunT.toFixed(2), x: +s.actor.x.toFixed(2), z: +s.actor.z.toFixed(2), y: +s.actor.mv.y.toFixed(2), yaw: +s.actor.yaw.toFixed(2),
        immune: untouchable(st), denied: st.deniedT < 1 ? st.denied : null, plans: Object.fromEntries(Object.entries(st.book).map(([k, p]) => [k, p.clip])),
      }
    }
    return {
      on: this.on, t: +this.t.toFixed(2), round: this.rounds, me: this.sides[0] ? one(this.sides[0]) : null, foe: this.sides[1] ? one(this.sides[1]) : null,
      things: this.world.things.map((t) => ({ kind: t.kind, move: t.move, by: t.by, phase: t.phase, x: +t.x.toFixed(2), y: +t.y.toFixed(2), z: +t.z.toFixed(2), hp: +t.hp.toFixed(0) })),
      stats: this.record(), looks: this.looks.map((l) => l.info()), device: this.input.device(),
    }
  }
}

const AIM = { x: 0, z: 0, vx: 0, vz: 0 }
const NOTHING: AiOut = newAiOut()
const NO_EFFECT: BlowEffect = { broke: null, froze: false, freed: false, push: 1, stagger: false, guard: null, take: 1 }
