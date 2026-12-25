// Reads the game and leads the band (band.ts). The pulse comes with the game's own music, step by step, from the timer
// that plans it; the cues come with what happens; a frame only looks whether something has changed.
import { Soundtrack } from '../../audio/soundtrack.ts'
import { toFaction, type FactionId } from '../../bases/core/index.ts'
import { WallCannons } from '../../bases/city-expansion/wall-defense/index.ts'
import type { RaidPhase } from '../../bases/integration/city-defense/index.ts'
import { Stage3 } from '../../bases/integration/stage3/index.ts'
import { AudioBus } from '../../game/audio.ts'
import { GameFeel } from '../../game/feel.ts'
import { chargeNow, type ChargeView } from '../../game/hold-charge.ts'
import type { MatchMood } from '../../game/score.ts'
import type { FeatureContext } from '../types.ts'
import { Band, TRIM, type Bus } from './band.ts'
import { bedLevel, frameAt, hasDrums, heatOf, lowAt, noteAt, rateOf } from './pattern.ts'

type AnyFn = (...args: never[]) => unknown

/** Runs `after` once `proto[name]` has run. Undone by what it returns, unless somebody wrapped it again after us. */
export function follow<T extends object, K extends keyof T>(proto: T, name: K, after: (self: T, args: Parameters<Extract<T[K], AnyFn>>, result: ReturnType<Extract<T[K], AnyFn>>) => void): () => void {
  const own = proto[name] as unknown as (...args: unknown[]) => unknown
  const mine = function (this: T, ...args: unknown[]): unknown {
    const result = own.apply(this, args)
    after(this, args as never, result as never)
    return result
  }
  proto[name] = mine as unknown as T[K]
  return () => {
    if ((proto[name] as unknown) === mine) proto[name] = own as unknown as T[K]
  }
}

/** The game's own `AudioBus`: no hook hands it out, but one asks it for its mixer. */
export function busOf(ctx: Pick<FeatureContext, 'hook'>): AudioBus | null {
  let found: AudioBus | null = null
  const stop = follow(AudioBus.prototype, 'getMixer', (self) => void (found = self))
  try {
    ctx.hook('audioDebug')
  } finally {
    stop()
  }
  return found
}

/** s between two looks at what changes slowly: whose bed it is, how loud, and how a raid stands */
const LOOK = 0.4

type Ctx = Pick<FeatureContext, 'phase' | 'mode' | 'element' | 'paused' | 'hook'>

export class WarriorAudio {
  readonly band: Band
  private readonly ctx: Ctx
  private readonly offs: (() => void)[] = []
  private readonly hidden: () => boolean
  private heat = 0
  private phase = ''
  private wait = 0
  private city: FactionId | null = null
  private raid: RaidPhase | null = null
  private humFrom: ChargeView | null = null
  private matchBlows = chargeNow.match.blows
  private wallBlows = chargeNow.wall.blows
  private broken = false

  constructor(ctx: Ctx, bus: Bus, band = new Band(bus), hidden: () => boolean = () => typeof document !== 'undefined' && document.hidden) {
    this.ctx = ctx
    this.band = band
    this.hidden = hidden
    this.offs.push(
      follow(Soundtrack.prototype, 'step', (_s, [n, when, , state, tension]) => this.safe(() => this.step(n, when, state, tension))),
      follow(GameFeel.prototype, 'onHit', (_f, [tier]) => {
        if (tier === 'heavy' || tier === 'finisher') this.safe(() => this.impact(tier === 'finisher' ? 1 : 0.8, tier === 'finisher' ? 0.9 : 1))
      }),
      follow(Stage3.prototype, 'strike', (_s, [, , knock], met) => {
        if (met && knock >= 2) this.safe(() => this.impact(0.7, 1))
      }),
      // (no place given: it is the player's own)
      follow(AudioBus.prototype, 'impact', (_a, [kind, , , at]) => {
        if (kind === 'parried' && !at) this.safe(() => void this.band.cue('parry'))
      }),
      follow(WallCannons.prototype, 'fire', (c, [gun], shot) => {
        if (shot) this.safe(() => void this.band.cue('cannon', gun.gunner === 'player' ? 1 : 0.45, CANNON_RATE[c.faction]))
      }),
      // a match's opening drums, a wave on the road
      follow(AudioBus.prototype, 'event', (_a, [kind]) => {
        if (kind === 'drums' || kind === 'horn') this.safe(() => void this.band.cue('horn', kind === 'drums' ? 1 : 0.8))
      }),
      follow(AudioBus.prototype, 'victory', () => this.safe(() => void this.band.cue('victory'))),
    )
  }

  /** These run inside the game's own calls and must never stop them. */
  private safe(what: () => void): void {
    if (this.broken) return
    try {
      what()
    } catch (e) {
      this.broken = true
      this.band.dispose()
      console.error('warrior-audio is switched off', e)
    }
  }

  /** Whose sound it is: the city's own while walking about it, else the element that is played. */
  get faction(): FactionId {
    return this.city ?? toFaction(this.ctx.element)
  }

  private get fighting(): boolean {
    const { phase, paused, mode } = this.ctx
    return phase === 'play' && !paused && mode !== 'menu' && mode !== 'base' && mode !== 'city' && mode !== 'visit'
  }

  private impact(gain: number, rate: number): void {
    this.band.cue(`impact-${this.faction}`, gain, rate)
  }

  /** The music's timer plans step `n` for `when`. */
  private step(n: number, when: number, state: MatchMood, tension: number): void {
    const on = this.fighting && !this.hidden()
    this.band.setPulse(on)
    if (!on) return
    const heat = (this.heat = heatOf(state, tension))
    const loud = 0.6 + 0.4 * heat
    const { faction, band } = this
    if (!hasDrums(this.ctx.mode)) {
      const low = lowAt(n, heat)
      if (low > 0) band.note('low-drum', TRIM.low * low * loud, 1, when)
      const frame = frameAt(n, heat)
      if (frame > 0) band.note('frame-drum', TRIM.frame * frame * loud, 1, when)
    }
    const note = noteAt(faction, n, heat)
    if (note) band.note(`accent-${faction}`, TRIM.accent[faction] * note.vel * loud, rateOf(note.semi), when)
  }

  /** Every frame, real seconds. */
  update(dt: number): void {
    if (this.broken || !this.band.open()) return
    this.charge()
    const { phase } = this.ctx
    this.wait -= dt
    if (this.wait > 0 && phase === this.phase) return
    this.wait = LOOK
    this.phase = phase
    this.look()
  }

  private charge(): void {
    const { match, wall } = chargeNow
    const from = this.humFrom
    if (from) {
      if (!from.on || this.ctx.paused) {
        this.band.humOff()
        this.humFrom = null
      }
    } else if (!this.ctx.paused) {
      const v = match.on ? match : wall.on ? wall : null
      if (v) {
        this.humFrom = v
        this.band.humOn(v.el)
      }
    }
    // a charged move goes off: as heavy as it was held
    if (match.blows !== this.matchBlows) this.loosed(match)
    if (wall.blows !== this.wallBlows) this.loosed(wall)
    this.matchBlows = match.blows
    this.wallBlows = wall.blows
  }

  private loosed(v: ChargeView): void {
    this.band.cue(`impact-${v.thrownEl}`, 0.6 + 0.4 * v.thrown, 1 - 0.18 * v.thrown)
  }

  private look(): void {
    const { ctx, band } = this
    if (!this.fighting) {
      band.setPulse(false)
      this.heat = 0
    }
    if (ctx.mode === 'city') {
      this.city ??= ctx.hook<{ faction: FactionId } | null>('cityInfo')?.faction ?? null
      const now = ctx.hook<{ raid: { phase: RaidPhase } } | null>('cityRaid')?.raid.phase ?? null
      if (now === 'held' && this.raid && this.raid !== 'held') band.cue('victory')
      this.raid = now
    }
    band.setBed(this.faction, this.hidden() ? 0 : bedLevel(ctx.phase, ctx.paused, this.heat))
  }

  /** The page is left or looked at again: no frame is drawn behind another tab, so this is told of it. */
  seen(): void {
    if (this.broken) return
    if (this.hidden()) {
      this.band.humOff()
      this.humFrom = null
      this.band.setPulse(false)
    }
    this.safe(() => this.look())
  }

  onModeChange(): void {
    this.city = null
    this.raid = null
    this.wait = 0
  }

  dispose(): void {
    for (const off of this.offs) off()
    this.offs.length = 0
    this.band.dispose()
  }

  info() {
    return { faction: this.faction, heat: this.heat, broken: this.broken, ...this.band.info() }
  }
}

/** Stone's gun is the biggest, Gale's the lightest. */
const CANNON_RATE: Readonly<Record<FactionId, number>> = { stone: 0.86, flame: 0.95, tide: 1.04, gale: 1.16 }
