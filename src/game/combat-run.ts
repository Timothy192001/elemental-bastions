// Combat depth Step 3: the CombatRunner, like KitRunner (kit-run.ts): the one place the new combat rules (balance,
// perfect parry / dodge, heavies, juggles, auras, Surge, Endings, perils, standoffs) are run each tick. It talks to
// the game only through a small CombatHost that game.ts builds (`fightHost()`), so it never reaches into game.ts.
// Built in game.ts as `this.fight` (`this.combat` was already the damage numbers, combat-text.ts).
//
// Step 3 is the shell: it finds the combat target each tick (combat-target.ts), keeps an event list for tests and
// the HUD, and does nothing else. Later steps add their rules here.

import type { ElementId } from './elements.ts'
import { combatTarget, type TargetFoe } from './combat-target.ts'
import { makeShed, stepShed, canShed, useShed, type ShedState } from './evade.ts'
import { addBalance, canSafetyRoll, endBreak, hitBalance, isBroken, makeBalance, parryBalance, share, stepBalance, type BalanceKind, type BalanceState } from './balance.ts'

/** What the runner sees of a fighter (a snapshot the host fills; the runner never keeps one past a tick). */
export interface CombatUnit {
  id: number
  faction: ElementId
  x: number
  z: number
  yaw: number
  alive: boolean
  hp: number
  maxHp: number
  player: boolean
  /** Step 5: which balance bar the fighter has, and what it is doing now (for recovery) */
  kind: BalanceKind
  guarding: boolean
  attacking: boolean
  staggered: boolean
}

export interface CombatStrike {
  damage: number
  knock: number
  burn: number
  burnDps: number
  slow: number
}

/** The game's side: everything the runner may ask for. Ids are Fighter ids. */
export interface CombatHost {
  /** fighters alive or not (the host may reuse the array between calls) */
  units(): readonly CombatUnit[]
  player(): CombatUnit | null
  foe(a: ElementId, b: ElementId): boolean
  camYaw(): number
  /** the lock-on target's id once look-and-move's lock-on is merged (-1 = none) */
  locked(): number
  hurt(victim: number, attacker: number | null, strike: CombatStrike, opts?: { unblockable?: boolean }): void
  stagger(id: number, seconds: number): void
  launch(id: number, up: number): void
  push(id: number, x: number, z: number, strength: number): void
  shake(trauma: number): void
  hitStop(seconds: number): void
  /** world slow motion: time scale for `seconds` of real time (the host applies Reduce motion) */
  slowMo(scale: number, seconds: number): void
  /** a floating word over a point */
  text(x: number, y: number, z: number, word: string, color: string): void
  sfx(cue: string): void
  /** Step 5: the fighter's balance broke: stop it for `seconds` (no attack, block or dodge) */
  broken(id: number, seconds: number, by?: number): void
}

/** Step 6: a boost on a fighter's next melee hit, for `left` s */
export interface CombatBonus {
  kind: string
  left: number
  /** damage multiplier, extra balance, and whether a block stops it */
  dmg: number
  bal: number
  unblockable: boolean
}

export interface CombatEvent {
  t: number
  kind: string
  by: number
  on: number
  note?: string
}

export class CombatRunner {
  /** the player's combat target (-1 = none), refreshed every update */
  target = -1
  /** the new fighting is on in this match (game.ts sets it every frame); off: no Balance, Shed Step or rewards */
  depth = true
  /** recent events, newest last (tests and the HUD read it; capped) */
  readonly events: CombatEvent[] = []
  private time = 0
  private foes: TargetFoe[] = []

  private host: CombatHost
  /** Step 6: a fighter's next melee hit is boosted (riposte after a perfect parry, counter after a perfect dodge) */
  readonly bonus = new Map<number, CombatBonus>()
  /** Step 6: seconds of hit armour left (Earth's perfect parry): hits land but do not push or stagger */
  readonly armour = new Map<number, number>()
  /** Step 8: Shed Step pips by fighter id (made when first asked for) */
  readonly shed = new Map<number, ShedState>()
  /** Step 5: balance bars by fighter id (made on the first balance damage) */
  readonly bal = new Map<number, BalanceState>()

  constructor(host: CombatHost) {
    this.host = host
  }

  update(dt: number): void {
    this.time += dt
    this.stepBalances(dt)
    this.stepTimers(dt)
    const p = this.host.player()
    if (!p || !p.alive) {
      this.target = -1
      return
    }
    const foes = this.foes
    foes.length = 0
    for (const u of this.host.units()) {
      if (u.id === p.id || !u.alive || !this.host.foe(p.faction, u.faction)) continue
      foes.push({ id: u.id, x: u.x, z: u.z, alive: true })
    }
    const next = combatTarget(foes, p.x, p.z, this.host.camYaw(), this.host.locked())
    if (next !== this.target) this.event(next >= 0 ? 'target' : 'untarget', p.id, next >= 0 ? next : this.target)
    this.target = next
  }

  // Step 6: bonus windows and hit armour ---------------------------------------------------------------------------
  private stepTimers(dt: number): void {
    for (const s of this.shed.values()) stepShed(s, dt)
    for (const [id, b] of this.bonus) {
      b.left -= dt
      if (b.left <= 0) this.bonus.delete(id)
    }
    for (const [id, t] of this.armour) {
      if (t - dt <= 0) this.armour.delete(id)
      else this.armour.set(id, t - dt)
    }
  }

  /** Boost the fighter's next melee hit for `seconds`. */
  grantBonus(id: number, kind: string, seconds: number, dmg: number, bal: number, unblockable: boolean): void {
    if (!this.depth) return
    this.bonus.set(id, { kind, left: seconds, dmg, bal, unblockable })
    this.event(kind + '-ready', id, -1)
  }

  /** The fighter's boost, used up (null if none is live). */
  takeBonus(id: number): CombatBonus | null {
    const b = this.bonus.get(id)
    if (!b) return null
    this.bonus.delete(id)
    this.event(b.kind, id, -1)
    return b
  }

  /** Step 8: Shed pips left (3 for a fighter that never shed) */
  shedPips(id: number): number {
    return this.shed.get(id)?.pips ?? 3
  }

  /** Step 8: may this fighter shed now (in hit-stun, a pip left, not broken)? If so, spend the pip. */
  trySpendShed(id: number, hitStunned: boolean): boolean {
    if (!this.depth) return false
    let s = this.shed.get(id)
    if (!s) {
      s = makeShed()
      this.shed.set(id, s)
    }
    if (!canShed(s, hitStunned, this.isBroken(id))) return false
    useShed(s)
    return true
  }

  /** combat-depth 35: a new Duel round: Balance and Shed pips back to fresh */
  resetFighter(id: number): void {
    this.bal.delete(id)
    this.shed.delete(id)
  }

  /** combat-depth 28: an Ending Strike refills Shed pips */
  refillShed(id: number, pips: number): void {
    const s = this.shed.get(id)
    if (s) s.pips = Math.min(3, s.pips + pips)
  }

  /** combat-depth 28: the Ending Strike ends the victim's break */
  endBreakOf(id: number): void {
    const b = this.bal.get(id)
    if (b && isBroken(b)) endBreak(b)
  }

  giveArmour(id: number, seconds: number): void {
    this.armour.set(id, Math.max(this.armour.get(id) ?? 0, seconds))
  }

  hasArmour(id: number): boolean {
    return (this.armour.get(id) ?? 0) > 0
  }

  // Step 5: balance ----------------------------------------------------------------------------------------------
  private stepBalances(dt: number): void {
    if (this.bal.size === 0) return
    for (const u of this.host.units()) {
      const b = this.bal.get(u.id)
      if (!b) continue
      if (!u.alive) {
        this.bal.delete(u.id)
        this.shed.delete(u.id)
        continue
      }
      stepBalance(b, dt, { guarding: u.guarding, attacking: u.attacking, staggered: u.staggered && !isBroken(b), hpShare: u.maxHp > 0 ? u.hp / u.maxHp : 1 })
    }
  }

  private barOf(u: { id: number; kind: BalanceKind; player: boolean }): BalanceState {
    let b = this.bal.get(u.id)
    if (!b || b.kind !== u.kind) {
      b = makeBalance(u.kind, u.player)
      this.bal.set(u.id, b)
    }
    return b
  }

  private land(b: BalanceState, victim: number, by: number, amount: number, how: 'hit' | 'block' | 'parry'): boolean {
    if (!this.depth) return false
    if (!addBalance(b, amount, how)) return false
    this.event('broken', by, victim)
    this.host.broken(victim, b.brokenLen, by)
    return true
  }

  /** A hit (clean or blocked) of `damage` from a fighter whose base damage is `baseDamage`. Returns true if it broke the victim. */
  balanceHit(victim: { id: number; kind: BalanceKind; player: boolean }, by: number, el: ElementId, damage: number, baseDamage: number, blocked: boolean, extra = 0): boolean {
    return this.land(this.barOf(victim), victim.id, by, hitBalance(el, damage, baseDamage) + extra, blocked ? 'block' : 'hit')
  }

  /** A parry: `defender` parried `attacker` (perfect or not, a heavy or not). */
  balanceParry(defender: { id: number; kind: BalanceKind; player: boolean }, attacker: { id: number; kind: BalanceKind; player: boolean } | null, perfect: boolean, heavy: boolean): void {
    const p = parryBalance(perfect, heavy)
    if (p.defender > 0) this.land(this.barOf(defender), defender.id, attacker?.id ?? -1, p.defender, 'hit')
    if (attacker) this.land(this.barOf(attacker), attacker.id, defender.id, p.attacker, 'parry')
  }

  /** Balance damage put straight on a fighter (Read Counter, riposte extras). */
  balanceAdd(victim: { id: number; kind: BalanceKind; player: boolean }, by: number, amount: number): boolean {
    return this.land(this.barOf(victim), victim.id, by, amount, 'hit')
  }

  isBroken(id: number): boolean {
    const b = this.bal.get(id)
    return !!b && isBroken(b)
  }

  /** seconds of the break left (0 = not broken) */
  brokenLeft(id: number): number {
    return this.bal.get(id)?.brokenT ?? 0
  }

  /** 0..1 fill (0 for a fighter with no bar yet) */
  balanceShare(id: number): number {
    const b = this.bal.get(id)
    return b ? share(b) : 0
  }

  /** The player's safety roll out of a break: true (and the break ends) if it is allowed now. */
  safetyRoll(id: number): boolean {
    const b = this.bal.get(id)
    if (!b || !canSafetyRoll(b)) return false
    endBreak(b)
    this.event('safety-roll', id, id)
    return true
  }

  /** combat-depth 35: events the player made this match, by kind (the Duel's end screen) */
  readonly mine = new Map<string, number>()
  playerId = -1

  event(kind: string, by: number, on: number, note?: string): void {
    if (by === this.playerId && by >= 0) this.mine.set(kind, (this.mine.get(kind) ?? 0) + 1)
    if (this.events.length >= 200) this.events.shift()
    const e: CombatEvent = { t: +this.time.toFixed(3), kind, by, on }
    if (note) e.note = note
    this.events.push(e)
  }

  clear(): void {
    this.mine.clear()
    this.target = -1
    this.events.length = 0
    this.bal.clear()
    this.bonus.clear()
    this.armour.clear()
    this.shed.clear()
    this.time = 0
  }

  info() {
    const bal: Record<number, { v: number; broken: number; breaks: number }> = {}
    for (const [id, b] of this.bal) bal[id] = { v: +b.value.toFixed(1), broken: +b.brokenT.toFixed(2), breaks: b.breaks }
    return { target: this.target, events: this.events.length, last: this.events.slice(-5), bal }
  }
}
