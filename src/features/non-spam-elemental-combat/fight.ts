// The rules (rules.ts) at work in a match: the player's Punch and their tick. The game's own functions run as ever; what is
// done here is done just before or after them, on the numbers they read: the chain's clock, the harm of the blow landing in
// this tick, the feet of whoever holds a charge, and `chargeNow`, from which the stance, the glow, the bar, the rising tone and
// the element's technique of a held move all come by themselves. Nothing is allocated in a tick.
import type { AudioBus } from '../../game/audio.ts'
import { CLASSES, type ClassId } from '../../game/classes.ts'
import { COMBOS, cutBlow, type ComboHit, type ComboState } from '../../game/combo.ts'
import type { Cue } from '../../game/element-sfx.ts'
import type { ElementId } from '../../game/elements.ts'
import type { GameFeel } from '../../game/feel.ts'
import { dropGuard, type GuardState } from '../../game/guard.ts'
import { heavyMove } from '../../game/heavy.ts'
import { chargeElement, chargeNow, showCharge, tellThrown, type ChargeElement } from '../../game/hold-charge.ts'
import type { Input } from '../../game/input.ts'
import type { KitRunner } from '../../game/kit-run.ts'
import type { TellKind } from '../../game/tells.ts'
import type { Release } from '../charged-techniques/release.ts'
import { FieldWays, inside, type Body, type MoveRunner } from '../charged-techniques/seam.ts'
import type { FlowRing } from './ring.ts'
import { FLOW, Flow, HELD, HeldStrike, PARRIES, PARRY_WINDOW, STRIKES, TRIANGLE, heldBack, strikeDamage, type HeldInput } from './rules.ts'

/** What is read and written of a fighter: the game's own object. */
export interface Fighter {
  readonly id: number
  readonly role: string
  readonly alive: boolean
  readonly faction: ElementId
  readonly cls: ClassId
  readonly x: number
  readonly z: number
  yaw: number
  damage: number
  readonly combo: ComboState
  readonly parries: number
  readonly guardHits: number
  readonly hitsN: number
  staggersN: number
  staggerLen: number
  sinceStagger: number
  stunT: number
  swing: number
  kx: number
  kz: number
  cast: string
  castLead: number
  castFaceT: number
  readonly grd?: GuardState
  readonly mv: { readonly y: number; readonly grounded: boolean }
}
/** What a move's runner answers each tick (the same object every time). */
export interface Drive {
  free: boolean
  x: number
  z: number
  sprint: boolean
  jump: boolean
  punch: boolean
  vx: number
  vz: number
  y: number
  yaw: number | null
  guard: boolean
  ride: boolean
  started: string | null
}
interface Breath {
  id: string | null
  stamina: number
  /** seconds since stamina was spent */
  rest: number
  /** seconds Block has been up, or -1 */
  guard: number
  /** it went up in time for a parry */
  crisp: boolean
}
interface Host {
  units(): readonly Fighter[]
  foe(a: ElementId, b: ElementId): boolean
}

const breathOf = (r: MoveRunner, i: number): Breath => inside(r).sides[i].f.state as unknown as Breath
/** What a charged blow sounds of as it goes in, and a parry of each element. */
const CUES: Readonly<Record<ChargeElement, readonly [Cue, Cue]>> = { stone: ['quake', 'grind'], flame: ['ignite', 'fireHit'], tide: ['wave', 'splash'], gale: ['blade', 'thump'] }
/** Moves that are no attack. */
const FOOTWORK: readonly string[] = ['dodge', 'break-free']
/** how long an early press is kept (s), as the game keeps its own */
const KEPT = 0.3
const TOLD = 8
const BUZZ = { loose: 14, full: [16, 12, 24], parry: [10, 16, 26], break: [18, 14, 34], stop: [12, 12, 20] }

const wrap = (a: number): number => {
  let v = a
  while (v > Math.PI) v -= Math.PI * 2
  while (v < -Math.PI) v += Math.PI * 2
  return v
}
const flat = (x: number, z: number): number => Math.sqrt(x * x + z * z)

export class Fight {
  readonly flow = new Flow()
  readonly held = new HeldStrike()
  /** what happened, for checks */
  readonly made = { timed: 0, mashed: 0, full: 0, charged: 0, feints: 0, lost: 0, broken: 0, stopped: 0, parries: 0, missed: 0 }
  on = false
  me: Fighter | null = null
  el: ChargeElement = 'stone'
  host: Host | null = null
  feel: GameFeel | null = null
  /** the Punch button as the player has it / the input it was read from */
  raw = false
  input: Input | null = null
  /** seconds without a tick of the player's */
  idle = 0
  private readonly ring: FlowRing
  private readonly audio: () => AudioBus | null
  private readonly ways = new FieldWays()
  private readonly aim = { yaw: 0, far: -1 }
  private readonly ask: HeldInput = { down: false, free: false, busy: false, stamina: 0, quick: 1 }
  /** the charged blow, as the field is told of it */
  private readonly shape = { el: 'stone' as ChargeElement, damage: 0, knock: 0, launch: 0, soak: false, k: 0, half: 0.5, fall: false }
  private readonly met = [0, 0, 0]
  private readonly spot = { x: 0, y: 0, z: 0 }
  // who is winding up a heavy blow: ids and seconds left
  private readonly toldId = new Int32Array(TOLD).fill(-1)
  private readonly toldLeft = new Float32Array(TOLD)
  private was = false
  private sinceEdge = 9
  private want = 0
  private afterBlow = 9
  private parries = 0
  private hits = 0
  private throws = 0
  private quick = 0
  private again = 0
  private yaw = 0
  private drove = false
  /** in this tick a blow lands: the foe in front of it, as they were before */
  private foe: Fighter | null = null
  private foeGuards = 0
  private struck = false
  /** the harm the game reads while it lands, and what it was */
  private lent = 0
  private own = 0
  private blow = -1

  constructor(ring: FlowRing, audio: () => AudioBus | null) {
    this.ring = ring
    this.audio = audio
  }

  /** Everything as at the start of a match. */
  reset(): void {
    this.giveBack()
    if (this.held.holds && chargeNow.match.on) showCharge(chargeNow.match, false)
    this.flow.reset()
    this.held.reset()
    this.me = this.foe = null
    this.was = this.drove = this.struck = false
    this.sinceEdge = this.afterBlow = 9
    this.want = this.quick = this.again = this.idle = 0
    this.blow = -1
    this.toldId.fill(-1)
  }

  // ---- what others tell --------------------------------------------------------------------------------------------------

  /** The buttons of the coming tick. */
  sampled(input: Input): void {
    this.input = input
    this.raw = input.attack
  }

  /** The world is held for a blow: in the tick of the player's own, it met something. */
  holds(feel: GameFeel): void {
    this.feel = feel
    this.struck = true
  }

  /** Somebody shows a blow. */
  told(id: number, kind: TellKind, hitIn: number): void {
    if ((kind !== 'heavy' && kind !== 'unblockable') || id === this.me?.id) return
    let at = 0
    for (let i = 0; i < TOLD; i++) {
      if (this.toldId[i] === id) {
        at = i
        break
      }
      if (this.toldLeft[i] < this.toldLeft[at]) at = i
    }
    this.toldId[at] = id
    this.toldLeft[at] = hitIn + 0.05
  }

  // ---- the player's tick -------------------------------------------------------------------------------------------------

  /** After the runner has said what the player's body does (`d`), before the game does it. */
  drive(r: MoveRunner, a: Fighter, riding: boolean, live: boolean, dt: number, d: Drive): void {
    const { flow, held, ask, input } = this
    const view = chargeNow.match
    const c = a.combo
    this.giveBack()
    this.idle = 0
    this.drove = true
    this.struck = false
    this.foe = null
    if (this.me !== a) {
      this.reset()
      this.me = a
      this.parries = a.parries
      this.hits = a.hitsN
      this.throws = view.throws
      this.drove = true
    }
    const body = inside(r).sides[0].f.body
    const breath = breathOf(r, 0)
    const el = (this.el = chargeElement(body.el ?? a.faction))
    const hits = COMBOS[(body.el ?? a.faction) as ElementId]
    const h = c.step >= 0 ? hits[c.step] : null

    // time goes by
    flow.step(dt, held.phase === 'charge' || held.phase === 'wind')
    this.sinceEdge += dt
    this.afterBlow = h ? 0 : this.afterBlow + dt
    if (this.quick > 0) this.quick -= dt
    if (this.again > 0) this.again -= dt
    if (this.want > 0) this.want -= dt
    for (let i = 0; i < TOLD; i++) if (this.toldLeft[i] > 0) this.toldLeft[i] -= dt

    // what was done to them
    if (a.parries > this.parries && live) this.parried(a, el, breath)
    this.parries = a.parries
    const hurt = a.hitsN > this.hits
    this.hits = a.hitsN
    if (hurt) flow.broken()

    // the button
    const down = this.raw && live
    const edge = (down && !this.was) || (d.punch && live && this.sinceEdge > 0.05)
    this.was = down
    if (edge) {
      this.sinceEdge = 0
      if (held.holds) this.want = KEPT
      else {
        const t = flow.press(h ? c.t : -1, h ? h.hitAt : 0, h ? h.dur : 0, this.afterBlow)
        if (t === 'timed') this.made.timed++
        else if (t === 'mashed') {
          this.made.mashed++
          if (flow.hot === 1 && flow.heat < 3) this.audio()?.element('rustle', 0.35)
        }
      }
    }

    // another move, and what holding its button cost
    if (view.throws !== this.throws) {
      this.throws = view.throws
      breath.stamina = Math.max(0, breath.stamina - HELD.move * view.thrown)
      breath.rest = 0
    }
    if (d.started && !FOOTWORK.includes(d.started)) {
      flow.other()
      if (flow.level === FLOW.full) this.full(breath, el, a.x, a.z)
    }

    // Punch held
    const gone = !live || !a.alive || a.stunT > 0 || !!d.started || view.on || riding || !a.mv.grounded
    if (gone || hurt || ((d.jump || d.guard) && (held.phase !== 'rest' || held.givesWay))) this.lose(a)
    ask.down = down
    ask.free = d.free && !gone && !hurt && !d.jump && !d.guard && !input?.heavy
    ask.busy = !!h && c.t < h.hitAt
    ask.stamina = breath.stamina
    ask.quick = this.quick > 0 ? PARRIES[el].quick : 1
    const now = held.step(dt, el, ask)
    if (now === 'begin') {
      cutBlow(c, hits)
      this.yaw = a.yaw
    } else if (now === 'dry') this.audio()?.deny()
    else if (now === 'feint') this.made.feints++
    if (held.holds) this.stand(r, a, d, dt, breath, el, now)
    else if (h) {
      // hot hands are slow (but a blow that is over in this tick is over)
      const step = dt / CLASSES[a.cls].period
      if (h.dur - c.t > step) c.t = heldBack(c.t, h.hitAt, step, flow.speed)
      if (c.t < h.hitAt && c.t + step >= h.hitAt) this.lands(a)
    }
    // (a button held down is a charge, not a string of blows: the game is told of the press alone; and while they stand in the
    // stance it stays down, or Auto block would hold a guard for them)
    if (!input || !live) return
    if (held.holds) input.attack = true
    else if (this.want > 0 && live && now !== 'over') {
      input.attack = true
      this.want = 0
    } else if (!edge) input.attack = false
  }

  /** They charge, wind up or stand after it. */
  private stand(r: MoveRunner, a: Fighter, d: Drive, dt: number, breath: Breath, el: ChargeElement, now: string): void {
    const { held, ways, aim } = this
    const view = chargeNow.match
    if (held.phase !== 'rest' || now === 'blow') {
      if (ways.at(r)) {
        ways.aim(aim)
        const way = wrap(aim.yaw - this.yaw)
        const most = (held.phase === 'charge' ? 7 : 3) * dt
        this.yaw += way > most ? most : way < -most ? -most : way
      }
      breath.rest = 0
    }
    d.free = d.ride = d.sprint = d.jump = d.punch = false
    d.vx = d.vz = 0
    d.y = -1
    d.yaw = this.yaw
    if (held.phase === 'charge') {
      breath.stamina = Math.max(0, breath.stamina - held.drink)
      showCharge(view, true, el, held.level, this.yaw)
    } else if (now === 'loose') {
      const s = STRIKES[el]
      showCharge(view, false)
      tellThrown(view, el, held.level)
      this.throws = view.throws
      a.cast = heavyMove(ELEMENT[el], 'neutral').clip
      a.castLead = s.wind
      a.castFaceT = s.wind + 0.2
      this.audio()?.element('pull', 0.3 + 0.4 * held.level)
      this.feel?.buzz(BUZZ.loose)
      this.made.charged++
    } else if (now === 'feint') showCharge(view, false)
    else if (now === 'blow') {
      const s = STRIKES[el]
      view.blows++
      this.blow = held.level
      a.kx += Math.sin(this.yaw) * s.lunge
      a.kz += Math.cos(this.yaw) * s.lunge
    }
  }

  /** (That nothing charges any more has been told by the runner itself, before us in this tick.) */
  private lose(a: Fighter): void {
    if (!this.held.holds || !this.held.lose()) return
    this.made.lost++
    this.ring.pulse('stop', this.el, a.x, a.z)
  }

  /** A blow of the chain lands in this tick: whom it is for, and how hard it is. */
  private lands(a: Fighter): void {
    this.foe = this.nearest(a, 6)
    this.foeGuards = this.foe ? this.foe.guardHits + this.foe.parries : 0
    this.own = a.damage
    a.damage *= this.flow.damage
    this.lent = a.damage
  }
  private giveBack(): void {
    if (this.lent && this.me && this.me.damage === this.lent) this.me.damage = this.own
    this.lent = 0
  }

  /** One on one the runner deals the blow out itself, from the blow's own numbers. */
  punch(a: unknown, h: ComboHit): number {
    const was = h.damage
    if (a === this.me) h.damage = was * this.flow.damage
    return was
  }

  // ---- after everybody has moved ------------------------------------------------------------------------------------------

  /** Before the field's own step, which deals out what has been struck by then. */
  step(r: MoveRunner): void {
    this.giveBack()
    const a = this.me
    if (!this.drove || !a) return
    this.drove = false
    const c = a.combo
    if (this.blow >= 0) {
      const level = this.blow
      this.blow = -1
      this.strike(r, a, level)
      return
    }
    if (c.connected >= 0) this.landed(r, a)
    if (c.started >= 0) this.flow.strike()
  }

  private landed(r: MoveRunner, a: Fighter): void {
    const { flow, foe } = this
    if (!this.struck) return flow.broken() // into the air
    if (foe && foe.guardHits + foe.parries > this.foeGuards) return flow.broken() // a guard beats a strike
    if (foe && this.again <= 0) {
      for (let i = 0; i < TOLD; i++) {
        if (this.toldId[i] !== foe.id || this.toldLeft[i] <= 0) continue
        // a strike beats a guard-break
        this.toldLeft[i] = 0
        this.again = TRIANGLE.again
        foe.stunT = Math.max(foe.stunT, TRIANGLE.held)
        foe.swing = -1
        this.made.stopped++
        this.ring.pulse('stop', this.el, foe.x, foe.z)
        this.audio()?.element('crumble', 0.5, this.at(foe.x, foe.z))
        this.feel?.buzz(BUZZ.stop)
        break
      }
    }
    if (flow.level === FLOW.full) this.full(breathOf(r, 0), this.el, foe ? foe.x : a.x, foe ? foe.z : a.z)
  }

  /** The third of a clean flow. */
  private full(breath: Breath, el: ChargeElement, x: number, z: number): void {
    this.made.full++
    breath.stamina = Math.min(100, breath.stamina + FLOW.back)
    this.ring.pulse('full', el, x, z)
    this.feel?.hitStop(FLOW.hold)
    this.feel?.buzz(BUZZ.full)
    this.audio()?.element(CUES[el][1], 0.55)
  }

  /** The charged blow: whoever stands in front of it, a guard or none. */
  private strike(r: MoveRunner, a: Fighter, level: number): void {
    const { ways, shape, flow, met } = this
    if (!ways.at(r) || !ways.me) return
    const el = this.el
    const s = STRIKES[el]
    const { me, bodies } = ways
    const reach = HELD.reach + HELD.longer * level
    const sin = Math.sin(this.yaw)
    const cos = Math.cos(this.yaw)
    flow.other()
    shape.el = el
    shape.knock = s.knock * (0.5 + 0.5 * level)
    shape.launch = s.launch * level
    shape.soak = s.soak
    shape.k = level < 0.5 ? level : 1 // (from half a charge on it is a heavy blow)
    // (one on one the runner's blows have numbers of their own; in the open a blow is as hard as whoever strikes it)
    const scale = inside(r).sides.length > 1 ? 1 : a.damage / HELD.unit
    let n = 0
    // the nearest first
    while (n < HELD.most) {
      let best: Body | null = null
      let far = reach
      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i]
        if (b.side === me.side || !b.alive || b.immune || b.y > 1.8) continue
        let had = false
        for (let k = 0; k < n; k++) had ||= met[k] === b.id
        if (had) continue
        const dx = b.x - me.x
        const dz = b.z - me.z
        const d = flat(dx, dz)
        if (d - b.r >= far || (d > 0.4 && (dx * sin + dz * cos) / d < HELD.wide)) continue
        far = d - b.r
        best = b
      }
      if (!best) break
      met[n++] = best.id
      const dx = best.x - me.x
      const dz = best.z - me.z
      const thing = !!(best as { thing?: boolean }).thing || best.r > 1.4
      if (!thing && ways.free(shape as unknown as Release, me.x, me.z, best.x, best.z) < 1) continue // (a wall took it)
      shape.damage = strikeDamage(el, level) * scale * flow.damage * (this.opens(r, best, el) ? HELD.through : 1)
      ways.hit(shape as unknown as Release, best, dx || sin, dz || cos)
    }
    const audio = this.audio()
    audio?.element(CUES[el][0], 0.45 + 0.5 * level)
    this.ring.pulse('loose', el, a.x + sin * 0.8, a.z + cos * 0.8)
    if (!n) {
      this.made.missed++
      this.held.missed()
      return flow.broken()
    }
    this.feel?.hitStop(0.05 + 0.05 * level)
    this.feel?.addTrauma(0.2 + 0.25 * level)
    if (flow.level === FLOW.full) this.full(breathOf(r, 0), el, a.x, a.z)
  }

  /** A guard-break beats a guard, one that went up in time too. */
  private opens(r: MoveRunner, b: Body, el: ChargeElement): boolean {
    const me = this.me!
    const to = wrap(Math.atan2(me.x - b.x, me.z - b.z) - b.yaw)
    if (to > 1.3 || to < -1.3) return false
    const { sides } = inside(r)
    if (sides.length > 1) {
      const s = breathOf(r, 1)
      if (s.guard < 0) return false
      // (with no breath left behind it the game breaks it by itself: word, sound and stagger)
      s.stamina = 0
      s.crisp = false
    } else {
      const f = this.unit(b.id)
      if (!f?.grd?.holding) return false
      dropGuard(f.grd)
      f.stunT = Math.max(f.stunT, HELD.open)
      f.staggerLen = HELD.open
      f.staggersN++
      f.sinceStagger = 0
      f.swing = -1
      this.audio()?.guardBreak(f.faction, this.at(b.x, b.z))
      this.feel?.onClash(0, 0.3)
    }
    this.made.broken++
    this.ring.pulse('break', el, b.x, b.z)
    this.feel?.buzz(BUZZ.break)
    return true
  }

  /** A blow turned away in time. */
  private parried(a: Fighter, el: ChargeElement, breath: Breath): void {
    const p = PARRIES[el]
    this.made.parries++
    this.flow.parried()
    this.quick = PARRY_WINDOW
    breath.stamina = Math.min(100, breath.stamina + p.back)
    this.ring.pulse('parry', el, a.x + Math.sin(a.yaw) * 0.6, a.z + Math.cos(a.yaw) * 0.6)
    this.audio()?.element(CUES[el][1], 0.4)
    this.feel?.buzz(BUZZ.parry)
    const by = this.nearest(a, 4.5)
    if (!by || by.cls === undefined) return
    by.stunT += p.stun
    if (!p.push) return
    const dx = by.x - a.x
    const dz = by.z - a.z
    const d = flat(dx, dz) || 1
    by.kx += (dx / d) * p.push
    by.kz += (dz / d) * p.push
  }

  // ---- who stands where ---------------------------------------------------------------------------------------------------

  private at(x: number, z: number): { x: number; y: number; z: number } {
    this.spot.x = x
    this.spot.y = 1
    this.spot.z = z
    return this.spot
  }

  private unit(id: number): Fighter | null {
    const all = this.host?.units()
    if (all) for (let i = 0; i < all.length; i++) if (all[i].id === id) return all[i]
    return null
  }

  /** The nearest of their foes within `far` metres; one in front counts as nearer. */
  private nearest(a: Fighter, far: number): Fighter | null {
    const { host } = this
    if (!host) return null
    const all = host.units()
    let best: Fighter | null = null
    let least = far
    for (let i = 0; i < all.length; i++) {
      const f = all[i]
      if (f === a || !f.alive || !host.foe(a.faction, f.faction)) continue
      const dx = f.x - a.x
      const dz = f.z - a.z
      const d = flat(dx, dz)
      if (d >= far) continue
      const k = d + ((dx * Math.sin(a.yaw) + dz * Math.cos(a.yaw)) < 0.3 * d ? 2 : 0)
      if (k >= least) continue
      least = k
      best = f
    }
    return best
  }

  // ---- a frame -----------------------------------------------------------------------------------------------------------

  /** Whether a press would be in time now. */
  get timely(): boolean {
    const c = this.me?.combo
    if (!c || c.step < 0 || this.flow.asked) return false
    const h = COMBOS[ELEMENT[this.el]][c.step]
    return c.t >= h.hitAt - FLOW.early
  }

  draw(dt: number, calm: boolean): void {
    const { me, flow } = this
    // (the storm, the older buttons: their tick is somebody else's)
    if (me && (this.idle += dt) > 0.25) this.reset()
    const on = this.on && !!me?.alive && me.mv.grounded && (flow.level > 0 || flow.hot > 0) && !chargeNow.match.on
    this.ring.update(dt, this.el, me ? me.x : 0, me ? me.z : 0, on, flow.level, flow.hot, this.timely, calm)
  }

  kit(kit: KitRunner): void {
    this.host = (kit as unknown as { host: Host }).host
  }
}

const ELEMENT: Readonly<Record<ChargeElement, ElementId>> = { stone: 'earth', flame: 'fire', tide: 'water', gale: 'air' }
