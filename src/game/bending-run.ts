// Trial 2: the bending in the real game. game.ts walks the bodies and shows what a blow does to one; everything between
// the buttons and those two goes through here. Each tick:
//   1. `drive(fighter, stick, live, dt)`, once per fighter while the fighters move: what they want (the player's buttons
//      or the opponent's brain), the move under way (`bending.ts`), and what it asks of their feet (`bending-fight.ts`)
//   2. game.ts moves the body by its own rules (walls, falling), then `settle(fighter)`: cover keeps bodies out
//   3. `step(dt)`, once: the slabs, walls, spikes and water go on (`bending-world.ts`); blows go to the host,
//      happenings to the looks, the sounds and the shake
//   4. `draw()`, once the bodies are posed for this frame: the looks follow the hands
// The numbers and rules are all in the pure files; `bending-sim.ts` plays the same fight without any of this.

import { COMBO_LAST, COMBOS, type ComboHit } from './combo.ts'
import type * as THREE from 'three'
import type { CueAt } from './element-sfx.ts'
import type { PadStyle } from './gamepad.ts'
import type { Difficulty } from './bot-skill.ts'
import type { MoveState } from './move.ts'
import { BENDING, armoured, denies, followNow, guardTakes, guarding, hudState, isHeld, press, released, struck, untouchable, type BendCtx, type BendState, type PlanBook } from './bending.ts'
import { BEND_FOLLOW } from './bending-follow.ts'
import { progression } from '../progression/index.ts'
import { BEND_MOVES, BEND_KITS, canCharge, clipAt, isRide, kitFor, stancesOf, type BendKitId, type BendMoveId, type BendPlan, type BendStance } from './bending-moves.ts'
import { clearBendWorld, coverBetween, elOf, groundPound, heightNow, hurtCover, isCover, keepOut, meltPrison, newBendWorld, stepBendWorld, stopMove, type BendBody, type BendEl, type BendHit, type BendSource, type BendWorld, type ThingKind } from './bending-world.ts'
import { FIGHT, aimYaw, askedMove, carryFighter, guardBlow, guardCovers, hopRide, newBendFighter, newCarry, resetBendFighter, stepFighter, strideNow, takeBlow, turnTo, type BendCarry, type BendFighter, type BlowEffect } from './bending-fight.ts'
import { newAiOut, newBendAi, stepBendAi, type AiOut, type AiSide, type AiView, type BendAi } from './bending-ai.ts'
import type { BendField } from './bot-react.ts'
import { bendCues } from './bending-sfx.ts'
import { withPack } from '../audio/combat-events.ts'
import type { BendBodies, BendKit, BendLook } from './bending-look.ts'
import { BendEarthVisuals } from './bending-earth-visuals.ts'
import { BendWaterVisuals } from './bending-water-visuals.ts'
import { BendInput, bendKit, useBendKit } from './bending-input.ts'
import { BendFlowVisuals } from './bending-flow-visuals.ts'
import { BendSignatureVisuals } from './bending-signature-visuals.ts'
import { SeismicSlamVisuals } from './seismic-slam-visuals.ts'
import { BendHud, type PillarView } from './bending-hud.ts'
import { OPEN, nextElement, pickMark, type Mark } from './bend-open.ts'
import { DUEL } from './duel.ts'
import { HoldCharge, chargeElement, chargeNow, showCharge, tellThrown, type ChargeLeave } from './hold-charge.ts'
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

/** Somebody, or something, the player's moves can strike on an open field (a fighter, a line soldier, a gate, a core). */
export interface OpenTarget extends Mark {
  /** feet above the ground (m), how tall, the way they face and how they move (m/s) */
  y: number
  tall: number
  yaw: number
  vx: number
  vz: number
  immune: boolean
  thing: boolean
  /** ice closes round them (a fighter), and lets go sooner (a captain, a warlord) */
  cold: boolean
  tough: boolean
}

/** What the runner needs of the game on an open field (every mode but Trial 2). */
export interface OpenHost {
  /** who stands near the player now (asked once a tick; the list may be the same one every time) */
  targets(): readonly OpenTarget[]
  /** which way the camera looks, and whom the player is locked on to (an id, or -1) */
  camYaw(): number
  locked(): number
  /** a wall, a house or a trunk is there for something flying of this kind and half width */
  solid(kind: ThingKind, half: number, x: number, z: number): boolean
  /** how much wider than usual the wind's moves are here */
  wide?: number
  /** a move's blow lands; false: they caught it on their guard, or it did not count */
  strike(id: number, s: BendStrike): boolean
  /** the button of a move went down: true when it does something else here (a siege tool at a wall, a roll out of a stun) */
  instead(id: BendMoveId): boolean
  /** held fast in ice for so long yet (s) */
  frozen(id: number, left: number): void
}

export interface OpenBegin {
  player: BendActor
  book: PlanBook
  el: BendEl
  /** the Harmonist: all four elements, one after the other */
  all: boolean
}

/** Which moves the opponent bends with. */
export const FOE_MOVES: Record<BendEl, readonly BendMoveId[]> = {
  water: [...BEND_KITS.water.order, 'break-free'],
  earth: [...BEND_KITS.earth.order, 'break-free'],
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
  sign: { k: 0.8 },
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

/** how long an early press of Jump is remembered (s) */
const JUMP_KEPT = 0.25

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
  /** seconds a press of Jump still counts that came while a move had the body (else a flip asked for a moment early is lost) */
  jumpT: number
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
  /** the player's held button (hold-charge.ts): a tap throws, holding plants the feet and charges */
  private readonly held = new HoldCharge<BendMoveId>()
  /** the way they face while they charge (radians) */
  private heldYaw = 0
  readonly world: BendWorld = newBendWorld(1)
  readonly input = new BendInput()
  private hud: BendHud
  /** the HUD of every bender played so far in this visit (the Harmonist changes between them in a fight) */
  private readonly huds = new Map<BendKitId, BendHud>()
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
  /** an open field: many foes, and only the player bends by these rules */
  private open: OpenHost | null = null
  private all = false
  private targets: readonly OpenTarget[] = []
  private readonly pool: BendBody[] = []
  /** foes with ice on them: how much, and how long it holds them */
  private readonly chilled = new Map<number, BendFighter>()

  constructor(
    kit: BendKit,
    private host: BendHost,
    private readonly parent: HTMLElement,
  ) {
    this.water = new BendWaterVisuals(kit)
    this.looks = [new BendEarthVisuals(kit), this.water, new BendFlowVisuals(kit), new SeismicSlamVisuals(kit), new BendSignatureVisuals(kit)]
    this.hud = new BendHud(parent, this.input)
    this.huds.set(BEND_KITS.earth === bendKit() ? 'earth' : 'water', this.hud)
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
    this.open = this.world.open = null
    this.all = this.input.all = false
    this.sides = [o.player, o.foe].map((actor, i) => this.newSide(actor, i, o.books[i], i === 0 ? FIGHT.lead.player : FIGHT.lead[o.skill]))
    this.bodies = this.sides.map((s) => s.f.body)
    this.sides.forEach((s, i) => {
      s.f.body.el = i ? o.foeEl : o.el
      s.f.state.stance = stancesOf(BEND_KITS[kitFor(s.f.body.el)])[0]
    })
    this.stats = { thrown: 0, landed: 0, freezes: 0, damage: {} }
    this.stopped = 0
    this.casts = {}
    this.hits.clear()
    this.wearKit(kitFor(o.el))
    document.body.classList.remove('ebe-open')
    this.input.charges = true
    this.input.setActive(true)
    this.hud.show(true)
    this.input.firstPages()
  }

  /** Another bender, other buttons. */
  private wearKit(id: BendKitId): void {
    if (bendKit() === BEND_KITS[id] && this.huds.get(id) === this.hud) return
    useBendKit(id)
    this.hud.show(false)
    let h = this.huds.get(id)
    if (!h) this.huds.set(id, (h = new BendHud(this.parent, this.input)))
    this.hud = h
  }

  /** A match on an open field: only the player bends by these rules, whoever is near can be struck. */
  beginOpen(o: OpenBegin, host: OpenHost): void {
    this.begun = null
    this.ai = null
    this.open = host
    this.all = o.all
    this.input.all = o.all
    this.rounds = 0
    this.sides = [this.newSide(o.player, 0, o.book, FIGHT.lead.player)]
    this.stats = { thrown: 0, landed: 0, freezes: 0, damage: {} }
    this.stopped = 0
    this.casts = {}
    this.hits.clear()
    this.wearKit(kitFor(o.el))
    const s = this.sides[0]
    s.f.body.el = o.el
    s.f.state.stance = stancesOf(bendKit())[0]
    this.world.open = { mark: -1, solid: host.solid, wide: host.wide }
    this.input.charges = true
    this.input.setActive(true)
    this.hud.show(true)
    this.input.firstPages()
    document.body.classList.add('ebe-open')
    this.reset()
  }

  get isOpen(): boolean {
    return this.open !== null
  }

  /** The element the player bends now (the Harmonist changes it). */
  get element(): BendEl {
    return this.sides[0]?.f.body.el ?? 'earth'
  }

  /** The Harmonist: this element (and side of it) from now on. */
  setElement(kit: BendKitId, stance: BendStance): void {
    const s = this.sides[0]
    if (!s) return
    this.dropCharge()
    s.f.body.el = kit
    this.wearKit(kit)
    this.hud.show(true)
    this.input.stance = s.f.state.stance = stance
  }

  /** On an open field: the player starts afresh (a new match, back from the dead). What stands on the field stays. */
  reset(clear = true): void {
    const s = this.sides[0]
    if (!s) return
    this.dropCharge()
    const stance = s.f.state.stance
    if (clear) {
      clearBendWorld(this.world)
      this.chilled.clear()
      for (const l of this.looks) l.clear()
    } else stopMove(this.world, s.actor.id, s.f.state.id ?? 'dodge')
    resetBendFighter(s.f)
    s.f.state.stance = stance
    Object.assign(s.carry, newCarry())
    s.soak = 0
    this.place(s)
  }

  /** The moves rest for a while (the Harmony Storm has its own), or go on. */
  rest(on: boolean): void {
    this.input.setActive(!on)
    this.hud.show(!on)
    if (on && this.sides[0]) this.reset(false)
    else if (this.sides[0]) this.input.stance = this.sides[0].f.state.stance
  }

  private newSide(actor: BendActor, i: number, book: PlanBook, lead: number): Side {
    const f = newBendFighter(actor.id, i, book)
    return {
      actor, f, carry: newCarry(), soak: 0, wish: newAiOut(), quiet: 9, away: false, lead, jumpT: 0, left: -1, feel: {},
      view: { x: 0, z: 0, y: 0, yaw: 0, vx: 0, vz: 0, hp: 1, grounded: true, stun: 0, bend: f.state, el: f.body.el },
      drive: { free: true, x: 0, z: 0, speed: 0, sprint: false, jump: false, punch: false, vx: 0, vz: 0, y: -1, yaw: null, guard: false, ride: false, started: null },
    }
  }

  /** Both back at their marks (game.ts has put them there): the field cleared, stamina full, nothing under way. */
  round(): void {
    if (this.open) return this.reset()
    const o = this.begun
    if (!o || !this.on) return
    this.dropCharge()
    this.stopped += this.world.stops[this.sides[0].actor.id] ?? 0
    clearBendWorld(this.world)
    for (const l of this.looks) l.clear()
    for (const s of this.sides) {
      resetBendFighter(s.f)
      Object.assign(s.carry, newCarry())
      s.soak = 0
      s.quiet = 9
      s.jumpT = 0
      this.place(s)
    }
    this.t = this.pending = 0
    this.rounds++
    // a fresh brain each round: rested, and with other ideas
    this.ai = o.practice ? null : newBendAi(o.skill, FOE_MOVES[o.foeEl], o.seed + this.rounds * 7919)
  }

  /** The duel is over: the buttons and the HUD go, what stands on the field stays for the last picture. */
  leave(): void {
    this.dropCharge()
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
    this.open = this.world.open = null
    this.targets = []
    this.chilled.clear()
    this.pending = 0
    clearBendWorld(this.world)
    for (const l of this.looks) l.clear()
    this.leave()
  }

  private side(a: BendActor): Side {
    return this.open || this.sides[0].actor === a ? this.sides[0] : this.sides[1]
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
    const foe = this.open ? null : s === this.sides[0] ? this.sides[1] : this.sides[0]
    const st = s.f.state
    const b = s.f.body
    this.place(s)
    s.soak = Math.max(0, s.soak - dt)
    s.quiet += dt
    // (before the round and after it both stand still, but a move under way is seen through)
    const ctx: BendCtx = { grounded: a.mv.grounded, stun: a.stunT, live: a.alive }
    const w = s.wish
    if (stick) {
      const step = this.input.takeElement()
      if (step && this.all) {
        const to = nextElement(kitFor(this.element), this.input.stance, step)
        this.setElement(to.kit, to.stance)
      }
      st.stance = this.input.stance
      ctx.riding = stick.riding
      this.wishPlayer(w, st, ctx, stick, live, dt)
    }
    else if (this.ai && live) stepBendAi(this.ai, this.viewFor(s, foe!), dt, w)
    else {
      Object.assign(w, NOTHING)
      if (live && this.begun?.practice) this.walkHome(s, w)
    }
    if (w.press && this.open?.instead(w.press)) w.press = null
    if (!live) {
      st.want = w.press = null
      w.punch = w.jump = w.guard = false
    }
    ctx.guard = w.guard
    if (w.press) press(st, w.press, w.pressX, w.pressZ, stick ? this.loosed : 0)
    const charging = !!stick && this.held.charging
    if (charging) st.rest = 0 // (nobody gets their breath back with a boulder over their head)
    const mark = foe ? null : this.findMark(a, st)
    if (foe) {
      AIM.x = foe.actor.x
      AIM.z = foe.actor.z
      AIM.vx = foe.actor.mv.vx + foe.carry.vx
      AIM.vz = foe.actor.mv.vz + foe.carry.vz
    } else if (mark) Object.assign(AIM, { x: mark.x, z: mark.z, vx: mark.vx, vz: mark.vz })
    const way = foe || mark ? aimYaw(st.id ?? st.want ?? (stick ? this.held.id : null), a.x, a.z, AIM, s.lead) : this.open!.camYaw()
    const shocked = s.f.shocked
    const out = stepFighter(this.world, s.f, dt, ctx, way, this.bodies)
    if (stick && s.f.shocked && (!shocked || out.started)) chargeNow.match.blows++
    if (stick) this.input.stance = st.stance // (a move of the other one takes its stance along)
    if (!live) b.immune = true // nothing that is still in the air counts any more
    if (out.started && stick) {
      this.stats.thrown++
      if (BEND_MOVES[out.started].cost >= 25) progression.signature()
      this.casts[out.started] = (this.casts[out.started] ?? 0) + 1
    }
    const hopped = w.jump && hopRide(s.f)
    s.jumpT = !live || hopped || out.started ? 0 : stick && w.jump && !w.press ? JUMP_KEPT : Math.max(0, s.jumpT - dt)
    if (out.started) s.feel[out.started] = st.plan?.feel
    if (out.started && strideNow(st) > 0) {
      // from a run straight into a walking cast: the speed is handed over, not lost
      s.f.walkX = a.mv.vx
      s.f.walkZ = a.mv.vz
      a.mv.vx = a.mv.vz = 0
    }
    const walkX = s.f.walkX
    const walkZ = s.f.walkZ
    const c = carryFighter(this.world, s.f, dt, w.x, w.z, foe?.actor ?? mark, s.carry)
    if (c.free && (walkX || walkZ) && !out.started) {
      a.mv.vx += walkX
      a.mv.vz += walkZ
    }
    if (this.begun?.practice) this.recover(s, dt)
    const d = s.drive
    d.free = c.free && a.stunT <= 0
    d.x = w.x
    d.z = w.z
    d.guard = guarding(st)
    d.ride = d.free && st.stamina > 0 && st.frozen <= 0
    d.sprint = w.sprint && !d.guard
    const sprintSpeed = stick ? FIGHT.sprint : FIGHT.aiSprint
    d.speed = (d.guard ? BENDING.guard.slow : 1) * (d.sprint ? sprintSpeed : FIGHT.walk) * (s.soak > 0 ? FIGHT.soak.slow : 1)
    d.jump = d.free && (w.jump || s.jumpT > 0)
    if (d.jump) s.jumpT = 0
    // (the player's early press is kept a moment by game.ts; the foe punches between moves only)
    d.punch = stick ? w.punch : d.free && w.punch && !st.id && !d.guard
    if (st.id && d.free && (Math.hypot(w.x, w.z) > 0.25 || d.jump || d.punch)) s.left = st.serial
    d.vx = c.vx
    d.vz = c.vz
    d.y = c.y
    d.yaw = c.free ? null : b.yaw
    d.started = out.started
    if (stick) this.tellCharge(st, d, a, way, dt)
    return d
  }

  /** The held button as it stands: the feet are planted and they face the foe while it charges; the bar and the glow hear of it. */
  private tellCharge(st: BendState, d: BendDrive, a: BendActor, way: number, dt: number): void {
    const view = chargeNow.match
    if (d.started && st.charge > 0) tellThrown(view, chargeElement(elOf(d.started)), st.charge)
    if (!this.held.charging || !this.held.id) return showCharge(view, false)
    if (!view.on) this.heldYaw = a.yaw
    this.heldYaw = turnTo(this.heldYaw, way, FIGHT.turn * dt)
    d.free = d.ride = d.sprint = d.jump = d.punch = false
    d.vx = d.vz = 0
    d.y = -1
    d.yaw = this.heldYaw
    showCharge(view, true, chargeElement(elOf(this.held.id)), this.held.level, this.heldYaw)
  }

  private dropCharge(): void {
    this.held.cancel()
    this.loosed = 0
    showCharge(chargeNow.match, false)
  }

  /** the charge of the press this tick gives */
  private loosed = 0

  /** Whether the move under the player's button may charge now. */
  private mayCharge(id: BendMoveId, st: BendState, ctx: BendCtx): ChargeLeave {
    if (!ctx.live || ctx.stun > 0 || isHeld(st, ctx)) return 'no'
    const charging = this.held.charging
    if (!ctx.grounded || ctx.riding) return charging ? 'no' : 'wait'
    if (charging) return 'yes'
    if (!released(st) || guarding(st)) return 'wait'
    const why = denies(st, id, ctx)
    return !why ? 'yes' : why === 'cooldown' && st.cd[id] < BENDING.buffer ? 'wait' : 'no'
  }

  /** An open field: whom the moves go for now (one under way keeps its mark). */
  private findMark(a: BendActor, st: BendState): OpenTarget | null {
    const o = this.open!
    const was = this.world.open!.mark
    const now = o.locked()
    let id = this.targets.some((t) => t.id === now) ? now : -1
    if (id < 0 && st.id && this.targets.some((t) => t.id === was)) id = was
    if (id < 0) id = pickMark(this.targets, a.x, a.z, o.camYaw(), was)
    this.world.open!.mark = id
    return id < 0 ? null : (this.targets.find((t) => t.id === id) ?? null)
  }

  /** An open field: the player's bending as the bots see it (the same object every time), or null. */
  get field(): BendField | null {
    if (!this.open) return null
    const s = this.sides[0]
    this.see(s)
    const f = (this.shown ??= { things: this.world.things, side: s.f.body.side, who: s.view, mark: -1 })
    f.things = this.world.things
    f.side = s.f.body.side
    f.who = s.view
    f.mark = this.mark
    return f
  }
  private shown: BendField | null = null

  /** Whom the moves go for, or -1. */
  get mark(): number {
    return this.world.open?.mark ?? -1
  }

  // ---- an open field: what others do to the player -----------------------------------------------------------------

  /** A blow is on its way to somebody of the player's side from (fromX, fromZ): a wall of theirs takes it. */
  sheltered(x: number, z: number, fromX: number, fromZ: number, damage: number): boolean {
    if (!this.open || !this.world.things.length) return false
    const c = coverBetween(this.world, fromX, fromZ, x, z, 1)
    if (!c) return false
    hurtCover(this.world, c.thing, damage)
    return true
  }

  /** The player cannot be touched now (a Dodge, a Break-Free). */
  get untouched(): boolean {
    return !!this.open && untouchable(this.sides[0].f.state)
  }

  /** A stone move's armour holds now: nothing moves the player. */
  get firm(): boolean {
    return !!this.open && armoured(this.sides[0].f.state)
  }

  /** A move is under way. */
  get casting(): boolean {
    return !!this.open && this.sides[0].f.state.id !== null
  }

  /** Block took a blow of so much: it costs stamina. True: it is broken. */
  tire(damage: number): boolean {
    return !!this.open && guardTakes(this.sides[0].f.state, damage)
  }

  /** A blow throws the player off balance: the move under way is lost. */
  shaken(): void {
    if (!this.open) return
    const s = this.sides[0]
    const broke = struck(s.f.state, true)
    if (broke) stopMove(this.world, s.actor.id, broke)
  }

  /** What stands on the field keeps a body out (the others' bodies; the player has `settle`). */
  shove(a: { x: number; z: number; mv: { y: number } }, r: number): void {
    if (!this.open || !this.world.things.length) return
    const out = keepOut(this.world, a.x, a.z, a.mv.y, r)
    if (!out) return
    a.x = out.x
    a.z = out.z
  }

  /** The bodies near the player, as the moves see them. */
  private gather(): void {
    const list = (this.targets = this.open!.targets())
    this.bodies.length = 0
    this.bodies.push(this.sides[0].f.body)
    list.forEach((t, i) => {
      const cold = this.chilled.get(t.id)?.body
      const b = cold ?? (this.pool[i] ??= { ...this.sides[0].f.body })
      b.id = t.id
      b.side = 1
      b.x = t.x
      b.z = t.z
      b.y = t.y
      b.r = t.r
      b.tall = t.tall
      b.yaw = t.yaw
      b.alive = true
      b.immune = t.immune
      if (!cold) b.frozen = false
      this.bodies.push(b)
    })
  }

  /** Ice on the others: it is forgotten, holds them, and lets go. */
  private stepChilled(dt: number): void {
    for (const [id, f] of this.chilled) {
      if (!this.targets.some((t) => t.id === id)) {
        meltPrison(this.world, id, true)
        this.chilled.delete(id)
        continue
      }
      stepFighter(this.world, f, dt, IDLE, f.body.yaw, this.bodies)
      if (f.state.frozen > 0) this.open!.frozen(id, f.state.frozen)
      else if (f.state.chill <= 0 && f.state.grace <= 0) this.chilled.delete(id)
    }
  }

  private openHits(): void {
    const w = this.world
    const me = this.sides[0]
    for (const h of w.hits) {
      const t = this.targets.find((o) => o.id === h.to)
      if (!t || h.by !== me.actor.id) continue
      const feel = me.feel[h.move]
      if (!this.open!.strike(h.to, feel ? { ...h, feel } : h)) continue
      this.stats.damage[h.move] = (this.stats.damage[h.move] ?? 0) + h.damage
      const cast = `${h.move}${this.casts[h.move] ?? 0}`
      if (!this.hits.has(cast)) {
        this.hits.add(cast)
        this.stats.landed++
      }
      if (!t.cold || (h.chill <= 0 && !this.chilled.has(h.to))) continue
      let f = this.chilled.get(h.to)
      if (!f) {
        f = newBendFighter(h.to, 1, me.f.state.book)
        const b = this.bodies.find((o) => o.id === h.to)
        if (b) Object.assign(f.body, b)
        this.chilled.set(h.to, f)
      }
      const e = takeBlow(w, f, h, 0)
      if (!e.froze) continue
      this.stats.freezes++
      if (t.tough) f.state.frozen *= OPEN.tough
      this.open!.frozen(h.to, f.state.frozen)
    }
  }

  private wishPlayer(w: AiOut, st: BendState, ctx: BendCtx, stick: BendStick, live: boolean, dt: number): void {
    const p = this.input.take()
    const jump = p.jump || stick.jump
    this.loosed = 0
    const loose = (o: { id: BendMoveId; charge: number } | null): void => {
      if (!o) return
      p.moves.push(o.id)
      this.loosed = o.charge
    }
    // anything else they do lets go of the charge
    if (!live || p.moves.length || p.punch || jump || this.input.blocking) this.held.cancel()
    for (const h of this.input.takeHolds()) {
      if (!h.id) this.held.cancel()
      else if (!h.down) loose(this.held.up(h.id))
      // what answers a blow, what tears free and what flows on into a follow-up does not wait to see whether it is held
      else if (!canCharge(h.id) || isHeld(st, ctx) || (st.id === h.id && followNow(st))) p.moves.push(h.id)
      else if (live) this.held.down(h.id)
    }
    if (this.held.id) loose(this.held.step(dt, this.mayCharge(this.held.id, st, ctx)))
    w.x = w.pressX = stick.x
    w.z = w.pressZ = stick.z
    w.sprint = stick.sprint
    w.press = askedMove(st, ctx, p.moves, jump)
    w.punch = p.punch
    w.jump = jump
    w.guard = this.input.blocking
  }

  /** What somebody looking at this fighter sees. */
  private see(s: Side): void {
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

  private view: AiView | null = null
  private viewFor(me: Side, foe: Side): AiView {
    this.see(me)
    this.see(foe)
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

  private recover(s: Side, dt: number): void {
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

  /** Whether this fighter's second side is out (Stone, Ice, Lightning, Sky); undefined for one who does not bend here. */
  second(id: number): boolean | undefined {
    const s = this.sides.find((q) => q.actor.id === id)
    return s && s.f.state.stance === stancesOf(BEND_KITS[kitFor(s.f.body.el ?? 'earth')])[1]
  }

  /** A blow of the chain lands now (`h`: combo.ts): on the cover in its way, on the foe, or on nothing. */
  punch(a: BendActor, h: ComboHit): 'cover' | 'hit' | 'miss' {
    const me = this.side(a)
    const foe = me === this.sides[0] ? this.sides[1] : this.sides[0]
    const o = foe.actor
    const p = FIGHT.punch
    const k = h.damage
    const reach = p.reach + Math.min(FIGHT.punch.longer, h.reach)
    const dx = Math.sin(a.yaw)
    const dz = Math.cos(a.yaw)
    const c = coverBetween(this.world, a.x, a.z, a.x + dx * reach, a.z + dz * reach, 1, 0.1, -1, a.id)
    if (c) hurtCover(this.world, c.thing, p.breaks * k)
    const tx = o.x - a.x
    const tz = o.z - a.z
    const d = Math.hypot(tx, tz) || 1
    if (d > reach + 0.2 || Math.abs(o.mv.y - a.mv.y) > 1.2 || (tx * dx + tz * dz) / d < 0.35 || foe.f.body.immune || !o.alive) return c ? 'cover' : 'miss'
    if (coverBetween(this.world, a.x, a.z, o.x, o.z, 1)) return 'cover'
    const s: BendStrike = {
      move: 'punch', el: null, damage: p.damage * k, knock: p.knock * h.knock * Math.min(1.3, k), dirX: dx, dirZ: dz, launch: 0, chill: 0, soak: false, shatter: false,
      heavy: h === COMBOS[me.f.body.el ?? 'earth'][COMBO_LAST], x: o.x - (tx / d) * 0.35, y: o.mv.y + 1.25, z: o.z - (tz / d) * 0.35, fromX: a.x, fromZ: a.z,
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
    if (this.open) {
      this.gather()
      this.stepChilled(dt)
    }
    stepBendWorld(w, dt, this.bodies)
    this.trample()
    const [me, foe] = this.sides
    if (this.open) this.openHits()
    else for (const h of w.hits) {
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
      const k = (e.by === me.actor.id || !foe ? me : foe).feel[e.move] ?? USUAL
      if (e.shake * k.shake > 0) this.host.shake(e.x, e.z, e.shake * k.shake)
    }
    w.fx.length = 0
    this.pending += dt
  }

  /** A Ground Pound comes down: the ground, the water or the ice under them answers. */
  pound(a: BendActor): void {
    const s = this.side(a)
    this.place(s)
    if (this.begun) s.f.body.el = s === this.sides[0] ? this.begun.el : this.begun.foeEl
    this.casts['ground-pound'] = (this.casts['ground-pound'] ?? 0) + 1
    groundPound(this.world, s.f.body, this.bodies, s.f.state.stance === stancesOf(BEND_KITS[kitFor(s.f.body.el ?? 'earth')])[1])
  }

  /** Stamina for it, if there is enough (a Ground Pound's dive). */
  spend(id: number, cost: number): boolean {
    const st = this.state(id)
    if (!st || st.stamina < cost) return false
    st.stamina -= cost
    st.rest = 0
    return true
  }

  /** The move that has just begun costs nothing (an Empowered one). */
  refund(): void {
    const st = this.sides[0]?.f.state
    if (st?.id) st.stamina = Math.min(BENDING.stamina.max, st.stamina + BEND_MOVES[st.id].cost)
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

  updateHud(dt: number, padStyle: PadStyle, live: boolean, pillar: PillarView | null = null): void {
    if (!this.on) return
    this.hud.setPillar(this.element === 'earth' ? pillar : null, dt)
    this.hud.setElements(this.input.all ? ALL : null, this.element, (id) => this.setElement(id as BendKitId, stancesOf(BEND_KITS[id as BendKitId])[0]))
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
    const st = this.state(id) ?? this.chilled.get(id)?.state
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
      on: this.on, open: this.isOpen, mark: this.mark, targets: this.targets.length, chilled: [...this.chilled].map(([id, f]) => [id, f.state.chill, +f.state.frozen.toFixed(2)]), el: this.on ? this.element : null, t: +this.t.toFixed(2), round: this.rounds, me: this.sides[0] ? one(this.sides[0]) : null, foe: this.sides[1] ? one(this.sides[1]) : null,
      things: this.world.things.map((t) => ({ kind: t.kind, move: t.move, by: t.by, phase: t.phase, x: +t.x.toFixed(2), y: +t.y.toFixed(2), z: +t.z.toFixed(2), hp: +t.hp.toFixed(0) })),
      moves: this.on ? bendKit().order : [],
      stats: this.record(), looks: this.looks.map((l) => l.info()), device: this.input.device(),
    }
  }
}

const ALL: readonly { id: BendKitId; name: string }[] = [{ id: 'earth', name: 'Earth' }, { id: 'water', name: 'Water' }, { id: 'fire', name: 'Fire' }, { id: 'air', name: 'Air' }]
const AIM = { x: 0, z: 0, vx: 0, vz: 0 }
const IDLE: BendCtx = { grounded: true, stun: 0, live: true }
const NOTHING: AiOut = newAiOut()
const NO_EFFECT: BlowEffect = { broke: null, froze: false, freed: false, push: 1, stagger: false, guard: null, take: 1 }
