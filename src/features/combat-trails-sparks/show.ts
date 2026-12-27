// What is made of a fight: ribbons behind thrown moves in every match; and in the matches that had none of it (rules.ts
// `partOf`) sparks off each blow the way it went, a ring on the ground under the hard ones, foes' striking limbs, and weight
// behind a charged blow. register.ts tells it what happens.
import * as THREE from 'three'
import { toFaction } from '../../bases/core/index.ts'
import type { CaptainState } from '../../game/captain.ts'
import { fitDecal } from '../../game/decals.ts'
import type { ElementId } from '../../game/elements.ts'
import type { GameFeel } from '../../game/feel.ts'
import { LOAD_SHED } from '../../game/frame-budget.ts'
import { GroundDecals } from '../../game/ground-decals.ts'
import { KICK, kickOnScreen, type HitTier } from '../../game/hit-feel.ts'
import { chargeNow } from '../../game/hold-charge.ts'
import type { KitRunner } from '../../game/kit-run.ts'
import type { TechniqueRunner } from '../../game/techniques-run.ts'
import { surfaceAt } from '../../game/terrain.ts'
import { inside, type MoveRunner } from '../charged-techniques/seam.ts'
import type { FeatureContext } from '../types.ts'
import { Pictures } from './draw.ts'
import { Pool } from './pool.ts'
import { Ribbons } from './ribbons.ts'
import { CALM, ChargeWatch, FAR, FELT, LIMB, LOOK, LOOK_OF, MOST, RING, SHARE, between, burstRing, nudgeOf, partOf, ringOf, tierFrom, wayOf, type Blow, type Tier } from './rules.ts'
import { Fliers, Limbs } from './sources.ts'

/** seconds between two looks at the quality */
const ASK = 1
/** a blow meets a body this far in front of its middle, and this high up (m) */
const SKIN = 0.35
const CHEST = 1.15
/** how far to either side the slope under a ring is read (m) */
const SLOPE = 0.5
/** the word a parry is told with (reaction-words.ts) floats this high over the chest (m) */
const WORD = 1.25

type Spot = { id: number; f: ElementId; x: number; z: number }

export class Show {
  readonly pool = new Pool()
  readonly ribbons = new Ribbons()
  readonly pictures: Pictures
  readonly made = { held: 0, nudged: 0 }
  broken = false
  /** the game's own feel (its settings, its caps) and the runners of the older moves, as they are met */
  feel: GameFeel | null = null
  techniques: TechniqueRunner | null = null
  kit: KitRunner | null = null
  private readonly ctx: FeatureContext
  private readonly fliers = new Fliers(this.ribbons)
  private readonly limbs = new Limbs(this.ribbons)
  private readonly charge = new ChargeWatch()
  private readonly lights: THREE.Light[] = []
  private readonly way = { x: 0, z: 1 }
  private readonly v = new THREE.Vector3()
  private part: 0 | 1 | 2 = 0
  private tier: Tier = 'medium'
  private wait = 0
  /** seconds this frame goes on (none in a pause, few in a hold), and whether its ribbons are drawn yet */
  private go = 0
  private drawn = false
  private shown = 0
  private rest = 0
  private pause = 0
  private tierNow: HitTier = 'light'
  /** the player's guard was struck and nobody has said yet whose it was */
  private guard = false
  private me: { x: number; z: number } | null = null
  private asked = false

  constructor(ctx: FeatureContext) {
    this.ctx = ctx
    this.pictures = new Pictures(ctx.scene, this.pool)
  }

  set calm(on: boolean) {
    this.ribbons.calm = on
    this.pictures.calm.value = on ? 1 : 0
  }
  get calm(): boolean {
    return this.ribbons.calm
  }

  /** What is told below happens in the middle of the game's own frame: it must never stop it. */
  stop(e: unknown): void {
    this.broken = true
    this.clear()
    console.error('combat-trails-sparks: the effects are switched off', e)
  }

  // ---- what happens (only where all of ours is on) ----

  private get bare(): boolean {
    return this.part === 2 && !this.broken
  }

  /** The tier the game has just given the player's blow; where it landed is told next. */
  hit(tier: HitTier): void {
    this.tierNow = tier
  }

  landed(caught: boolean, x: number, y: number, z: number): void {
    if (caught) this.guard = false
    const p = this.bare ? this.ctx.player() : null
    if (!p) return
    const dx = x - p.x
    const dz = z - p.z
    const d = Math.sqrt(dx * dx + dz * dz) || 1
    const hard = this.tierNow === 'heavy' || this.tierNow === 'finisher'
    const charge = hard && !caught ? this.charge.now(chargeNow.match) : 0
    const blow: Blow = caught ? 'block' : charge > 0 ? 'charged' : hard ? 'heavy' : 'light'
    this.show(LOOK_OF[this.ctx.element], blow, x - (dx / d) * SKIN, y, z - (dz / d) * SKIN, dx / d, dz / d, charge)
    if (blow === 'charged') this.hold(charge)
  }

  /** A blow came in on the player, who was knocked (right, up) on the screen by it. */
  taken(tier: HitTier, right: number, up: number): void {
    const p = this.bare ? this.ctx.player() : null
    const by = p ? this.lookNear(p.x, p.z, Infinity) : -1
    if (!p || by < 0) return
    const { way } = this
    wayOf(this.yaw(), right, up, KICK.dip, way)
    this.show(by, tier === 'heavy' || tier === 'finisher' ? 'heavy' : 'light', p.x - way.x * SKIN, surfaceAt(p.x, p.z) + p.y + CHEST, p.z - way.z * SKIN, way.x, way.z, 0)
  }

  /** Somebody's guard was struck, the player with them; `landed` says so if it was not the player's own. */
  blocked(): void {
    this.guard = true
  }

  private own(): void {
    this.guard = false
    const p = this.bare ? this.ctx.player() : null
    if (!p) return
    const x = Math.sin(p.yaw)
    const z = Math.cos(p.yaw)
    this.show(LOOK_OF[this.ctx.element], 'block', p.x + x * 0.5, surfaceAt(p.x, p.z) + p.y + CHEST, p.z + z * 0.5, x, z, 0)
  }

  /** The word over whoever has turned a blow aside, at (x, y, z). */
  word(text: string, x: number, y: number, z: number): void {
    if (!this.bare || (text !== 'PARRY' && text !== 'PERFECT PARRY')) return
    const p = this.ctx.player()
    if (!p) return
    const mx = p.x - x
    const mz = p.z - z
    const d = Math.sqrt(mx * mx + mz * mz)
    const mine = d < 0.5
    const look = mine ? LOOK_OF[this.ctx.element] : this.lookNear(x, z, 1)
    if (look < 0) return
    const dx = mine ? Math.sin(p.yaw) : mx / d
    const dz = mine ? Math.cos(p.yaw) : mz / d
    this.show(look, 'parry', x + dx * 0.5, y - WORD, z + dz * 0.5, dx, dz, 0)
  }

  /** An element bursts at (x, y, z): its ring, and a nudge of the picture when that is near the player. */
  burst(el: ElementId, x: number, y: number, z: number, size: number): void {
    const r = this.bare ? burstRing(size) : 0
    if (!r || y - surfaceAt(x, z) > RING.high) return
    const p = this.ctx.player()
    if (!p) return
    const dx = p.x - x
    const dz = p.z - z
    const far = Math.sqrt(dx * dx + dz * dz)
    if (far > FAR || this.shown >= MOST) return
    if (this.ring(LOOK_OF[el], x, z, r)) this.shown++
    const m = nudgeOf(size, far)
    if (!m || this.calm || !this.feel || this.pause > 0) return
    this.pause = FELT.pause
    this.made.nudged++
    const [right, up] = kickOnScreen(this.yaw(), dx, dz)
    this.feel.kick(right, up, m)
  }

  /** The number of whoever of the others stands nearest to (x, z), within `most` metres; -1: nobody. */
  private lookNear(x: number, z: number, most: number): number {
    let best = most * most
    let look = -1
    for (const s of this.ctx.hook<Spot[]>('fighterSpots')) {
      const d = (s.x - x) * (s.x - x) + (s.z - z) * (s.z - z)
      if (d >= best) continue
      best = d
      look = LOOK[toFaction(s.f)]
    }
    return look
  }
  private readonly lookAt = (x: number, z: number): number => this.lookNear(x, z, 1)

  private yaw(): number {
    this.ctx.camera.getWorldDirection(this.v)
    return Math.atan2(this.v.x, this.v.z)
  }

  private show(look: number, blow: Blow, x: number, y: number, z: number, dx: number, dz: number, charge: number): void {
    if (this.shown >= MOST) return
    this.shown++
    this.pool.burst(look, blow, x, y, z, dx, dz, SHARE[this.tier] * LOAD_SHED.share * (this.calm ? CALM : 1))
    const r = ringOf(blow, charge)
    if (r && y - surfaceAt(x, z) < RING.high) this.ring(look, x + dx * SKIN, z + dz * SKIN, r)
  }

  /** False: there is one already, or the ground has no room for it. */
  private ring(look: number, x: number, z: number, r: number): boolean {
    const { pool } = this
    if (pool.covered(look, x, z, r)) return false
    const k = fitDecal(x, z, r * 2, r * 2, surfaceAt, GroundDecals.clearAt)
    if (k < RING.room) return false
    const n = this.v.set(surfaceAt(x - SLOPE, z) - surfaceAt(x + SLOPE, z), 2 * SLOPE, surfaceAt(x, z - SLOPE) - surfaceAt(x, z + SLOPE)).normalize()
    pool.lay(look, x, surfaceAt(x, z), z, n.x, n.y, n.z, r * k)
    return true
  }

  /** The weight of a charged blow, through the game's own feel: the longer hold wins, and Screen shake is obeyed there. */
  private hold(charge: number): void {
    if (this.calm || !this.feel || this.rest > 0) return
    this.rest = FELT.rest
    this.made.held++
    this.feel.hitStop(between(FELT.hold, charge))
    this.feel.pushIn(between(FELT.push, charge), 0)
  }

  // ---- bodies and thrown moves (every frame: no function or list is made here) ----

  /** `root` has just been posed. */
  posed(root: THREE.Object3D, dt: number, s: CaptainState): void {
    if (!this.bare || !(dt > 0)) return
    const { ctx } = this
    let top = root
    while (top.parent && top.parent !== ctx.scene) top = top.parent
    if (!top.parent) return
    const at = top.position
    if (!this.asked) {
      this.asked = true
      this.me = ctx.player()
    }
    const { me } = this
    if (!me) return
    const dx = at.x - me.x
    const dz = at.z - me.z
    const far = dx * dx + dz * dz
    // (the player's own: two never stand in one place, and theirs draw already: faction-weapon-trails)
    if (far < 1e-6 || far > LIMB.far * LIMB.far) return
    this.limbs.posed(root, at, dt, s, this.lookAt)
  }

  /** The bodies are posed and the thrown moves are where they are drawn: the ribbons are laid up to them. */
  draw(runner: MoveRunner | null): void {
    if (!this.part || this.broken) return
    const { fliers } = this
    fliers.begin(this.ctx.camera)
    if (runner) fliers.field(inside(runner).world.things)
    if (this.techniques) fliers.techniques(this.techniques)
    if (this.kit) fliers.kit(this.kit)
    fliers.end()
    this.pictures.drawRibbons(this.ribbons, this.drawn ? 0 : this.go)
    this.drawn = true
  }

  // ---- the frame ----

  /** The brightness of the match's sun and sky, 0.28-1. */
  private daylight(): number {
    let sun = 0
    let sky = 0
    for (let i = 0; i < this.lights.length; i++) {
      const l = this.lights[i]
      if ((l as THREE.DirectionalLight).isDirectionalLight) sun = Math.max(sun, l.intensity)
      else sky = Math.max(sky, l.intensity)
    }
    return sun + sky > 0 ? Math.min(1, Math.max(0.28, sun * 0.26 + sky * 0.3)) : 1
  }

  private begin(part: 0 | 1 | 2): void {
    this.clear()
    this.part = part
    this.wait = 0
    this.lights.length = 0
    if (part) for (const o of this.ctx.scene.children) if ((o as THREE.DirectionalLight).isDirectionalLight || (o as THREE.HemisphereLight).isHemisphereLight) this.lights.push(o as THREE.Light)
  }

  update(dt: number): void {
    if (this.broken) return
    const { ctx } = this
    const part = partOf(ctx.mode, ctx.phase)
    if (part !== this.part) this.begin(part)
    if (!part) return
    // (nobody drew the last frame: a match without the move buttons)
    if (!this.drawn) this.draw(null)
    this.drawn = this.asked = false
    if (this.guard) this.own()
    this.shown = 0
    this.charge.step(dt, chargeNow.match)
    if (this.rest > 0) this.rest -= dt
    if (this.pause > 0) this.pause -= dt
    if ((this.wait -= dt) <= 0) {
      this.wait = ASK
      this.tier = tierFrom(ctx.hook<{ tier?: string }>('perfInfo').tier)
      this.pictures.lit.value = this.daylight()
    }
    // (a match that is paused stands still, one that holds for a blow nearly does, and so does what flies in it)
    this.go = ctx.paused ? 0 : this.feel ? dt * this.feel.timeScale() : dt
    this.pool.step(this.go)
    this.ribbons.step(this.go)
    this.limbs.step(this.go)
    this.pictures.drawBursts(this.pool)
  }

  clear(): void {
    this.fliers.clear()
    this.limbs.clear()
    this.ribbons.clear()
    this.pool.clear()
    this.pictures.hide()
    this.guard = false
    this.me = null
    this.rest = this.pause = 0
  }

  dispose(): void {
    this.part = 0
    this.clear()
    this.pictures.dispose()
  }
}
