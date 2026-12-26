// Hit feel and sound polish for the Duel and for attacking or defending a base: a short clean sound of the element on every
// blow of the player's or on them, a push under every move they let go, a clang on a guard, a small knock of the picture
// where the game makes none, all of it capped; footsteps that go with the feet; and a game that comes back whole when the
// app was left or the phone locked. No buttons, nothing on the page.
// See README.md.
import * as THREE from 'three'
import { toFaction, type FactionId } from '../../bases/core/index.ts'
import { CityStand, RAIDERS } from '../../bases/integration/city-defense/index.ts'
import { Stage3 } from '../../bases/integration/stage3/index.ts'
import { AudioBus } from '../../game/audio.ts'
import type { ElementId } from '../../game/elements.ts'
import { GameFeel } from '../../game/feel.ts'
import { KICK, kickOnScreen, type HitTier } from '../../game/hit-feel.ts'
import { MotionStage } from '../../game/motion-stage.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Footfalls, type Body } from './footfalls.ts'
import { Recovery, watchPage, type Page } from './recovery.ts'
import { RaidReader, type RaidTold } from './raid.ts'
import { CastGate, JOLT, JoltGate, Spring, loudAt, type Jolt } from './rules.ts'
import { HitSound } from './sound.ts'

/** How loud: one on one the game has sounds of its own for all of it, and this is only their edge. */
const LOUD = { duel: 0.5, siege: 0.9, raid: 1 } as const
const DUELS: ReadonlySet<string> = new Set(['duel', 'trial', 'trial2'])

/** The steps of the walkable city, asked for by their path: gone (or no Vite, in a plain node test), there are none to match. */
const cityStep = Object.values(import.meta.env
  ? import.meta.glob<{ WeightSound?: ConstructorParameters<typeof Footfalls>[2] }>('../hero-impact-weight/sound.ts', { eager: true })
  : {})[0]?.WeightSound ?? null

type AnyFn = (...args: never[]) => unknown

/** Runs `after` when `proto[name]` has run. Put back by what it returns, unless somebody wrapped it again after us. */
function follow<T extends object, K extends keyof T>(proto: T, name: K, after: (self: T, args: Parameters<Extract<T[K], AnyFn>>, result: ReturnType<Extract<T[K], AnyFn>>) => void): () => void {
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
function bodyOf(ctx: FeatureContext): Body | null {
  let body: Body | null = null
  const stop = follow(MotionStage.prototype, 'info', (_s, [bodies]) => void (body = bodies.find((b) => b.name === 'me')?.cap ?? null))
  try {
    ctx.hook('motionInfo')
  } catch {
    // (then the game's own prints are heard)
  } finally {
    stop()
  }
  return body
}

/** What `siegeMatch` answers, as much as is used. */
interface SiegeNow { o: { attacker: FactionId; defender: FactionId; player?: 'attacker' | 'defender' } }

export class HitPolish {
  readonly gate = new JoltGate()
  readonly spring = new Spring()
  readonly casts = new CastGate()
  readonly sound: HitSound | null
  readonly steps: Footfalls | null
  readonly recovery: Recovery
  private readonly ctx: FeatureContext
  private readonly feel: GameFeel | null
  private readonly offs: (() => void)[] = []
  private readonly look = new THREE.Vector3()
  private foe: FactionId | null = null
  private raid: RaidReader | null = null
  private raidCamera: THREE.Camera | null = null
  /** share of a jolt the settings leave */
  private shake = 1
  private broken = false
  private stepless = false
  private clock = 0

  constructor(ctx: FeatureContext, page: Page) {
    this.ctx = ctx
    const bus = behind(ctx, AudioBus.prototype, 'getMixer', 'audioDebug')
    this.sound = bus && new HitSound(bus)
    this.steps = bus && new Footfalls(bus, () => bodyOf(ctx), cityStep)
    this.feel = behind(ctx, GameFeel.prototype, 'info', 'punchInfo')
    this.recovery = new Recovery({
      // every reader of keys, sticks and buttons lets go when the window loses its focus, which a phone does not always say
      letGo: () => void page.win.dispatchEvent(new Event('blur')),
      pause: () => {
        if (ctx.phase === 'play' && !ctx.paused) ctx.hook('pause', true)
      },
      settle: () => {
        this.spring.rest()
        this.gate.clear()
        this.sound?.cap.clear()
        this.steps?.sound.clear()
      },
      sound: () => bus?.getContext() ?? null,
    })
    const read = (): void => {
      const s = getSettings()
      this.shake = s.screenShake ? Math.min(1, Math.max(0, s.shakeIntensity)) * (s.reduceMotion ? KICK.calm : 1) * (coarse() ? KICK.phone : 1) : 0
    }
    read()
    this.offs.push(
      watchPage(page, this.recovery),
      onSettingsChange(read),
      // one on one, and what a base siege does to the hero: the game says it as it happens
      follow(GameFeel.prototype, 'onHit', (_f, [tier]) => this.safe(() => this.landed(tier))),
      follow(GameFeel.prototype, 'onPlayerHurt', (_f, [tier]) => this.safe(() => this.taken(tier))),
      // (without a place: the player's own)
      follow(AudioBus.prototype, 'impact', (_a, [kind, , , at]) => {
        if (!at && kind !== 'clean') this.safe(() => this.caught(kind === 'parried'))
      }),
      // a move of the player's own is let go (what is further off than two metres has a place)
      follow(AudioBus.prototype, 'element', (_a, [cue, size = 1, at]) => {
        if (!at) this.safe(() => this.letGo(cue, size))
      }),
      // the hero's blows on a siege's soldiers, gates and turrets
      follow(Stage3.prototype, 'strike', (_s, [, , knock], met) => {
        if (met) this.safe(() => this.siegeBlow(knock >= 2))
      }),
      // the raid: the city's camera has just been placed
      follow(CityStand.prototype, 'step', (stand, [dt, , , camera, pinned]) => this.safe(() => this.stood(stand, dt, camera, pinned))),
    )
  }

  /** These run inside the game's own frame: they must never stop it. */
  private safe(what: () => void): void {
    if (this.broken) return
    try {
      what()
    } catch (e) {
      this.broken = true
      console.error('combat-hit-feel-audio-polish: hits are switched off', e)
    }
  }

  private get duel(): boolean {
    return DUELS.has(this.ctx.mode)
  }

  private get siege(): SiegeNow | null {
    return this.ctx.hook<SiegeNow | null>('siegeMatch')
  }

  // ---- a match ----

  private landed(tier: HitTier): void {
    if (this.duel) this.sound?.play(toFaction(this.ctx.element), LOUD.duel * (tier === 'light' ? 0.75 : 1))
  }

  private letGo(cue: Parameters<AudioBus['element']>[0], size: number): void {
    if (this.ctx.phase !== 'play' && !this.raid) return
    const id = this.casts.ask(cue, size, this.clock, this.raid ? this.mine : toFaction(this.ctx.element))
    if (id) this.sound?.play(id, (this.duel ? LOUD.duel : LOUD.siege) * Math.min(1, 0.55 + 0.45 * size))
  }

  private taken(tier: HitTier): void {
    this.casts.struck(this.clock)
    const by = this.other()
    if (by) this.sound?.play(by, (this.duel ? LOUD.duel : LOUD.siege) * (tier === 'light' ? 0.75 : 1))
  }

  private caught(parried: boolean): void {
    const { duel } = this
    if (duel || this.siege) this.sound?.play(parried ? 'parry' : 'guard', duel ? LOUD.duel : LOUD.siege)
  }

  /** Whom the player is up against (null: this is no fight of ours). Kept until the match is over. */
  private other(): FactionId | null {
    if (this.foe) return this.foe
    if (this.duel) {
      const { foe } = this.ctx.hook<{ foe?: { id: number } }>('duelInfo')
      const el = foe && this.ctx.hook<{ id: number; f: ElementId }[]>('fighterSpots').find((f) => f.id === foe.id)?.f
      return (this.foe = el ? toFaction(el) : null)
    }
    const o = this.siege?.o
    return (this.foe = o ? (o.player === 'defender' ? o.attacker : o.defender) : null)
  }

  private siegeBlow(heavy: boolean): void {
    this.sound?.play(toFaction(this.ctx.element), LOUD.siege * (heavy ? 1 : 0.8))
    // (one on one the game knocks the picture itself; on a siege's soldiers it does not)
    const m = this.gate.ask(heavy ? 'heavy' : 'light', this.clock)
    const p = m > 0 && this.feel ? this.ctx.player() : null
    if (!p) return
    const [right, up] = kickOnScreen(this.yawOf(this.ctx.camera), Math.sin(p.yaw), Math.cos(p.yaw))
    // (the game's own spring has the shake settings in it, and its own cap)
    this.feel!.kick(right, up, m)
  }

  private yawOf(camera: THREE.Camera): number {
    camera.getWorldDirection(this.look)
    return Math.atan2(this.look.x, this.look.z)
  }

  // ---- the raid on the walkable city ----

  private stood(stand: CityStand, dt: number, camera: THREE.PerspectiveCamera, pinned: boolean): void {
    if (this.raid?.raid !== stand.defense) this.enter(stand)
    this.raidCamera = camera
    this.raid!.update(stand.walker.state, this.told)
    const { spring } = this
    if (spring.still) return
    spring.step(Math.min(0.1, dt))
    // (placed anew every frame, so nothing has to be taken back; a pinned camera is somebody else's)
    if (pinned) return
    camera.translateX(spring.x)
    camera.translateY(spring.y)
  }

  private enter(stand: CityStand): void {
    this.raid = new RaidReader(stand.defense)
    this.spring.rest()
    void this.guards()
  }

  private mine: FactionId = 'stone'
  private guarded = false
  private gone = false

  /** The hero's guard out in the field belongs to another feature's part, fetched when a raid begins; so is this. */
  private async guards(): Promise<void> {
    this.mine = this.ctx.hook<{ faction: FactionId } | null>('cityInfo')?.faction ?? this.mine
    if (this.guarded) return
    this.guarded = true
    try {
      const { GuardParryController } = await import('../../bases/city-expansion/elemental-block-parry/index.ts')
      if (this.gone) return
      this.offs.push(follow(GuardParryController.prototype, 'receive', (_g, _a, r) => {
        if (r.kind === 'hit' || this.ctx.mode !== 'city') return
        this.safe(() => {
          const parried = r.kind !== 'blocked'
          this.sound?.play(parried ? 'parry' : 'guard', LOUD.raid)
          this.jolt(parried ? 'parry' : 'light', -r.dirX, -r.dirZ)
        })
      }))
    } catch {
      this.guarded = false // (no network: the next raid asks again)
    }
  }

  private readonly told: RaidTold = {
    landed: (heavy, far, dx, dz) => {
      const near = loudAt(far)
      const right = this.raidCamera ? kickOnScreen(this.yawOf(this.raidCamera), dx, dz)[0] : 0
      this.sound?.play(this.mine, LOUD.raid * near * (heavy ? 1 : 0.8), far > 3 ? right * 0.6 : 0)
      if (near === 1) this.jolt(heavy ? 'heavy' : 'light', dx, dz)
    },
    hurt: (dx, dz) => {
      this.sound?.play(RAIDERS[this.mine], LOUD.raid)
      this.jolt('hurt', dx, dz)
    },
  }

  private jolt(kind: Jolt, dx: number, dz: number): void {
    if (!this.raidCamera || this.shake <= 0) return
    const m = this.gate.ask(kind, this.clock)
    if (m <= 0) return
    const [right, up] = kickOnScreen(this.yawOf(this.raidCamera), dx, dz)
    this.spring.knock(right, up, m * this.shake)
  }

  // ---- the clock ----

  /** Every frame, on every screen. */
  update(dt: number): void {
    this.clock += dt
    this.recovery.step(dt)
    const { ctx, sound } = this
    const match = ctx.phase === 'intro' || ctx.phase === 'play'
    if (!match) this.foe = null
    if (sound && !sound.ready && (this.raid || match)) sound.prepare()
    if (!this.steps || this.stepless) return
    try {
      this.steps.update(dt, ctx.phase === 'play' && !ctx.paused)
    } catch (e) {
      // (then the game's own prints are heard, as they are)
      this.stepless = true
      this.steps.dispose()
      console.error('combat-hit-feel-audio-polish: the steps are switched off', e)
    }
  }

  onModeChange(): void {
    this.foe = null
    this.raid = null
    this.raidCamera = null
    this.spring.rest()
    this.gate.clear()
    this.casts.clear()
    this.steps?.onModeChange()
  }

  dispose(): void {
    this.gone = true
    this.steps?.dispose()
    for (const off of this.offs) off()
    this.offs.length = 0
    this.onModeChange()
  }

  /** For checks. */
  info() {
    return {
      steps: this.steps && { ...this.steps.made, foley: { ...this.steps.sound.made } },
      sound: this.sound && { ready: this.sound.ready, ...this.sound.cap.made }, jolts: { ...this.gate.made }, spring: Math.hypot(this.spring.x, this.spring.y),
      most: JOLT.most, recovery: { away: this.recovery.away, waking: this.recovery.waking, ...this.recovery.made }, feel: !!this.feel, raid: !!this.raid, broken: this.broken,
    }
  }
}

const coarse = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

let on: HitPolish | null = null

const plugin: FeaturePlugin & { readonly now: HitPolish | null } = {
  id: 'combat-hit-feel-audio-polish',
  label: 'Hit feel and sound polish',

  mount(ctx) {
    const mine = (on = new HitPolish(ctx, { doc: document, win: window }))
    return () => {
      mine.dispose()
      if (on === mine) on = null
    }
  },

  update(_ctx, dt) {
    on?.update(dt)
  },

  onModeChange() {
    on?.onModeChange()
  },

  get now() {
    return on
  },
}

export default plugin
