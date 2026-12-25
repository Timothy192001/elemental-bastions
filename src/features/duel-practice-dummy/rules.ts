// A bout with the practice dummy (pure: no page, no three.js). Blows are the fighter's own five-blow chain (combo.ts) and a
// Burst; what an element leaves on the dummy, and what a second one makes of it, are the duel's own reactions (aura.ts).
// A round begins with the first blow and is over after `ROUND.seconds`; only whole rounds can set a personal best.
import { toElement, type FactionId } from '../../bases/core/index.ts'
import { REACTION, applyAura, auraFor, canReact, clearAura, makeAura, makeReact, react, reacted, reactionDamage, stepAura, stepReact, type AuraKind, type Reaction } from '../../game/aura.ts'
import { COMBOS, COMBO_LAST, COMBO_TUNING, comboActive, comboConnected, cutBlow, makeCombo, stepCombo } from '../../game/combo.ts'
import { countHit, newCount, stepCount } from '../../game/combo-count.ts'
import type { ElementId } from '../../game/elements.ts'
import { ART_CLIP, KATA_HIT } from '../../game/move-anim.ts'

export const ROUND = {
  seconds: 20,
  /** nothing is struck for this long after a round, so that its result is not hammered away */
  rest: 1.2,
  /** the live number is the damage of the last so many seconds */
  window: 3,
} as const

export const POWER = {
  /** what the chain's damage shares are shares of */
  blow: 20,
  burst: 52,
  /** seconds between two Bursts, and until the fighter is free again after one lands */
  cooldown: 3.5,
  after: 0.34,
} as const

/** The words for what a reaction does to a foe in a duel. */
const percent = (k: number): string => `+${Math.round((k - 1) * 100)}% damage`
export const NOTE: Readonly<Record<Reaction, string>> = {
  steam: percent(REACTION.steam.damage),
  melt: percent(REACTION.melt.damage),
  shatter: percent(REACTION.shatter.damage),
  swirl: `${percent(1 + REACTION.swirl.extra)}, and it spreads`,
  freeze: 'Held fast. Stone or a Burst shatters it, Flame melts it',
  quench: 'Breaks balance twice as fast',
  magma: 'Leaves burning ground',
  mire: 'Slows a foe down',
  sandblast: 'Blinds a foe for a moment',
  mudlock: 'Roots a foe for a moment',
}

export interface Blow {
  kind: 'blow'
  damage: number
  of: FactionId
  burst: boolean
  finisher: boolean
  foot: boolean
  reaction: Reaction | null
  /** seconds the world slows for it */
  stop: number
}
export type BoutEvent = Blow | { kind: 'swing'; step: number } | { kind: 'gather' } | { kind: 'over'; result: Result }

export interface Result {
  /** damage a second over the whole round */
  dps: number
  combo: number
  hit: number
  reactions: number
}

/** Hits remembered for the live number: more than can land in its window. */
const LOG = 64

export class Bout {
  readonly el: ElementId
  readonly combo = makeCombo()
  readonly count = newCount()
  /** the element round the fighter's fists */
  wrap: FactionId
  phase: 'ready' | 'run' | 'done' = 'ready'
  /** seconds left of the round */
  left: number = ROUND.seconds
  total = 0
  top = 0
  reactions = 0
  /** seconds into a Burst (-1: none), and until the next */
  burstT = -1
  cool = 0
  /** the strike button is down */
  held = false
  /** what happened in the last step */
  readonly events: BoutEvent[] = []
  private readonly aura = makeAura()
  private readonly re = makeReact()
  private readonly at = new Float64Array(LOG).fill(-Infinity)
  private readonly did = new Float64Array(LOG)
  private next = 0
  private now = 0
  private rest = 0
  /** a press that came too early is kept this long */
  private strikeKept = 0
  private burstKept = 0

  constructor(faction: FactionId) {
    this.el = toElement(faction)
    this.wrap = faction
  }

  get auraKind(): AuraKind | null {
    return this.aura.kind
  }

  /** Held fast in ice. */
  get frozen(): boolean {
    return this.re.frozenLeft > 0
  }

  get burstLead(): number {
    return KATA_HIT[ART_CLIP[this.el]] ?? 0.3
  }

  /** Damage a second just now. */
  get live(): number {
    if (this.phase !== 'run') return 0
    let sum = 0
    for (let i = 0; i < LOG; i++) if (this.now - this.at[i] <= ROUND.window) sum += this.did[i]
    // (a round's first blow is not a second's worth of them)
    return sum / Math.min(ROUND.window, Math.max(1, ROUND.seconds - this.left))
  }

  /** Hits in a row just now. */
  get row(): number {
    return this.count.over < 0 ? this.count.hits : 0
  }

  strike(): void {
    this.strikeKept = COMBO_TUNING.buffer
  }

  burst(): void {
    this.burstKept = COMBO_TUNING.buffer
  }

  private begin(): void {
    if (this.phase === 'run') return
    this.phase = 'run'
    this.left = ROUND.seconds
    this.total = this.top = this.reactions = 0
    Object.assign(this.count, newCount())
    this.at.fill(-Infinity)
  }

  step(dt: number): void {
    const { events, combo } = this
    events.length = 0
    if (!(dt > 0)) return
    this.now += dt
    stepAura(this.aura, dt)
    stepReact(this.re, dt)
    stepCount(this.count, dt)
    this.cool = Math.max(0, this.cool - dt)
    this.rest = Math.max(0, this.rest - dt)
    const free = this.rest === 0
    if (free) this.tryBurst()
    else combo.queued = false
    if (this.burstT >= 0) this.stepBurst(dt)
    else {
      stepCombo(combo, COMBOS[this.el], free && (this.held || this.strikeKept > 0), dt)
      if (combo.started >= 0 || combo.queued) this.strikeKept = 0
      if (combo.started >= 0) {
        this.begin()
        events.push({ kind: 'swing', step: combo.started })
      }
      if (combo.connected >= 0) {
        const h = COMBOS[this.el][combo.connected]
        this.land(POWER.blow * h.damage, false, combo.connected === COMBO_LAST, h.limb === 'foot', h.stop)
      }
    }
    this.strikeKept = Math.max(0, this.strikeKept - dt)
    this.burstKept = Math.max(0, this.burstKept - dt)
    if (this.phase === 'run' && (this.left -= dt) <= 0) this.finish()
  }

  private tryBurst(): void {
    const { combo } = this
    if (this.burstKept <= 0 || this.cool > 0 || this.burstT >= 0) return
    // (a blow on its way still lands; its recovery is cut short)
    if (comboActive(combo)) {
      if (!comboConnected(combo, COMBOS[this.el])) return
      cutBlow(combo, COMBOS[this.el])
    }
    this.burstKept = 0
    this.burstT = 0
    this.cool = POWER.cooldown
    this.begin()
    this.events.push({ kind: 'gather' })
  }

  private stepBurst(dt: number): void {
    const was = this.burstT
    const lead = this.burstLead
    this.burstT += dt
    if (was < lead && this.burstT >= lead) this.land(POWER.burst, true, false, false, 0.09)
    if (this.burstT >= lead + POWER.after) this.burstT = -1
  }

  private land(power: number, burst: boolean, finisher: boolean, foot: boolean, stop: number): void {
    const { wrap, aura, re } = this
    const el = toElement(wrap)
    // (Tide's Burst is ice)
    const ice = burst && el === 'water'
    let reaction = react(aura.kind, this.frozen, { el, ice, heavy: burst })
    if (reaction && !canReact(re, reaction, this.now)) reaction = null
    let damage = power
    if (reaction) {
      damage *= reaction === 'swirl' ? 1 + REACTION.swirl.extra : reactionDamage(reaction)
      reacted(re, reaction, this.now, 'soldier')
      clearAura(aura)
    } else {
      const leaves = auraFor(el, ice)
      if (leaves) applyAura(aura, leaves, 0, this.now)
    }
    damage = Math.round(damage)
    if (this.phase === 'run') {
      this.total += damage
      this.top = Math.max(this.top, damage)
      if (reaction) this.reactions++
      countHit(this.count, damage, finisher)
      this.at[this.next] = this.now
      this.did[this.next] = damage
      this.next = (this.next + 1) % LOG
    }
    this.events.push({ kind: 'blow', damage, of: wrap, burst, finisher, foot, reaction, stop })
  }

  private finish(): void {
    this.phase = 'done'
    this.left = 0
    this.rest = ROUND.rest
    // (a button that is still down begins no new round)
    this.held = false
    this.strikeKept = this.burstKept = 0
    this.events.push({ kind: 'over', result: { dps: Math.round(this.total / ROUND.seconds), combo: this.count.best, hit: this.top, reactions: this.reactions } })
  }
}
