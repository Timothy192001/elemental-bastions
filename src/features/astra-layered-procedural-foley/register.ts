// Layered procedural Foley, in every mode (the walkable base and every match): steps heard when a heel or the ball of
// the player's foot really comes down, in layers for the ground under it (stone, packed earth, grass, planks, water,
// gravel); the cloth and the plates of what they wear rustling with the limbs; a whoosh of the element under every move
// they throw; and a deep boom and body thud under the heavy blows, given and taken. All of it made on the device,
// through the game's one AudioContext and one limiter, under its mute, Effects slider and On / Off switch. No buttons,
// nothing on the page. See README.md.
import type { FactionId } from '../../bases/core/index.ts'
import { toFaction } from '../../bases/core/index.ts'
import { BaseHero } from '../../bases/hero/index.ts'
import { AudioBus } from '../../game/audio.ts'
import { getDesign } from '../../game/character-design.ts'
import type { Cue } from '../../game/element-sfx.ts'
import { GameFeel } from '../../game/feel.ts'
import type { HitTier } from '../../game/hit-feel.ts'
import { MotionStage } from '../../game/motion-stage.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Ear, type Body, type Heard } from './ear.ts'
import { FoleyEngine, type Bus } from './engine.ts'
import {
  ARMOUR, CLOTH, CastGate, DEBRIS, FALL, FOLEY, LANDED, STEP_LAYERS, TAKEN, groundOf, heelShare, stepLoud,
  type Ground, type Impact,
} from './rules.ts'

/** The walkable city's own steps (hero-impact-weight), asked for by their path: only to learn the ground they are on.
 *  Gone (or no Vite, in a plain node test), the city's ground is taken to be stone. */
interface CitySteps { step(on: string, s: unknown): void; land(on: string, hard: number): void }
const citySteps = Object.values(import.meta.env
  ? import.meta.glob<{ WeightSound?: { prototype: CitySteps } }>('../hero-impact-weight/sound.ts', { eager: true })
  : {})[0]?.WeightSound ?? null

/** s between two looks for the player's body in a match (it changes with an outfit, a respawn, a new match) */
const LOOK = { none: 0.5, some: 1.5 } as const
/** our steps beside the game's own: they are its texture, not a second pair of boots */
const STEP_K = 0.85

type AnyFn = (...args: never[]) => unknown

/** Runs `after` when `proto[name]` has run. Put back by what it returns, unless somebody wrapped it again after us. */
function follow<T extends object, K extends keyof T>(proto: T, name: K, after: (self: T, args: Parameters<Extract<T[K], AnyFn>>) => void): () => void {
  const own = proto[name] as unknown as (...args: unknown[]) => unknown
  const mine = function (this: T, ...args: unknown[]): unknown {
    const result = own.apply(this, args)
    after(this, args as never)
    return result
  }
  proto[name] = mine as unknown as T[K]
  return () => {
    if ((proto[name] as unknown) === mine) proto[name] = own as unknown as T[K]
  }
}

/** The object a hook reads its answer from: whoever `proto[name]` is called on while the hook runs. */
function behind<T extends object, K extends keyof T>(ctx: FeatureContext, proto: T, name: K, hook: string): T | null {
  let found: T | null = null
  const stop = follow(proto, name, (self) => void (found = self))
  try {
    ctx.hook(hook)
  } catch {
    // (then the rest goes on without it)
  } finally {
    stop()
  }
  return found
}

/** The player's own body in a match: the hook that says what it does is handed it. */
export function matchBody(ctx: FeatureContext): Body | null {
  let body: Body | null = null
  const stop = follow(MotionStage.prototype, 'info', (_s, [bodies]) => void (body = (bodies.find((b) => b.name === 'me')?.cap as Body | null | undefined) ?? null))
  try {
    ctx.hook('motionInfo')
  } catch {
    // (no body to watch: then only the moves and the blows are heard)
  } finally {
    stop()
  }
  return body
}

const clamp01 = (v: number): number => (v > 0 ? (v < 1 ? v : 1) : 0)
const coarse = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

export interface FoleyHooks {
  /** the AudioBus to play through; by default the game's, read from the hook `audioDebug` */
  bus?: Bus | null
  /** the player's body in a match; by default `matchBody` */
  find?: () => Body | null
}

export class LayeredFoley implements Heard {
  readonly engine: FoleyEngine | null
  readonly ear = new Ear()
  readonly casts = new CastGate()
  /** for checks */
  readonly made = { steps: 0, toes: 0, flaps: 0, casts: 0, impacts: 0, landings: 0, rolls: 0, jumps: 0 }
  private readonly ctx: FeatureContext
  private readonly find: () => Body | null
  private readonly offs: (() => void)[] = []
  private ground: Ground = 'grass'
  private wet = false
  private armour: number = ARMOUR.robes
  private cloth: number = CLOTH.robes
  private faction: FactionId = 'stone'
  private hero: BaseHero | null = null
  private live = false
  private clock = 0
  private look = 0
  private every = 0
  private impactAt = -99
  private steps = 0
  private broken = false

  constructor(ctx: FeatureContext, hooks: FoleyHooks = {}) {
    this.ctx = ctx
    this.find = hooks.find ?? (() => matchBody(ctx))
    const bus = hooks.bus !== undefined ? hooks.bus : behind(ctx, AudioBus.prototype, 'getMixer', 'audioDebug')
    this.engine = bus ? new FoleyEngine(bus) : null
    this.readSettings()
    const self = this
    this.offs.push(
      onSettingsChange(() => self.readSettings()),
      // the ground the game says the player's boots are on (its own step has no place: it is the player's)
      follow(AudioBus.prototype, 'footstep', (_a, [fs, at]) => {
        if (at) return
        self.ground = groundOf(fs.surface)
        self.wet = fs.wet
      }),
      follow(AudioBus.prototype, 'element', (_a, [cue, size = 1, at]) => {
        if (!at) self.safe(() => self.thrown(cue, size))
      }),
      follow(AudioBus.prototype, 'land', (_a, [heavy, at]) => {
        if (!at) self.safe(() => self.landed(heavy ? 1 : 0.45))
      }),
      follow(AudioBus.prototype, 'jump', (_a, [at]) => {
        if (!at) self.safe(() => self.jumped())
      }),
      follow(AudioBus.prototype, 'dodge', (_a, [at]) => {
        if (!at) self.safe(() => self.rolled())
      }),
      // the blows: the game says them as it feels them
      follow(GameFeel.prototype, 'onHit', (_f, [tier]) => self.safe(() => self.struck(tier, LANDED))),
      follow(GameFeel.prototype, 'onPlayerHurt', (_f, [tier]) => self.safe(() => self.struck(tier, TAKEN))),
      // the walkable city's hero, whoever it is today
      follow(BaseHero.prototype, 'update', (hero) => {
        if (self.ctx.mode === 'city') self.hero = hero
      }),
    )
    if (citySteps) {
      this.offs.push(
        follow(citySteps.prototype, 'step', (_w, [on]) => void (self.ground = groundOf(on))),
        follow(citySteps.prototype, 'land', (_w, [on, hard]) => {
          self.ground = groundOf(on)
          self.safe(() => self.landed(hard))
        }),
      )
    }
  }

  private readSettings(): void {
    const s = getSettings()
    this.engine?.setVoices(s.quality === 'low' || (s.quality === 'auto' && coarse()) ? FOLEY.voices.light : FOLEY.voices.full)
  }

  /** These run inside the game's own frame: they must never stop it. */
  private safe(what: () => void): void {
    if (this.broken) return
    try {
      what()
    } catch (e) {
      this.broken = true
      console.error('astra-layered-procedural-foley: switched off', e)
    }
  }

  // ---- what the body does (Heard) ----

  foot(boot: number, kind: number, heel: boolean, flat: boolean, fell: number, speed: number, pan: number): void {
    const e = this.engine
    if (!e) return
    const L = STEP_LAYERS[this.ground]
    const loud = stepLoud(speed, fell) * STEP_K
    if (kind !== FALL.first) {
      // the other half of the foot: the toes after a heel, or a heel kissing down after the ball
      this.made.toes++
      e.play(L.toe, loud * L.toeK * (heel ? 1 : 0.45), 0, pan)
      return
    }
    this.made.steps++
    // a foot set down again in the stance, turning on the spot: the sole dragged round, a soft press
    if (speed < FOLEY.contact.still_body) {
      e.play('scuff', loud * 0.7, 0, pan)
      e.play(L.heel, loud * 0.35 * L.heelK, 0.012, pan)
      return
    }
    const run = clamp01((speed - 1.6) / 4.4)
    e.play(L.heel, loud * (heel ? heelShare(speed) : 0.85) * L.heelK, 0, pan, 2)
    if (flat) e.play(L.toe, loud * 0.4 * L.toeK, 0.018, pan)
    if (L.texture) e.play(L.texture, loud * L.textureK * (0.65 + 0.35 * run), L.textureAt, pan)
    if (this.wet && this.ground !== 'water') e.play('slosh-water', loud * 0.18, 0.01, pan)
    const a = this.armour
    if (a > 0.05 && speed > 1.1) e.play('jingle', loud * a * (0.3 + 0.6 * run), 0.012 + 0.008 * boot, pan)
    if (a > 0.25 && (this.steps++ & 1) === 1) e.play('strap', loud * a * 0.5, 0.03, pan)
  }

  flap(_hand: number, loud: number, pan: number): void {
    const e = this.engine
    if (!e) return
    this.made.flaps++
    e.play('flap', loud * this.cloth * 0.75, 0, pan)
    if (this.armour > 0.2) e.play('jingle', loud * this.armour * 0.45, 0.02, pan)
  }

  // ---- what the game says ----

  private thrown(cue: Cue, size: number): void {
    if (!this.live || !this.engine) return
    const id = this.casts.ask(cue, size, this.clock, this.faction)
    if (!id) return
    this.made.casts++
    const e = this.engine
    e.play(id, 0.55 + 0.45 * Math.min(1.4, size), 0, 0, 2)
    e.play('flap', 0.5 * this.cloth, 0.012)
    if (this.armour > 0.2) e.play('jingle', 0.45 * this.armour, 0.03)
  }

  private struck(tier: HitTier, table: Readonly<Record<HitTier, Impact>>): void {
    const e = this.engine
    if (!e || this.ctx.phase !== 'play' || this.clock - this.impactAt < FOLEY.impact.gap) return
    this.impactAt = this.clock
    this.made.impacts++
    const i = table[tier]
    if (i.boom > 0) e.play('sub-boom', i.boom, 0, 0, 3)
    if (i.thud > 0) e.play('thud-body', i.thud * 0.85, 0.004, 0, 3)
    const shudder = i.shudder * this.armour
    if (shudder > 0.05) {
      e.play('jingle', shudder, 0.015, -0.1, 2)
      e.play('strap', shudder * 0.6, 0.05, 0.1)
    }
  }

  private landed(hard: number): void {
    const e = this.engine
    const ear = this.ear
    ear.aloft = 0
    ear.quiet = FOLEY.contact.quiet.land
    if (!e || !this.live) return
    this.made.landings++
    const L = STEP_LAYERS[this.ground]
    e.play(L.heel, (0.7 + 0.5 * hard) * L.heelK, 0, -0.08, 2)
    e.play(L.toe, (0.5 + 0.4 * hard) * L.toeK, 0.03, 0.08, 2)
    const debris = DEBRIS[this.ground]
    if (debris) e.play(debris, 0.4 + 0.6 * hard, 0.02)
    if (this.armour > 0.05) e.play('jingle', this.armour * (0.4 + 0.6 * hard), 0.015)
    if (hard > 0.7) e.play('sub-boom', 0.35 * hard, 0, 0, 2)
  }

  private jumped(): void {
    this.ear.aloft = FOLEY.contact.aloft
    this.ear.quiet = FOLEY.contact.quiet.jump
    const e = this.engine
    if (!e || !this.live) return
    this.made.jumps++
    e.play('scuff', 0.5)
    if (this.armour > 0.2) e.play('strap', this.armour * 0.4, 0.02)
  }

  private rolled(): void {
    this.ear.quiet = FOLEY.contact.quiet.roll
    const e = this.engine
    if (!e || !this.live) return
    this.made.rolls++
    e.play('tumble', 0.6)
    if (this.armour > 0.05) e.play('jingle', this.armour * 0.5, 0.12)
  }

  // ---- the clock ----

  /** Every frame, on every screen. */
  update(dt: number): void {
    if (this.broken) return
    try {
      this.tick(dt)
    } catch (e) {
      this.broken = true
      this.engine?.clear()
      console.error('astra-layered-procedural-foley: switched off', e)
    }
  }

  private tick(dt: number): void {
    this.clock += dt
    const { ctx, ear, engine } = this
    engine?.prepare()
    const city = ctx.mode === 'city'
    this.live = city ? !!this.hero : ctx.phase === 'play' && !ctx.paused
    if (this.live) {
      if (city) ear.wear(this.hero!.captain as unknown as Body)
      else if ((this.look -= dt) <= 0) this.seek()
      ear.step(dt, this)
    } else ear.rest(dt)
    if ((this.every += dt) >= FOLEY.rustle.every) {
      const level = this.live && ear.wearing ? ear.rustle.level * this.cloth * FOLEY.rustle.level : 0
      engine?.rustle(level, ear.rustle.hz, this.every)
      this.every = 0
    }
  }

  private seek(): void {
    const had = this.ear.wearing
    const body = this.ear.wear(this.find()) ? this.ear.wearing : null
    this.look = body ? LOOK.some : LOOK.none
    if (body !== had) this.dress()
  }

  /** What the player wears now: how much it rattles and rustles. */
  private dress(): void {
    const { ctx } = this
    this.faction = toFaction(ctx.element)
    const tier = ctx.mode === 'city' ? 'city' : getDesign(ctx.element).outfit
    this.armour = ARMOUR[tier]
    this.cloth = CLOTH[tier]
  }

  onModeChange(mode: string): void {
    this.ear.wear(null)
    this.engine?.clear()
    this.casts.clear()
    this.look = 0
    this.live = false
    this.ground = mode === 'city' ? 'stone' : 'grass'
    this.wet = false
    if (mode !== 'city') this.hero = null
    this.dress()
  }

  dispose(): void {
    for (const off of this.offs) off()
    this.offs.length = 0
    this.ear.wear(null)
    this.engine?.dispose()
  }

  /** For checks. */
  info() {
    const e = this.engine
    return {
      ready: e?.ready ?? false, looping: e?.looping ?? false, sound: e && { ...e.made }, ear: { ...this.ear.made, speed: +this.ear.speed.toFixed(2), rustle: +this.ear.rustle.level.toFixed(3) },
      made: { ...this.made }, ground: this.ground, armour: this.armour, cloth: this.cloth, live: this.live, body: !!this.ear.wearing, broken: this.broken,
    }
  }
}

let on: LayeredFoley | null = null

const plugin: FeaturePlugin & { readonly now: LayeredFoley | null } = {
  id: 'astra-layered-procedural-foley',
  label: 'Layered procedural Foley',

  mount(ctx) {
    const mine = (on = new LayeredFoley(ctx))
    return () => {
      mine.dispose()
      if (on === mine) on = null
    }
  },

  update(_ctx, dt) {
    on?.update(dt)
  },

  onModeChange(_ctx, mode) {
    on?.onModeChange(mode)
  },

  get now() {
    return on
  },
}

export default plugin
