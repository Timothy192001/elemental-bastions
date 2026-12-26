// The computer's fighters of an arena fight, one mind each: what they begin is seen, paid for and remembered, and what
// they may begin next is held back by their own waits (every fighter counts down until it may strike, and until it may
// use its element). Nothing is decided in their place: a wait let go is a chance, and the game's own brain takes it.
import { CombatRunner } from '../../game/combat-run.ts'
import { DUEL_ELEMENT } from '../../game/duel-pace.ts'
import { ChargeRunner } from '../../game/element-charge-run.ts'
import { ELEMENTS, type ElementId } from '../../game/elements.ts'
import { KitRunner, type KitHost } from '../../game/kit-run.ts'
import { TechniqueRunner } from '../../game/techniques-run.ts'
import { beside } from '../elemental-surge-ult/beside.ts'
import { around, follow } from './listen.ts'
import { MIND, Mind, TEAM_POWER, type Family } from './rules.ts'

/** What is used here of a fighter (`interface Fighter` in game.ts). */
export interface Body {
  id: number
  faction: ElementId
  role: string
  x: number
  z: number
  yaw: number
  alive: boolean
  hp: number
  maxHp: number
  damage: number
  swing: number
  cooldown: number
  stunT: number
  downT: number
  cast: string
  castFaceT: number
  kitCd: number
  techCd: number
  chargeCd: number
  mv: { y: number; grounded: boolean }
}

interface Host { units(): readonly Body[]; foe(a: ElementId, b: ElementId): boolean }

interface Seen {
  body: Body
  mind: Mind
  /** the two waits of the game's that have no name of their own here: until any element move, until it thinks of one */
  any: string
  think: string
  swing: number
  face: number
  sinceBlow: number
  drawn: number
  /** it has just charged across the ring (the game sets that wait anew after telling of it) */
  charged: boolean
  /** seconds it has been ready to show an element move, and another of its side had the turn */
  waited: number
  /** its strength as the game gave it, and as it was left here */
  base: number
  set: number
}

/** A wait that is held never runs out within a tick. */
const HELD = 0.12
/** a run of blows is over when the next one does not come within this (s) */
const RUN = 1.2

/** The name of the wait until a fighter next thinks of its element, by its ending; the wait for the move itself is its twin. */
const THINK = 'ThinkT'
const thinkOf = (b: Body): string => Object.keys(b).find((k) => k.endsWith(THINK)) ?? THINK

export interface FoesTold {
  tell(b: Body, seconds: number): void
  winded(b: Body): void
}

export class Foes {
  /** the running game's fighters; kept from match to match */
  host: Host | null = null
  /** held in practice */
  on = false
  skill = 'samurai'
  private readonly told: FoesTold
  private readonly seen = new Map<number, Seen>()
  private team = false
  /** seconds until a side may show its next element move */
  private readonly turn: Record<ElementId, number> = { earth: 0, water: 0, fire: 0, air: 0 }
  private readonly now = { stunned: false, free: false, near: false }
  private readonly offs: (() => void)[] = []
  private readonly wrapped = new Set<object>()
  /** what began, for checks */
  readonly log: { id: number; move: string; again: number }[] = []

  constructor(told: FoesTold) {
    this.told = told
    const kit = (move: string) => (self: KitRunner, [c]: readonly unknown[], result: unknown): void => {
      this.meet(self)
      if (result !== false) this.began((c as Body).id, 'kit', move)
    }
    const K = KitRunner.prototype
    this.offs.push(
      follow(K, 'clear', (self) => this.meet(self)),
      beside(K, 'update', (self) => this.meet(self)),
      beside(TechniqueRunner.prototype, 'update', (self) => this.meet(self)),
      follow(K, 'wall', kit('wall')),
      follow(K, 'launchWall', kit('wall off')),
      follow(K, 'control', kit('control')),
      follow(K, 'utility', kit('utility')),
      follow(TechniqueRunner.prototype, 'start', (_s, [c, id]) => this.began(c.id, 'tech', id)),
      follow(ChargeRunner.prototype, 'start', (_s, [c]) => this.began(c.id, 'charge', 'charge')),
      follow(CombatRunner.prototype, 'event', (_s, [kind, by]) => {
        if (kind === 'heavy') this.began(by, 'heavy', 'heavy')
      }),
      // (both fighters are set back on their marks as a round begins)
      follow(CombatRunner.prototype, 'resetFighter', (_s, [id]) => this.forget(id)),
    )
  }

  /** The runner's door to the game: whose hits go through it are weighed there. */
  private meet(runner: KitRunner | TechniqueRunner): void {
    const host = (runner as unknown as { host?: KitHost }).host
    if (!host || this.wrapped.has(host)) return
    this.wrapped.add(host)
    if (runner instanceof KitRunner) this.host = host as unknown as Host
    this.offs.push(around(host, 'hit', (own) => (self, [victim, caster, damage, o]) => {
      const s = this.on ? this.seen.get(caster.id) : undefined
      return own(self, [victim, caster, s ? damage * s.mind.cast * this.of(s) : damage, o])
    }))
  }

  private of(s: Seen): number {
    return this.team ? TEAM_POWER[s.body.faction] : 1
  }

  private began(id: number, family: Family, move: string): void {
    const s = this.on ? this.seen.get(id) : undefined
    if (!s) return
    const again = s.mind.began(family, move, Math.random())
    if (this.log.length < 400) this.log.push({ id, move, again })
    // the next one is of another kind: this kind stays shut, the other opens
    if (family === 'kit' && s.body.techCd > 1) s.body.techCd = 1
    if (family === 'tech' && s.body.kitCd > 1) s.body.kitCd = 1
    if (family === 'charge' && this.team) s.charged = true
    s.face = Math.max(s.face, 9) // (already counted)
  }

  /** Its blow was parried. */
  parried(id: number): void {
    this.seen.get(id)?.mind.parried()
  }

  private forget(id: number): void {
    const s = this.seen.get(id)
    if (s && s.body.damage === s.set) s.body.damage = s.base
    this.seen.delete(id)
  }

  /** Before a frame's ticks: whoever has just come onto the field is held from their first tick on. */
  ready(): void {
    if (!this.on || !this.host) return
    this.meetAll(this.host.units())
  }

  /** The end of a tick of the game's. */
  step(dt: number): void {
    if (!this.on || !this.host) return
    const units = this.host.units()
    this.meetAll(units)
    const { turn } = this
    turn.earth -= dt
    turn.water -= dt
    turn.fire -= dt
    turn.air -= dt
    for (const b of units) {
      const s = this.seen.get(b.id)
      if (s && b.alive) this.one(s, units, dt)
    }
  }

  private meetAll(units: readonly Body[]): void {
    let n = 0
    for (const b of units) if (b.alive && b.role !== 'player') n++
    if (n > 1 && !this.team) {
      // (a team fight begins as a duel, and its fighters come a moment later)
      this.team = true
      this.seen.forEach((_s, id) => this.forget(id))
    }
    for (const b of units) if (b.alive && b.role !== 'player' && this.seen.get(b.id)?.body !== b) this.take(b)
  }

  private take(b: Body): void {
    const think = thinkOf(b)
    const s: Seen = {
      body: b, mind: new Mind(!this.team, this.skill, Math.random()), think, any: think.replace(THINK, 'Cd'),
      swing: b.swing, face: b.castFaceT, sinceBlow: 9, drawn: 0, charged: false, waited: 0, base: b.damage, set: b.damage,
    }
    this.seen.set(b.id, s)
    if (this.team) {
      // the player has a duellist's health: so have the others, in place of a captain's on the field
      const k = DUEL_ELEMENT[b.faction].health / ELEMENTS[b.faction].playerHp
      b.maxHp *= k
      b.hp *= k
      b.chargeCd = MIND.grace + MIND.charge + 3 * Math.random()
    }
    this.hold(s)
  }

  /** What may not begin yet waits. */
  private hold(s: Seen): void {
    const { body: b, mind } = s
    const waits = b as unknown as Record<string, number>
    // (a wall hurts whoever touches it: none in the opening grace either)
    if (mind.grace > 0) b.kitCd = Math.max(b.kitCd, HELD)
    if (!mind.strikes) {
      b.cooldown = Math.max(b.cooldown, HELD)
      b.chargeCd = Math.max(b.chargeCd, HELD)
    }
    if (!mind.casts) waits[s.any] = Math.max(waits[s.any], HELD)
    else if (!mind.paced) waits[s.any] = waits[s.think] = 0
    if (mind.shut > 0) {
      if (mind.last === 'kit') b.kitCd = Math.max(b.kitCd, HELD)
      else if (mind.last === 'tech') b.techCd = Math.max(b.techCd, HELD)
    }
  }

  private one(s: Seen, units: readonly Body[], dt: number): void {
    const { body: b, mind } = s
    s.sinceBlow += dt
    if (b.swing >= 0 && (s.swing < 0 || b.swing < s.swing)) {
      if (s.sinceBlow > RUN) {
        this.began(b.id, 'fists', 'fists')
        s.drawn = this.team ? MIND.drawn : 0
      } else mind.blow()
      s.sinceBlow = 0
    }
    // the first blow is drawn back long enough to be read (one on one the Duel does that itself)
    if (s.drawn > 0) {
      s.drawn -= dt
      if (b.swing >= 0) b.swing = Math.min(b.swing, 0.02)
      else s.drawn = 0
    }
    s.swing = b.swing
    // (the kit and the great moves have been counted as they began: what is left is thrown by hand)
    if (s.face >= 9) s.face = b.castFaceT
    else if (b.castFaceT > s.face + 0.1) {
      this.began(b.id, 'throw', b.cast || 'throw')
      s.face = b.castFaceT
    } else s.face = b.castFaceT

    const { now } = this
    now.stunned = b.stunT > 0 || b.downT >= 0
    now.free = !now.stunned && b.swing < 0 && b.mv.grounded
    now.near = this.reaches(b, units)
    if (this.team) {
      s.waited = mind.waits && now.free && now.near ? s.waited + dt : 0
      if (now.near) now.near = this.turn[b.faction] <= 0 && this.first(s)
    }
    const news = mind.step(dt, now)
    if (news === 'tell') {
      this.turn[b.faction] = MIND.turn
      s.waited = 0
      this.told.tell(b, mind.left)
    } else if (news === 'winded') this.told.winded(b)

    if (s.charged) {
      s.charged = false
      b.chargeCd = Math.max(b.chargeCd, MIND.charges)
    }
    this.hold(s)
    if (b.damage !== s.set) s.base = b.damage
    s.set = b.damage = s.base * mind.power * this.of(s)
  }

  /** Nobody of its side has waited longer. */
  private first(s: Seen): boolean {
    for (const o of this.seen.values()) if (o.body.alive && o.body.faction === s.body.faction && o.waited > s.waited + 1e-6) return false
    return true
  }

  private reaches(b: Body, units: readonly Body[]): boolean {
    for (const o of units) {
      if (!o.alive || !this.host!.foe(o.faction, b.faction)) continue
      const dx = o.x - b.x
      const dz = o.z - b.z
      if (dx * dx + dz * dz < MIND.reach * MIND.reach) return true
    }
    return false
  }

  minds(): { id: number; energy: number; phase: string; winded: boolean; power: number; cast: number }[] {
    return [...this.seen.values()].map(({ body, mind: m }) => ({ id: body.id, energy: Math.round(m.energy), phase: m.phase, winded: m.winded, power: m.power, cast: m.cast }))
  }

  /** The fight is over: everybody as they were. */
  clear(): void {
    this.on = this.team = false
    this.turn.earth = this.turn.water = this.turn.fire = this.turn.air = 0
    for (const id of [...this.seen.keys()]) this.forget(id)
    this.log.length = 0
  }

  dispose(): void {
    this.clear()
    for (const off of this.offs.reverse()) off()
    this.offs.length = 0
    this.wrapped.clear()
    this.host = null
  }
}
