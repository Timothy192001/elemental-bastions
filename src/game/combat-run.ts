// Combat depth Step 3: the CombatRunner, like KitRunner (kit-run.ts): the one place the new combat rules (balance,
// perfect parry / dodge, heavies, juggles, auras, Surge, Endings, perils, standoffs) are run each tick. It talks to
// the game only through a small CombatHost that game.ts builds (`fightHost()`), so it never reaches into game.ts.
// Built in game.ts as `this.fight` (`this.combat` was already the damage numbers, combat-text.ts).
//
// Step 3 is the shell: it finds the combat target each tick (combat-target.ts), keeps an event list for tests and
// the HUD, and does nothing else. Later steps add their rules here.

import type { ElementId } from './elements.ts'
import { combatTarget, type TargetFoe } from './combat-target.ts'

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
  /** recent events, newest last (tests and the HUD read it; capped) */
  readonly events: CombatEvent[] = []
  private time = 0
  private foes: TargetFoe[] = []

  private host: CombatHost

  constructor(host: CombatHost) {
    this.host = host
  }

  update(dt: number): void {
    this.time += dt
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

  event(kind: string, by: number, on: number, note?: string): void {
    if (this.events.length >= 200) this.events.shift()
    const e: CombatEvent = { t: +this.time.toFixed(3), kind, by, on }
    if (note) e.note = note
    this.events.push(e)
  }

  clear(): void {
    this.target = -1
    this.events.length = 0
    this.time = 0
  }

  info() {
    return { target: this.target, events: this.events.length, last: this.events.slice(-5) }
  }
}
