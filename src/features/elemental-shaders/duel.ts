// A one-on-one match (Duel, Trial, Trial 2) as the hooks tell of it: a glow of their element under each fighter that
// flares with their blows, and a burst on the ground where a blow lands. The match is only looked at.
import * as THREE from 'three'
import { toFaction, type FactionId } from '../../bases/core/index.ts'
import type { ElementId } from '../../game/elements.ts'
import { surfaceAt } from '../../game/terrain.ts'
import type { ShaderQuality } from '../../vfx/astra-shaders/index.ts'
import type { FeatureContext } from '../types.ts'
import { DUEL, LOOKS } from './looks.ts'
import { ShaderStage, type Bursts, type Glow } from './stage.ts'

interface Side { id: number; x: number; z: number; hp: number; alive: boolean; maxHp?: number }
export interface DuelInfo { active: boolean; player?: Side; foe?: Side }

interface Seen {
  id: number
  faction: FactionId
  x: number
  z: number
  /** where they stood at the last look: the glow glides there */
  toX: number
  toZ: number
  hp: number
  maxHp: number
  alive: boolean
  flare: number
  glow: Glow
  /** where this one's blows land */
  bursts: Bursts
}

const MODES: ReadonlySet<string> = new Set(['duel', 'trial', 'trial2'])

/** Is there a match for us? (cheap: asked every frame) */
export const duelOn = (ctx: FeatureContext): boolean => MODES.has(ctx.mode) && (ctx.phase === 'intro' || ctx.phase === 'play' || ctx.phase === 'ending')

const slope = new THREE.Vector3()
/** Which way the ground faces under a disc of radius `r`. */
function tilt(x: number, z: number, r: number): THREE.Vector3 {
  const d = r * 0.6
  return slope.set(surfaceAt(x - d, z) - surfaceAt(x + d, z), 2 * d, surfaceAt(x, z - d) - surfaceAt(x, z + d)).normalize()
}

export class DuelShow {
  readonly stage: ShaderStage
  /** blows shown so far, for checks */
  struck = 0
  private readonly ctx: FeatureContext
  private readonly element: ElementId
  private readonly me: Seen
  private readonly foe: Seen
  private readonly target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType })
  private wait = 0

  private constructor(ctx: FeatureContext, me: Side, foe: Side, quality: ShaderQuality, both: boolean) {
    this.ctx = ctx
    const el = (this.element = ctx.element)
    const theirs = ctx.hook<{ id: number; f: ElementId }[]>('fighterSpots').find((f) => f.id === foe.id)?.f ?? el
    this.stage = new ShaderStage(ctx.scene, quality)
    this.me = this.side(me, toFaction(el), ctx.player()?.maxHp)
    this.foe = this.side(foe, toFaction(theirs), foe.maxHp)
    // (a match is drawn into a texture; any texture makes the same programs as the game's own)
    this.stage.warm(ctx.renderer, ctx.camera, ctx.scene, this.target, both)
  }

  /** The match that is on (`duelOn`), or null while it is still being set up. */
  static find(ctx: FeatureContext, quality: ShaderQuality, both: boolean): DuelShow | null {
    const d = ctx.hook<DuelInfo>('duelInfo')
    return d.active && d.player && d.foe ? new DuelShow(ctx, d.player, d.foe, quality, both) : null
  }

  private side(s: Side, faction: FactionId, maxHp = s.hp): Seen {
    const { stage } = this
    return {
      id: s.id, faction, x: s.x, z: s.z, toX: s.x, toZ: s.z, hp: s.hp, maxHp: Math.max(1, maxHp), alive: s.alive, flare: 0,
      glow: stage.glow(LOOKS[faction].glow, DUEL.glow.r), bursts: stage.burst(LOOKS[faction].burst, DUEL.bursts),
    }
  }

  /** False: this match is over, or another one has begun. */
  update(dt: number): boolean {
    const { ctx, me, foe } = this
    if (!duelOn(ctx)) return false
    if (ctx.paused) return true
    this.wait -= dt
    if (this.wait <= 0) {
      this.wait = DUEL.every
      const d = ctx.hook<DuelInfo>('duelInfo')
      if (!d.active || d.player?.id !== me.id || d.foe?.id !== foe.id) return false
      if (ctx.element !== this.element) return false
      this.look(me, d.player, foe)
      this.look(foe, d.foe, me)
    }
    this.move(me, dt)
    this.move(foe, dt)
    this.stage.update(dt)
    return true
  }

  private look(f: Seen, now: Side, by: Seen): void {
    const lost = f.hp - now.hp
    f.hp = now.hp
    if (lost > DUEL.blow && f.alive) this.land(f, by, lost)
    f.alive = now.alive
    f.toX = now.x
    f.toZ = now.z
    if (Math.hypot(now.x - f.x, now.z - f.z) < DUEL.jump) return
    f.x = now.x
    f.z = now.z
  }

  private land(on: Seen, by: Seen, lost: number): void {
    const { burst } = DUEL
    const hard = Math.min(1, lost / on.maxHp / burst.hard)
    const r = burst.r + burst.more * hard
    const n = tilt(on.x, on.z, r)
    by.bursts.at(on.x, surfaceAt(on.x, on.z), on.z, r, burst.lasts * (1 + 0.5 * hard), burst.level, n.x, n.y, n.z)
    if (by.flare < 0.2) by.glow.now()
    by.flare = 1
    this.struck++
  }

  private move(f: Seen, dt: number): void {
    const { glow } = DUEL
    const k = 1 - Math.exp(-glow.after * dt)
    f.x += (f.toX - f.x) * k
    f.z += (f.toZ - f.z) * k
    f.flare = Math.max(0, f.flare - glow.fade * dt)
    f.glow.level = f.alive ? glow.rest[this.stage.quality] + glow.flare * f.flare : 0
    if (f.glow.level < 0.01) return
    const n = tilt(f.x, f.z, glow.r)
    this.stage.lay(f.glow, f.x, surfaceAt(f.x, f.z), f.z, n.x, n.y, n.z)
  }

  dispose(): void {
    this.stage.dispose()
    this.target.dispose()
  }
}
