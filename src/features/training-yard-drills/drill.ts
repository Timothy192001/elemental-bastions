// The captain's drill (pure: no page, no three.js): three-blow combos, timed parries, charged strikes, one after the other.
// Every rule is the game's own: the chain's beats (combo.ts), the parry's window (guard.ts), the hold (hold-charge.ts).
// One hand does it all, so a tap anywhere serves on a phone: what a press means goes by the lesson.
import { makeRng, toElement, type FactionId } from '../../bases/core/index.ts'
import type { InteractionPoint, PolyCollider } from '../../bases/walker/index.ts'
import { HIT_STOP } from '../../game/assist.ts'
import { COMBOS, COMBO_TUNING, makeCombo, resetCombo, stepCombo, type ComboHit } from '../../game/combo.ts'
import type { ElementId } from '../../game/elements.ts'
import { GUARD, makeGuard, resetGuard, resolveGuard, stepGuard } from '../../game/guard.ts'
import { FULL_CHARGE, HoldCharge } from '../../game/hold-charge.ts'
import { ART_CLIP, KATA_HIT } from '../../game/move-anim.ts'

// ---- where ------------------------------------------------------------------------------------------------------------

/** At the inner corner of the training yard, facing the avenue (-x): clear of ranks, racks, plots and other prompts (tested). */
export const SPOT = { x: 18, z: -25, yaw: -Math.PI / 2 } as const
export const ZONE = 'training-captain'
/** The foot's radius, and how far from its middle the player stands (m). */
export const FOOT = 0.5
export const GAP = 1.45
export const STAND = { x: SPOT.x - GAP, z: SPOT.z, yaw: Math.PI / 2 } as const
export const SOLID: PolyCollider = {
  kind: 'poly', height: 2,
  points: Array.from({ length: 8 }, (_, i) => {
    const a = ((i + 0.5) / 8) * Math.PI * 2
    return [SPOT.x + Math.sin(a) * FOOT, SPOT.z + Math.cos(a) * FOOT] as const
  }),
}
const at = { zoneId: ZONE, x: SPOT.x, z: SPOT.z, range: 2.4 }
export const PROMPT: InteractionPoint = { ...at, label: 'Spar with the Captain' }
/** The same button while the drill is on: it needs no other. */
export const PROMPT_END: InteractionPoint = { ...at, label: 'End practice' }

type V3 = [number, number, number]
/** The camera over the player's shoulder, the yard behind the captain. Upright the picture is narrow: from further back. */
export const shot = (upright: boolean): { from: V3; to: V3 } => upright
  ? { from: [SPOT.x - 4.7, 2.2, SPOT.z - 3.2], to: [SPOT.x - 0.7, 0.95, SPOT.z] }
  : { from: [SPOT.x - 3.4, 1.8, SPOT.z - 2.9], to: [SPOT.x - 0.6, 1.02, SPOT.z] }

// ---- what -------------------------------------------------------------------------------------------------------------

export type Lesson = 'combo' | 'parry' | 'charge' | 'done'
const NEXT: Readonly<Record<Lesson, Lesson>> = { combo: 'parry', parry: 'charge', charge: 'done', done: 'done' }
/** How often each is asked for. */
export const GOAL: Readonly<Record<Lesson, number>> = { combo: 3, parry: 3, charge: 2, done: 0 }
/** Opener, link, finisher: the three blows a match's chain has (combat-combos-parry). */
export const CHAIN = [0, 1, 4] as const

export const TIMING = {
  /** before a lesson begins, and how long the last word stays before the walk goes on (s) */
  brief: 0.9,
  farewell: 2.6,
  /** between two of the captain's blows: at least, and up to so much more */
  gap: 0.75,
  loose: 0.5,
  /** from the first sign to the blow, quicker each time one was parried */
  wind: [1.1, 0.95, 0.8],
  /** after a charged strike has landed */
  settle: 0.55,
  /** a charge that counts as full */
  full: 0.98,
} as const

export type Word = 'combo' | 'dropped' | 'perfect' | 'parried' | 'blocked' | 'hit' | 'full' | 'short'

const HAND = 'hand'

export class Drill {
  readonly el: ElementId
  readonly faction: FactionId
  lesson: Lesson = 'combo'
  count = 0
  perfect = 0
  readonly combo = makeCombo()
  readonly guard = makeGuard()
  readonly hold = new HoldCharge<typeof HAND>()
  /** 0..1: the captain's blow on its way; -1: none. `windLeft`: seconds until it lands. */
  wind = -1
  windLeft = 0
  /** the drill is through, and its last word has been read */
  over = false

  // what happened in the last step
  /** the blow of the chain that began (0..2), or -1 */
  swing = -1
  /** a blow of the player's landed: how hard (1 = a plain one); 0: none */
  power = 0
  finisher = false
  /** the captain's blow met the player: how it went; null: none */
  met: 'parried' | 'blocked' | 'hit' | null = null
  /** a charged strike leaves the hands */
  threw = false
  /** ... and how far it was charged, 0..1 */
  thrown = 0
  word: Word | null = null
  /** seconds the world holds its breath */
  stop = 0

  private readonly hits: readonly ComboHit[]
  private readonly rnd = makeRng(29)
  private down = false
  /** a press that came a little early is kept this long; a tap's guard stays up this long */
  private kept = 0
  private up = 0
  private brief: number = TIMING.brief
  private wait = 0
  private windLong = 1
  /** blows landed in this chain */
  private landed = 0
  /** seconds since a strike was let go (-1: none) */
  private flying = -1

  constructor(faction: FactionId) {
    this.faction = faction
    this.el = toElement(faction)
    this.hits = CHAIN.map((i) => COMBOS[this.el][i])
  }

  /** Seconds from letting go to the blow. */
  get lead(): number {
    return KATA_HIT[ART_CLIP[this.el]] ?? 0.3
  }

  /** The step the hero's body shows, of the whole chain's five (-1: none), and how long it lasts. */
  get step(): number {
    return this.combo.step < 0 ? -1 : CHAIN[this.combo.step]
  }
  get stepLong(): number {
    return this.combo.step < 0 ? 0 : this.hits[this.combo.step].dur
  }

  /** A blow that came now would be parried if the button went down now. */
  get open(): boolean {
    return this.wind >= 0 && this.windLeft <= GUARD.parryWindow
  }

  press(): void {
    if (this.down || this.brief > 0 || this.lesson === 'done') return
    this.down = true
    if (this.lesson === 'combo') this.kept = COMBO_TUNING.buffer
    else if (this.lesson === 'parry') this.up = GUARD.parryWindow
    else if (this.flying < 0) this.hold.down(HAND)
  }

  release(): void {
    this.down = false
    const out = this.hold.up(HAND)
    if (!out) return
    this.thrown = out.charge
    this.flying = 0
    this.threw = true
  }

  /** The hand is gone (another window, a finger the system took): nothing is thrown. */
  drop(): void {
    this.down = false
    this.hold.cancel()
  }

  update(dt: number): void {
    this.swing = -1
    this.power = this.stop = 0
    this.finisher = false
    this.met = this.word = null
    if (!(dt > 0)) return
    if (this.lesson === 'done') {
      this.brief -= dt
      this.over = this.brief <= 0
      return
    }
    if (this.brief > 0) {
      this.brief -= dt
      return
    }
    if (this.lesson === 'combo') this.stepCombo(dt)
    else if (this.lesson === 'parry') this.stepParry(dt)
    else this.stepCharge(dt)
  }

  private stepCombo(dt: number): void {
    const { combo, hits } = this
    // (enough of them: the last blow is seen out, and no new one begins)
    const enough = this.count >= GOAL.combo
    stepCombo(combo, hits, !enough && this.kept > 0, dt)
    if (combo.started >= 0 || combo.queued) this.kept = 0
    this.kept = Math.max(0, this.kept - dt)
    this.swing = combo.started
    if (combo.started === 0) this.landed = 0
    if (combo.connected >= 0) {
      const h = hits[combo.connected]
      this.finisher = combo.connected === hits.length - 1
      this.power = this.finisher ? 1.7 : 1
      this.stop = h.stop
      this.landed++
      if (this.finisher) {
        this.landed = 0
        this.count++
        this.word = 'combo'
      }
    }
    if (combo.step >= 0) return
    if (enough) this.next()
    else if (this.landed > 0 && combo.graceT <= 0) {
      this.landed = 0
      this.word = 'dropped'
    }
  }

  private stepParry(dt: number): void {
    const { guard } = this
    this.up = Math.max(0, this.up - dt)
    if (this.count >= GOAL.parry) {
      if ((this.wait -= dt) <= 0) this.next()
      return
    }
    stepGuard(guard, this.down || this.up > 0, dt)
    if (this.wind < 0) {
      if ((this.wait -= dt) > 0) return
      this.windLong = this.windLeft = TIMING.wind[this.count]
      this.wind = 0
      return
    }
    this.windLeft -= dt
    this.wind = Math.min(1, 1 - this.windLeft / this.windLong)
    if (this.windLeft > 0) return
    this.wind = -1
    this.wait = TIMING.gap + this.rnd() * TIMING.loose
    this.met = resolveGuard(guard, 0, 1, 0, 1)
    if (this.met === 'parried') {
      this.count++
      if (guard.perfect) this.perfect++
      this.word = guard.perfect ? 'perfect' : 'parried'
      this.stop = HIT_STOP.perfectParry
    } else this.word = this.met
  }

  private stepCharge(dt: number): void {
    this.hold.step(dt, 'yes')
    if (this.flying < 0) {
      if (this.count >= GOAL.charge) this.next()
      return
    }
    const was = this.flying
    this.flying += dt
    const { lead } = this
    if (was < lead && this.flying >= lead) {
      const full = this.thrown >= TIMING.full
      this.power = 1 + (FULL_CHARGE[this.faction].damage - 1) * this.thrown
      this.finisher = full
      this.stop = full ? HIT_STOP.charged : HIT_STOP.light
      this.word = full ? 'full' : 'short'
      if (full) this.count++
    }
    if (this.flying < lead + TIMING.settle) return
    this.flying = -1
    // (the next one is held already)
    if (this.down && this.count < GOAL.charge) this.hold.down(HAND)
  }

  private next(): void {
    this.lesson = NEXT[this.lesson]
    this.count = 0
    this.down = false
    this.kept = this.up = this.landed = this.wait = 0
    this.wind = this.flying = -1
    this.brief = this.lesson === 'done' ? TIMING.farewell : TIMING.brief
    resetCombo(this.combo)
    resetGuard(this.guard)
    this.hold.cancel()
  }
}
