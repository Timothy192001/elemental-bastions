// Combat effects polish: what the fights still lack of trails, sparks, ground marks and weight. Opponents' limbs trail; hard,
// guarded and parried blows spray sparks the way they went; in sieges every blow does, and hard ones leave a brief mark
// and are felt. No page elements, no buttons, no lights. What is there already is not done twice: README.md.
import * as THREE from 'three'
import { toFaction, type FactionId } from '../../bases/core/index.ts'
import { Stage3 } from '../../bases/integration/stage3/index.ts'
import { CaptainAnimator, type CaptainState } from '../../game/captain.ts'
import { COMBO_LAST } from '../../game/combo.ts'
import type { Crowd } from '../../game/crowd.ts'
import { fitDecal } from '../../game/decals.ts'
import type { ElementId } from '../../game/elements.ts'
import { GameFeel } from '../../game/feel.ts'
import { LOAD_SHED } from '../../game/frame-budget.ts'
import { GroundDecals } from '../../game/ground-decals.ts'
import { HitConfirm } from '../../game/hit-confirm.ts'
import { KICK, type HitTier } from '../../game/hit-feel.ts'
import { chargeNow } from '../../game/hold-charge.ts'
import { ReactionWords } from '../../game/reaction-words.ts'
import { getSettings } from '../../game/settings.ts'
import { heightAt, surfaceAt } from '../../game/terrain.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { FAR, Limbs, factionAt } from './bodies.ts'
import { around, follow } from './follow.ts'
import { Pictures } from './meshes.ts'
import { Pool } from './pool.ts'
import { CALM, ChargeWatch, FELT, MARK, SHARE, feltOf, fightOf, leavesMark, markRadius, throwsSparks, tierFrom, wayOf, type Blow, type Fight, type Tier } from './rules.ts'
import { Trails } from './trails.ts'

/** seconds between two looks at the quality and the settings */
const ASK = 1
/** the most blows shown in one frame (a sweep through a rank of soldiers) */
const MOST = 5
/** a blow meets a body this far in front of its middle, and this high up (m) */
const SKIN = 0.35
const CHEST = 1.15
/** how far to either side the slope under a mark is read (m) */
const SLOPE = 0.5
/** the word a parry is told with (reaction-words.ts) floats this high over the chest (m) */
const WORD = 1.25

type Spot = { id: number; f: ElementId; x: number; z: number }

export class Polish {
  readonly pool = new Pool()
  readonly trails = new Trails()
  readonly pictures: Pictures
  private readonly limbs = new Limbs(this.trails)
  private readonly charge = new ChargeWatch()
  private readonly ctx: FeatureContext
  private readonly offs: (() => void)[] = []
  private readonly lights: THREE.Light[] = []
  private readonly way = { x: 0, z: 1 }
  private readonly look = new THREE.Vector3()
  private feel: GameFeel | null = null
  private fight: Fight | null = null
  private tier: Tier = 'medium'
  private calm = false
  private wait = 0
  private shown = 0
  private rest = 0
  /** the tier the game has just given the player's blow; a guard was just struck and nobody has said yet whose */
  private tierNow: HitTier = 'light'
  private guard = false
  private spot: { x: number; z: number } | null = null
  private asked = false
  broken = false
  readonly made = { felt: 0 }

  constructor(ctx: FeatureContext) {
    this.ctx = ctx
    this.pictures = new Pictures(ctx.scene, this.pool)
    const { offs } = this
    offs.push(
      follow(CaptainAnimator.prototype, 'update', (self, [dt, s]) => {
        // (the animator keeps its body to itself)
        if (this.fight && dt > 0) this.posed((self as unknown as { root: THREE.Object3D }).root, dt, s)
      }),
      // a blow of the player's in a match: how hard, then where
      follow(GameFeel.prototype, 'onHit', (_f, [tier]) => void (this.tierNow = tier)),
      follow(GameFeel.prototype, 'onBlocked', () => void (this.guard = true)),
      follow(HitConfirm.prototype, 'show', (_h, [kind, x, y, z]) => {
        const caught = kind === 'block'
        if (caught) this.guard = false
        if (this.fight) this.safe(() => this.landed(caught, x, y, z))
      }),
      follow(GameFeel.prototype, 'onPlayerHurt', (_f, [tier, right, up]) => {
        if (this.fight) this.safe(() => this.taken(tier, right, up))
      }),
      follow(ReactionWords.prototype, 'show', (_w, [word, , x, y, z]) => {
        if (this.fight && (word === 'PARRY' || word === 'PERFECT PARRY')) this.safe(() => this.parried(x, y - WORD, z))
      }),
      // ... and on a base siege's soldiers, gates and turrets (looked up first: a blow may take them away)
      around(Stage3.prototype, 'strike', (self, [t]) => {
        if (!this.fight) return null
        const id = typeof t === 'number' ? t : t.id
        const at = self.targets().find((q) => q.id === id)
        return at ? { x: at.x, z: at.z, r: at.r, thing: at.thing } : null
      }, (_s, args, met, at) => {
        if (met && at) this.safe(() => this.struck(at, args[3], args[4], args[5] ?? 0))
      }),
      follow(Stage3.prototype, 'draw', (self, [dt]) => {
        // (the crowd is part of what the siege was given, and stays with it)
        if (this.fight) this.drew(self, dt)
      }),
    )
    // whoever the game's feel is: met while a hook reads from it
    const stop = follow(GameFeel.prototype, 'info', (self) => void (this.feel = self))
    try {
      ctx.hook('punchInfo')
    } catch {
      // (then blows are only seen, not felt)
    } finally {
      stop()
    }
  }

  /** These run inside the game's own frame: they must never stop it. */
  private safe(what: () => void): void {
    if (this.broken) return
    try {
      what()
    } catch (e) {
      this.stop(e)
    }
  }

  private stop(e: unknown): void {
    this.broken = true
    this.clear()
    console.error('combat-vfx-polish: the effects are switched off', e)
  }

  // ---- bodies (every frame: no function or list is made here) ----

  private posed(root: THREE.Object3D, dt: number, s: CaptainState): void {
    if (this.broken) return
    try {
      this.follow(root, dt, s)
    } catch (e) {
      this.stop(e)
    }
  }

  private drew(stage: Stage3, dt: number): void {
    if (this.broken) return
    try {
      this.limbs.soldiers(stage, (stage as unknown as { h: { crowd: Crowd } }).h.crowd, dt, heightAt)
    } catch (e) {
      this.stop(e)
    }
  }

  private readonly factionAt = (x: number, z: number): FactionId | null => factionAt(this.ctx.hook<Spot[]>('fighterSpots'), x, z)

  private follow(root: THREE.Object3D, dt: number, s: CaptainState): void {
    const { ctx } = this
    let top = root
    while (top.parent && top.parent !== ctx.scene) top = top.parent
    if (!top.parent) return
    const at = top.position
    if (!this.asked) {
      this.asked = true
      this.spot = ctx.player()
    }
    const me = this.spot
    if (!me) return
    const far = (at.x - me.x) ** 2 + (at.z - me.z) ** 2
    // (the player's own: two never stand in one place)
    if (far < 1e-6 || far > FAR ** 2) return
    this.limbs.posed(root, at, dt, s, this.factionAt)
  }

  // ---- blows ----

  private landed(caught: boolean, x: number, y: number, z: number): void {
    const p = this.ctx.player()
    if (!p) return
    const dx = x - p.x
    const dz = z - p.z
    const d = Math.hypot(dx, dz) || 1
    const hard = this.tierNow === 'heavy' || this.tierNow === 'finisher'
    const charge = hard && !caught ? this.charge.now(chargeNow.match) : 0
    const blow: Blow = caught ? 'block' : charge > 0 ? 'charged' : hard ? 'heavy' : 'light'
    this.show(toFaction(this.ctx.element), blow, x - (dx / d) * SKIN, y, z - (dz / d) * SKIN, dx / d, dz / d, charge)
    this.press(blow, charge)
  }

  private taken(tier: HitTier, right: number, up: number): void {
    const p = this.ctx.player()
    const by = p && this.against(p.x, p.z)
    if (!by) return
    const { way } = this
    wayOf(this.yaw(), right, up, KICK.dip, way)
    this.show(by, tier === 'heavy' || tier === 'finisher' ? 'heavy' : 'light', p.x - way.x * SKIN, surfaceAt(p.x, p.z) + p.y + CHEST, p.z - way.z * SKIN, way.x, way.z, 0)
  }

  /** A blow caught on the player's guard glances off to the front. */
  private caught(): void {
    const p = this.ctx.player()
    if (!p) return
    const x = Math.sin(p.yaw)
    const z = Math.cos(p.yaw)
    this.show(toFaction(this.ctx.element), 'block', p.x + x * 0.5, surfaceAt(p.x, p.z) + p.y + CHEST, p.z + z * 0.5, x, z, 0)
  }

  private parried(x: number, y: number, z: number): void {
    const p = this.ctx.player()
    if (!p) return
    // away from whoever turned it aside: the player's faction if it was them, else the foe's
    const mine = Math.hypot(x - p.x, z - p.z) < 0.5
    const f = mine ? toFaction(this.ctx.element) : this.against(x, z)
    if (!f) return
    const dx = mine ? Math.sin(p.yaw) : p.x - x
    const dz = mine ? Math.cos(p.yaw) : p.z - z
    const d = Math.hypot(dx, dz) || 1
    this.show(f, 'parry', x + (dx / d) * 0.5, y, z + (dz / d) * 0.5, dx / d, dz / d, 0)
  }

  private struck(at: { x: number; z: number; r: number; thing: boolean }, fromX: number, fromZ: number, stun: number): void {
    // (a hard move stuns; of a chain of blows the last is the hard one)
    const hard = stun > 0 || this.ctx.hook<{ step: number }>('punchInfo').step >= COMBO_LAST
    const charge = hard ? this.charge.now(chargeNow.match) : 0
    const blow: Blow = charge > 0 ? 'charged' : hard ? 'heavy' : 'light'
    const dx = at.x - fromX
    const dz = at.z - fromZ
    const d = Math.hypot(dx, dz) || 1
    const skin = Math.min(d, at.thing ? at.r + 0.1 : SKIN)
    const x = at.x - (dx / d) * skin
    const z = at.z - (dz / d) * skin
    this.show(toFaction(this.ctx.element), blow, x, surfaceAt(x, z) + CHEST, z, dx / d, dz / d, charge)
    this.press(blow, charge)
  }

  /** Whom the blow on the one at (x, z) came from: the other side of a base siege, else whoever is nearest. */
  private against(x: number, z: number): FactionId | null {
    const siege = this.ctx.hook<Stage3['match'] | null>('siegeMatch')
    if (siege) return siege.o.player === 'defender' ? siege.o.attacker : siege.o.defender
    let near = Infinity
    let f: ElementId | null = null
    for (const s of this.ctx.hook<Spot[]>('fighterSpots')) {
      const d = Math.hypot(s.x - x, s.z - z)
      if (d >= near) continue
      near = d
      f = s.f
    }
    return f && toFaction(f)
  }

  private yaw(): number {
    this.ctx.camera.getWorldDirection(this.look)
    return Math.atan2(this.look.x, this.look.z)
  }

  private show(f: FactionId, blow: Blow, x: number, y: number, z: number, dx: number, dz: number, charge: number): void {
    const { fight, pool } = this
    if (!fight || this.shown >= MOST) return
    const sparks = throwsSparks(fight, blow)
    const mark = leavesMark(fight, blow)
    if (!sparks && !mark) return
    this.shown++
    if (!pool.live) this.pictures.daylight = this.daylight()
    if (sparks) pool.burst(f, blow, x, y, z, dx, dz, SHARE[this.tier] * LOAD_SHED.share * (this.calm ? CALM : 1))
    if (!mark || y - surfaceAt(x, z) > 2 || pool.covered(f, x, z)) return
    const r = markRadius(blow, charge)
    const k = fitDecal(x, z, r * 2, r * 2, surfaceAt, GroundDecals.clearAt)
    if (k < MARK.room) return
    const n = this.look.set(surfaceAt(x - SLOPE, z) - surfaceAt(x + SLOPE, z), 2 * SLOPE, surfaceAt(x, z - SLOPE) - surfaceAt(x, z + SLOPE)).normalize()
    pool.lay(f, x, surfaceAt(x, z), z, n.x, n.y, n.z, r * k)
  }

  /** The weight of the player's blow, through the game's own feel: its settings, its caps, and the longer hold wins. */
  private press(blow: Blow, charge: number): void {
    const { fight, feel } = this
    if (!fight || !feel || this.rest > 0) return
    const { stop, trauma, push } = feltOf(fight, blow, charge)
    if (!stop) return
    this.rest = FELT.gap
    this.made.felt++
    feel.hitStop(stop)
    if (trauma) feel.addTrauma(trauma)
    feel.pushIn(push, 0)
  }

  // ---- the frame ----

  /** The brightness of the match's sun and sky, 0.28-1. */
  private daylight(): number {
    let sun = 0
    let sky = 0
    for (const l of this.lights) {
      if ((l as THREE.DirectionalLight).isDirectionalLight) sun = Math.max(sun, l.intensity)
      else sky = Math.max(sky, l.intensity)
    }
    return sun + sky > 0 ? Math.min(1, Math.max(0.28, sun * 0.26 + sky * 0.3)) : 1
  }

  update(dt: number): void {
    if (this.broken) return
    const { ctx, pool, trails } = this
    const fight = fightOf(ctx.mode, ctx.phase)
    if (fight !== this.fight) {
      this.clear()
      this.fight = fight
      this.wait = 0
      this.lights.length = 0
      if (fight) for (const o of ctx.scene.children) if ((o as THREE.DirectionalLight).isDirectionalLight || (o as THREE.HemisphereLight).isHemisphereLight) this.lights.push(o as THREE.Light)
    }
    this.asked = false
    this.shown = 0
    if (!fight) return
    if (this.guard) {
      this.guard = false
      this.safe(() => this.caught())
    }
    this.charge.step(dt, chargeNow.match)
    this.rest -= dt
    if ((this.wait -= dt) <= 0) {
      this.wait = ASK
      this.calm = getSettings().reduceMotion
      this.tier = tierFrom(ctx.hook<{ tier?: string }>('perfInfo').tier)
      if (!pool.live) this.pictures.daylight = this.daylight()
    }
    // (a match that is paused stands still, and so does what flies in it)
    const go = ctx.paused ? 0 : dt
    pool.step(go)
    trails.step(go)
    this.limbs.step(go)
    this.pictures.draw(pool, trails, go)
  }

  clear(): void {
    this.limbs.clear()
    this.pool.clear()
    this.pictures.hide()
    this.guard = false
    this.spot = null
  }

  dispose(): void {
    for (const off of this.offs) off()
    this.fight = null
    this.clear()
    this.pictures.dispose()
  }
}

let on: Polish | null = null

const plugin: FeaturePlugin & { readonly now: Polish | null } = {
  id: 'combat-vfx-polish',
  label: 'Combat effects polish',

  mount(ctx) {
    const mine = (on = new Polish(ctx))
    return () => {
      mine.dispose()
      if (on === mine) on = null
    }
  },

  update(_ctx, dt) {
    on?.update(dt)
  },

  /** For checks. */
  get now() {
    return on
  },
}

export default plugin
