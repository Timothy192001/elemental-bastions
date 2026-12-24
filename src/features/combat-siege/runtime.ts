// Finds the fight that is going on, puts the adapters that belong to it over it, steps them, and takes everything away
// again when it is over. Loaded only once there is a fight (`register.ts`).
import * as THREE from 'three'
import type { BaseHero } from '../../bases/hero/index.ts'
import { ChampionAdapter } from './adapters/champion.ts'
import { ComboAdapter } from './adapters/combo.ts'
import { FeelAdapter } from './adapters/feel.ts'
import { FlipsAdapter } from './adapters/flips.ts'
import { GuardAdapter } from './adapters/guard.ts'
import { SurgeAdapter } from './adapters/surge.ts'
import { TrapsAdapter } from './adapters/traps.ts'
import { WavesAdapter } from './adapters/waves.ts'
import { DefenseArena } from './arena-defense.ts'
import { DuelArena } from './arena-duel.ts'
import { Controls } from './controls.ts'
import { CityHeroSeat } from './hero-seat.ts'
import { gameOf, isTier, onPhone, raidOf, type CombatSiegeContext } from './host.ts'
import { PaceKeeper } from './pace.ts'
import type { Act, Adapter, AdapterId, Arena, Links, Stage, Tier } from './types.ts'

/** The longest step (s): the game's own. */
const STEP = 0.05

type Make = () => Adapter

/** One fight with everything laid over it. */
export class FightStage implements Stage {
  readonly arena: Arena
  readonly root = new THREE.Group()
  readonly links: Links = {}
  readonly hero: CityHeroSeat | null
  readonly adapters: Adapter[] = []
  /** the ones that broke, and are off for this fight */
  readonly failed: AdapterId[] = []
  camera: THREE.Camera | null
  private readonly pace: PaceKeeper
  private readonly controls: Controls
  private readonly waiting: { id: AdapterId; make: Make }[]
  private renderer: THREE.WebGLRenderer | null
  private target: THREE.WebGLRenderTarget | null = null
  private targetKnown = false
  private readonly cold: THREE.Object3D[] = []
  private readonly hooks: { before: THREE.Scene['onBeforeRender']; after: THREE.Scene['onAfterRender'] } | null = null
  private shaken = 0

  constructor(arena: Arena, ctx: unknown, tier: Tier) {
    this.arena = arena
    this.pace = new PaceKeeper(tier, onPhone())
    this.root.name = 'combat-siege'
    arena.scene.add(this.root)
    const game = gameOf(ctx)
    const raid = arena instanceof DefenseArena ? arena : null
    const c = ctx as CombatSiegeContext | null
    // (the city has a camera and a renderer of its own, which are learnt from its first picture)
    this.camera = raid ? null : (game?.camera ?? null)
    this.renderer = raid ? null : (game?.renderer ?? null)
    if (!raid && game) {
      this.target = game.post?.sceneTarget?.() ?? null
      this.targetKnown = true
    }
    this.hero = raid ? new CityHeroSeat(raid, this.links) : null
    if (raid && c?.hero) this.hero!.take(c.hero as BaseHero)
    const acts: Act[] = raid ? ['surge', 'strike', 'guard', 'flip', 'trap'] : arena.ownSurge ? [] : ['surge']
    this.controls = new Controls(arena.hud, acts, () => !arena.held())
    this.waiting = this.list(raid)
    if (raid) {
      const { scene } = arena
      this.hooks = { before: scene.onBeforeRender, after: scene.onAfterRender }
      scene.onBeforeRender = this.beforeRender
      scene.onAfterRender = this.afterRender
    }
  }

  private list(raid: DefenseArena | null): { id: AdapterId; make: Make }[] {
    const all: { id: AdapterId; make: Make }[] = [
      { id: 'trails-and-sparks', make: () => new FeelAdapter(this) },
      { id: 'combo-chains', make: () => new ComboAdapter(this) },
      { id: 'counter-guard', make: () => new GuardAdapter(this) },
      { id: 'flips-and-cloth', make: () => new FlipsAdapter(this) },
    ]
    if (!this.arena.ownSurge) all.push({ id: 'surge-ultimates', make: () => new SurgeAdapter(this) })
    if (!raid) return all
    const { layout } = raid
    if (WavesAdapter.fits()) all.push({ id: 'wave-director', make: () => new WavesAdapter(this, raid) })
    if (layout) all.push({ id: 'defense-traps', make: () => new TrapsAdapter(this, raid, layout) })
    all.push({ id: 'siege-champion', make: () => new ChampionAdapter(this, raid) })
    return all
  }

  get tier(): Tier {
    return this.pace.tier
  }
  get lean(): boolean {
    return this.pace.lean
  }
  /** Everybody has arrived. */
  get complete(): boolean {
    return !this.waiting.length
  }

  say(text: string): void {
    this.controls.say(text)
  }
  pressed(act: Act): boolean {
    return this.controls.pressed(act)
  }
  holding(act: Act): boolean {
    return this.controls.holding(act)
  }
  offer(act: Act, on: boolean): void {
    this.controls.offer(act, on)
  }
  /** For scripts and tests: as if the key had been used. */
  act(act: Act, on?: boolean): void {
    if (on === undefined) this.controls.tap(act)
    else this.controls.hold(act, on)
  }

  update(raw: number): void {
    // one a frame, so that no frame carries them all
    const next = this.waiting.shift()
    if (next) this.guarded(next.id, () => this.adapters.push(next.make()))
    this.warm()
    // (its clock also when it is halted: that is how it knows)
    const dt = Math.min(STEP, raw)
    if (this.arena.kind === 'defense') this.arena.read(dt)
    if (this.arena.held()) return
    if (this.arena.kind !== 'defense') this.arena.read(dt)
    if (this.complete && (this.pace.frame(raw) || this.pace.under(this.arena.tier()))) {
      for (const a of this.adapters) a.setTier?.(this.pace.tier)
    }
    for (const a of [...this.adapters]) this.guarded(a.id, () => a.update(dt))
    this.controls.update(dt)
  }

  /** An adapter that fails goes, and the fight goes on without it. */
  private guarded(id: AdapterId, run: () => void): void {
    try {
      run()
    } catch (e) {
      console.warn(`combat-siege: ${id} is off for this fight.`, e)
      this.failed.push(id)
      const i = this.adapters.findIndex((a) => a.id === id)
      if (i < 0) return
      const [a] = this.adapters.splice(i, 1)
      try {
        a.dispose()
      } catch { /* it was broken already */ }
    }
  }

  /** Whatever is new gets its shaders compiled before it is first seen. */
  private warm(): void {
    const { renderer, camera } = this
    for (const o of this.root.children) if (!o.userData.combatSiegeWarm) {
      o.userData.combatSiegeWarm = true
      this.cold.push(o)
    }
    if (!renderer || !camera || !this.targetKnown || !this.cold.length) return
    const was = renderer.getRenderTarget()
    renderer.setRenderTarget(this.target)
    for (const o of this.cold.splice(0)) renderer.compileAsync(o, camera, this.arena.scene).catch(() => undefined)
    renderer.setRenderTarget(was)
  }

  /** The city sets its camera anew each frame and draws at once: the tremble goes on in between, and off again after. */
  private readonly beforeRender: THREE.Scene['onBeforeRender'] = (...args) => {
    this.hooks!.before.apply(this.arena.scene, args)
    const [renderer, , camera] = args
    this.renderer = renderer
    this.camera ??= camera
    this.target = renderer.getRenderTarget()
    this.targetKnown = true
    if (camera !== this.camera) return
    const now = performance.now()
    const dt = Math.min(STEP, this.shaken ? (now - this.shaken) / 1000 : 0)
    this.shaken = now
    const shake = this.feel?.juice?.shake
    if (!shake) return
    shake.apply(dt)
    camera.updateMatrixWorld()
  }

  private readonly afterRender: THREE.Scene['onAfterRender'] = (...args) => {
    if (args[2] === this.camera) {
      this.feel?.juice?.shake.remove()
      args[2].updateMatrixWorld()
    }
    this.hooks!.after.apply(this.arena.scene, args)
  }

  private get feel(): FeelAdapter | undefined {
    return this.adapters.find((a): a is FeelAdapter => a instanceof FeelAdapter)
  }

  dispose(): void {
    const { scene } = this.arena
    this.waiting.length = 0
    for (const a of this.adapters.splice(0).reverse()) {
      try {
        a.dispose()
      } catch (e) {
        console.warn(`combat-siege: ${a.id} did not leave cleanly.`, e)
      }
    }
    this.controls.dispose()
    this.hero?.dispose()
    if (this.hooks) {
      if (scene.onBeforeRender === this.beforeRender) scene.onBeforeRender = this.hooks.before
      if (scene.onAfterRender === this.afterRender) scene.onAfterRender = this.hooks.after
    }
    this.arena.dispose()
    this.root.clear()
    this.root.removeFromParent()
  }
}

export class CombatSiege {
  stage: FightStage | null = null

  /** Once a frame, with real seconds. */
  update(ctx: unknown, dt: number): void {
    if (!(dt > 0) || !Number.isFinite(dt)) return
    const raid = raidOf(ctx)
    const { stage } = this
    if (stage) {
      const same = stage.arena instanceof DefenseArena ? stage.arena.defense === raid : !raid?.group?.parent
      if (!same || !stage.arena.valid()) this.end()
    }
    this.stage ??= this.begin(ctx, raid)
    this.stage?.update(dt)
  }

  private begin(ctx: unknown, raid: ReturnType<typeof raidOf>): FightStage | null {
    const arena: Arena | null = DefenseArena.find(raid) ?? DuelArena.find(gameOf(ctx))
    if (!arena) return null
    const told = (ctx as CombatSiegeContext | null)?.tier
    return new FightStage(arena, ctx, isTier(told) ? told : arena.tier())
  }

  end(): void {
    this.stage?.dispose()
    this.stage = null
  }
}
