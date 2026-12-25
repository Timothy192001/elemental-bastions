// Everything behind `register.ts`, loaded with the first visit to the base: the question at the War Gate, what the answer
// does in the raid and in a base siege, and the three waves. It changes no file of theirs: the gate's own buttons are
// asked to wait for the answer and are then pressed again, so whatever they start is started by the game itself.
import { city } from '../../bases/integration/city-details/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { stage2 } from '../../bases/integration/stage2/index.ts'
import { joinSieges, type SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { GUIDE } from '../../bases/onboarding/index.ts'
import { TacticCard } from './card.ts'
import { RaidTactic, layWaves } from './raid.ts'
import { RAID_WAVES, tacticOf, type Side, type Tactic } from './rules.ts'
import { SiegeTactic } from './siege.ts'
import { Words } from './words.ts'

const KEY = 'eb_war_gate_tactic_v1'
/** Seconds the raid's pay is waited for. */
const PAID = 3
/** What the popup says of a raid, with the number of its waves. */
const STALE = 'Five waves, your garrison'

/** The tactic of the time before, per side: only where the card's focus starts. */
function remembered(side: Side): Tactic | null {
  try {
    return tacticOf((JSON.parse(localStorage.getItem(KEY) ?? 'null') as Record<string, unknown> | null)?.[side])
  } catch {
    return null
  }
}

function remember(side: Side, t: Tactic): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ attack: remembered('attack'), defend: remembered('defend'), [side]: t }))
  } catch {
    // (a device that keeps nothing asks the same question all the same)
  }
}

/** A new player's first attack is the guide's practice siege: it has no army to give a tactic to. */
function practiceFirst(): boolean {
  try {
    const p = JSON.parse(localStorage.getItem(GUIDE.key) ?? 'null') as { over?: unknown; done?: unknown } | null
    return !p?.over && !(Array.isArray(p?.done) && p.done.includes('siege'))
  } catch {
    return false
  }
}

export class TacticWorks {
  private card: TacticCard | null = null
  /** a button is pressed for the second time, with the answer */
  private passing = false
  /** the click that goes on now is one in the popup before the gate */
  private fromGate = false
  /** what the next siege opens with, and whether one has */
  private siege: { side: Side; tactic: Tactic } | null = null
  private besieged = false
  /** the tactic of the raid that is on, or about to be */
  private raidTactic: Tactic | null = null
  private defense: CityDefense | null = null
  private raid: RaidTactic | null = null
  private look = 0
  private pay: { before: number; left: number } | null = null
  private readonly words = new Words()
  private readonly popups = document.getElementsByClassName('ebga-gate')
  private readonly undo: (() => void)[] = []

  constructor() {
    this.undo.push(layWaves(), joinSieges((m) => this.join(m)))
    const defend = city.defend
    const mine: typeof defend = (on = true) => {
      if (!on || !this.fromGate) return defend.call(city, on)
      this.fromGate = false
      this.ask('defend', () => void defend.call(city, true))
      return Promise.resolve()
    }
    city.defend = mine
    this.undo.push(() => {
      if (city.defend === mine) city.defend = defend
    })
    window.addEventListener('click', this.click, true)
  }

  // ---- the question ----

  /** Before anybody else hears of a click: the gate's buttons wait for an answer first. */
  private readonly click = (e: MouseEvent): void => {
    if (this.passing || this.card) return
    const b = (e.target as Element | null)?.closest?.<HTMLButtonElement>('.ebga-way,.ebwg-go,.ebct-views [data-do=defend]')
    if (!b || b.disabled) return
    if (b.matches('.ebga-way')) {
      // (Defend goes straight up, Attack presses the full gate's button: both while this click goes on)
      this.fromGate = b.dataset.go === 'defend' || b.dataset.go === 'attack'
      setTimeout(() => (this.fromGate = false))
      return
    }
    // (a script's own press, the checks' say, goes straight on)
    if (!e.isTrusted && !this.fromGate) return
    this.fromGate = false
    const full = b.matches('.ebwg-go')
    const attack = !!b.closest('.ebwg-attack')
    if (full ? attack && practiceFirst() : !city.info()?.ready || !!city.info()?.defense) return
    e.stopImmediatePropagation()
    e.preventDefault()
    this.ask(attack ? 'attack' : 'defend', () => {
      this.passing = true
      try {
        b.click()
      } finally {
        this.passing = false
      }
    }, full)
  }

  /** `base`: the base siege's (else the raid on the walkable city). */
  private ask(side: Side, go: () => void, base = false): void {
    const walk = !base && city.isOpen
    if (walk) city.hold(true)
    this.card = new TacticCard(side, remembered(side), (t) => {
      this.card = null
      if (walk) city.hold(false)
      if (!t) return
      remember(side, t)
      if (base) {
        this.siege = { side, tactic: t }
        this.besieged = false
      } else this.raidTactic = t
      go()
    })
  }

  /** True: the card is up and has dealt with it. */
  key(e: KeyboardEvent): boolean {
    this.card?.key(e)
    return !!this.card
  }

  // ---- the base siege ----

  private join(m: SiegeMatch): SiegeTactic | null {
    const { siege } = this
    if (!siege || m.o.player !== (siege.side === 'attack' ? 'attacker' : 'defender')) return null
    this.besieged = true
    return new SiegeTactic(m, siege.tactic, this.words)
  }

  /** Another screen. A siege's tactic holds for its rematches, until the player is home. */
  moved(mode: string): void {
    const home = mode === 'city' || mode === 'base' || mode === 'menu'
    if (!home || mode === 'menu') this.shut()
    if (!home) return
    this.words.clear()
    if (this.besieged) this.siege = null
  }

  private shut(): void {
    this.card?.dispose()
    this.card = null
  }

  // ---- the raid ----

  /** Every frame. `raid`: the one that is on, on the walkable city. */
  update(raid: CityDefense | null, dt: number): void {
    if (this.popups.length) this.correct()
    if (raid !== this.defense) {
      this.defense = raid
      this.raid = null
      this.pay = raid && { before: stage2.load().stone, left: PAID }
      if (!raid) this.raidTactic = null
      else if (this.raidTactic) this.raid = new RaidTactic(raid, this.raidTactic)
    }
    if (!raid) return
    this.raid?.update(dt)
    if (raid.raid.over && this.pay) this.tellStone(raid, this.pay, dt)
  }

  private tellStone(raid: CityDefense, pay: { before: number; left: number }, dt: number): void {
    if ((this.look -= dt) > 0) return
    this.look = 0.25
    const more = stage2.load().stone - pay.before
    const end = raid.walls.hud?.root.closest('.ebct-root')?.querySelector<HTMLElement>('.ebcw-end:not([hidden])')
    if (more > 0 && end && this.words.stone(end, raid.raid.phase === 'held', more)) this.pay = null
    else if ((pay.left -= this.look) <= 0) this.pay = null
  }

  private correct(): void {
    const em = this.popups[0].querySelector('[data-way=defend] em')
    if (em?.textContent === STALE) em.textContent = `${['', 'One', 'Two', 'Three'][RAID_WAVES.waves]} waves, your garrison`
  }

  dispose(): void {
    if (this.card) city.hold(false)
    this.shut()
    window.removeEventListener('click', this.click, true)
    for (const undo of this.undo.reverse()) undo()
    this.words.dispose()
  }
}
