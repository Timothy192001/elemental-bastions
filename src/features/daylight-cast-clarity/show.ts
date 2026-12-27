// What is made of a fight: a dark backing behind everything thrown, dark-rimmed sparks where it leaves the hand and where it
// strikes, and short marks on the ground under whoever throws and where a throw comes down. register.ts tells it what happens.
import * as THREE from 'three'
import { chargeElement, type ChargeElement } from '../../game/hold-charge.ts'
import { fitDecal } from '../../game/decals.ts'
import type { ElementId } from '../../game/elements.ts'
import { LOAD_SHED } from '../../game/frame-budget.ts'
import { GroundDecals } from '../../game/ground-decals.ts'
import type { KitRunner } from '../../game/kit-run.ts'
import type { SeismicSlamVisuals } from '../../game/seismic-slam-visuals.ts'
import type { TechniqueRunner } from '../../game/techniques-run.ts'
import { inside, type MoveRunner } from '../charged-techniques/seam.ts'
import { Ground } from '../combat-trails-sparks/ground.ts'
import { Pool } from '../combat-trails-sparks/pool.ts'
import { Ribbons } from '../combat-trails-sparks/ribbons.ts'
import { CALM, LOOK, SHARE, partOf, tierFrom, type Tier } from '../combat-trails-sparks/rules.ts'
import { Fliers } from '../combat-trails-sparks/sources.ts'
import type { FeatureContext } from '../types.ts'
import { Pictures } from './draw.ts'
import { FAR, LEAST, Lately, MARK, MOST, beatOf, glare, landMark, launchMark, marksLanding, sparksOf, type Beat } from './rules.ts'

type Told = Parameters<SeismicSlamVisuals['event']>
export type Happening = Pick<Told[0], 'type' | 'el' | 'by' | 'x' | 'y' | 'z' | 'yaw' | 'size'>
export type Bodies = Told[1]

/** seconds between two looks at the quality and the sun */
const ASK = 1
/** how far to either side the slope under a mark is read (m) */
const SLOPE = 0.5
/** a throw leaves the hand about this high (m) */
const HAND = 1.25
/** how big the computer's older throws count */
const OLDER = 0.7

const lookOf = (el: ElementId | ChargeElement): number => LOOK[chargeElement(el)]

export class Show {
  readonly pool = new Pool()
  readonly ribbons = new Ribbons()
  readonly pictures: Pictures
  broken = false
  techniques: TechniqueRunner | null = null
  kit: KitRunner | null = null
  /** how fast the match runs now (1: as ever; less while it holds for a blow) */
  pace: () => number = () => 1
  private readonly ctx: FeatureContext
  private readonly fliers = new Fliers(this.ribbons)
  private readonly lately = new Lately()
  private readonly ground = new Ground()
  private readonly at = new Float32Array(3)
  private readonly v = new THREE.Vector3()
  private on = false
  private tier: Tier = 'medium'
  private wait = 0
  private clock = 0
  private go = 0
  private drawn = false
  private shown = 0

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
    this.pictures.stay(false)
    console.error('daylight-cast-clarity: the effects are switched off', e)
  }

  // ---- what happens ----

  /** Height of the drawn ground. (`surfaceAt` leaves 300 bytes behind for each of the forty looks a mark takes.) */
  private readonly heightAt = (x: number, z: number): number => {
    const { at } = this
    at[0] = x
    at[1] = 0
    at[2] = z
    this.ground.lift(at)
    return at[1]
  }

  /** Something happened to a move of the player's or of their opponent's; `y` is over the ground. */
  told(e: Happening, bodies: Bodies): void {
    const beat = beatOf(e.type)
    if (!beat || e.size < LEAST) return
    const look = lookOf(e.el)
    if (beat === 'launch') {
      // the mark lies under whoever throws, not under what is thrown
      const known = bodies.part(e.by, 'hips', this.v)
      this.launch(look, known ? this.v.x : e.x, known ? this.v.z : e.z, e.x, this.heightAt(e.x, e.z) + (e.y || HAND), e.z, e.yaw, e.size)
    } else this.strike(beat, look, e.x, e.y, e.z, e.yaw, e.size, false)
  }

  /** A throw of the computer's older moves, of which only the thrower is told. `winds`: they wind up first, so nothing has
   *  left the hand yet. */
  thrown(el: ElementId, x: number, z: number, yaw: number, winds: boolean): void {
    if (winds) {
      if (this.may(x, z)) this.lay(lookOf(el), x, z, launchMark(OLDER))
      return
    }
    const hx = x + Math.sin(yaw) * 0.6
    const hz = z + Math.cos(yaw) * 0.6
    this.launch(lookOf(el), x, z, hx, this.heightAt(hx, hz) + HAND, hz, yaw, OLDER)
  }

  /** An element bursts at (x, y, z), a place in the world. */
  burst(el: ElementId, x: number, y: number, z: number, size: number): void {
    if (size >= LEAST) this.strike('land', lookOf(el), x, y - this.heightAt(x, z), z, NaN, size, true)
  }

  /** Room for one more in this frame, near enough to the player to be seen? */
  private may(x: number, z: number): boolean {
    if (!this.on || this.broken || this.shown >= MOST) return false
    const p = this.ctx.player()
    if (!p) return false
    const dx = x - p.x
    const dz = z - p.z
    if (dx * dx + dz * dz > FAR * FAR) return false
    this.shown++
    return true
  }

  private get share(): number {
    return SHARE[this.tier] * LOAD_SHED.share * (this.calm ? CALM : 1)
  }

  private launch(look: number, x: number, z: number, hx: number, hy: number, hz: number, yaw: number, size: number): void {
    if (!this.may(x, z)) return
    this.lay(look, x, z, launchMark(size))
    this.pool.burst(look, sparksOf('launch', size), hx, hy, hz, Math.sin(yaw), Math.cos(yaw), this.share)
  }

  /** `yaw`: the way it flew, or NaN if nobody says. `y` over the ground. */
  private strike(beat: Beat, look: number, x: number, y: number, z: number, yaw: number, size: number, burst: boolean): void {
    if (beat !== 'land') {
      // (a hit's own burst, told next, is the same contact)
      if (!this.lately.first(x, z, this.clock) || !this.may(x, z)) return
      // off a body on the way the blow went, off a guard back the way it came
      const s = beat === 'block' ? -1 : 1
      this.pool.burst(look, sparksOf(beat, size), x, this.heightAt(x, z) + Math.max(y, 0.3), z, Math.sin(yaw) * s, Math.cos(yaw) * s, this.share)
      return
    }
    const mark = y < MARK.high && marksLanding(this.ctx.mode, look, burst)
    const first = this.lately.first(x, z, this.clock)
    if ((!mark && !first) || !this.may(x, z)) return
    if (mark) this.lay(look, x, z, landMark(size))
    if (!first) return
    // to all sides: half of them one way, half the other
    const way = Number.isNaN(yaw) ? (x * 12.9 + z * 78.2) % Math.PI : yaw + Math.PI / 2
    const up = this.heightAt(x, z) + Math.max(y, 0.3)
    const kind = sparksOf(beat, size)
    this.pool.burst(look, kind, x, up, z, Math.sin(way), Math.cos(way), this.share * 0.6)
    this.pool.burst(look, kind, x, up, z, -Math.sin(way), -Math.cos(way), this.share * 0.6)
  }

  private lay(look: number, x: number, z: number, r: number): void {
    const { pool, heightAt } = this
    if (pool.covered(look, x, z, r)) return
    const k = fitDecal(x, z, r * 2, r * 2, heightAt, GroundDecals.clearAt)
    if (k < MARK.room) return
    const n = this.v.set(heightAt(x - SLOPE, z) - heightAt(x + SLOPE, z), 2 * SLOPE, heightAt(x, z - SLOPE) - heightAt(x, z + SLOPE)).normalize()
    pool.lay(look, x, heightAt(x, z), z, n.x, n.y, n.z, r * k)
  }

  // ---- the frame ----

  /** The thrown moves are where they are drawn: the trails are laid up to them. */
  draw(runner: MoveRunner | null): void {
    if (!this.on || this.broken) return
    const { fliers } = this
    fliers.begin(this.ctx.camera)
    if (runner) fliers.field(inside(runner).world.things)
    if (this.techniques) fliers.techniques(this.techniques)
    if (this.kit) fliers.kit(this.kit)
    fliers.end()
    this.pictures.drawTrails(this.ribbons, this.drawn ? 0 : this.go)
    this.drawn = true
  }

  /** The strongest sun over the match. */
  private sun(): number {
    let most = 0
    const { children } = this.ctx.scene
    for (let i = 0; i < children.length; i++) {
      const l = children[i] as THREE.DirectionalLight
      if (l.isDirectionalLight && l.visible && l.intensity > most) most = l.intensity
    }
    return most
  }

  update(dt: number): void {
    if (this.broken) return
    const { ctx } = this
    const on = partOf(ctx.mode, ctx.phase) > 0
    this.pictures.stay(partOf(ctx.mode, 'play') > 0)
    if (on !== this.on) {
      this.clear()
      this.on = on
      this.wait = 0
    }
    if (!on) return
    // (nobody drew the last frame: a match without the move buttons)
    if (!this.drawn) this.draw(null)
    this.drawn = false
    this.shown = 0
    if ((this.wait -= dt) <= 0) {
      this.wait = ASK
      this.tier = tierFrom(ctx.hook<{ tier?: string }>('perfInfo').tier)
      this.pictures.day.value = glare(this.sun())
    }
    this.go = ctx.paused ? 0 : dt * this.pace()
    this.clock += this.go
    this.pool.step(this.go)
    this.ribbons.step(this.go)
    this.pictures.drawPieces(this.pool)
  }

  clear(): void {
    this.fliers.clear()
    this.ribbons.clear()
    this.pool.clear()
    this.lately.clear()
    this.ground.clear()
    this.pictures.hide()
    this.clock = this.shown = 0
  }

  dispose(): void {
    this.on = false
    this.clear()
    this.pictures.dispose()
  }
}
