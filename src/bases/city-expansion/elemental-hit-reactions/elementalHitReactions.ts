// The front door: listens to the bus and shows every blow in one scene, on the bodies (pose, surface), around them (sparks,
// water, stone, wind) and on the player's own screen (hold, knock, shake). It knows no rules: damage and stuns are the caller's.
import * as THREE from 'three'
import { ReactionBody } from '../../../combat/hit-reactions/body.ts'
import { makePose, type ReactionPose } from '../../../combat/hit-reactions/pose.ts'
import { GameFeel } from '../../../game/feel.ts'
import { ElementalHitVfx, StatusSurface, type VfxTier } from './elementalStatusVfx.ts'
import { CURVES, HitReaction, localPush, makeReaction } from './hitReactionCurves.ts'
import { IMPACT, feltOf, impacts, type ImpactEvent, type ImpactFeedbackBus, type ImpactHit, type ImpactId } from './impactFeedbackBus.ts'

export interface HitReactionOptions {
  camera: THREE.PerspectiveCamera
  /** the game's own, where there is one: then it alone moves the camera and holds the world. Otherwise this makes its own,
   *  and the host uses `timeScale`, `before` and `update` for it. */
  feel?: GameFeel
  /** whose screen this is: blows by them and on them are felt, everybody else's are only seen */
  viewer?: () => ImpactId | null
  /** height of the ground (0 without) */
  groundAt?: (x: number, z: number) => number
  tier?: VfxTier
  bus?: ImpactFeedbackBus
}

/** Further off than `far` m a blow throws nothing up. Blows on one body within `gap` s (a stream of fire) share a burst. */
export const FRONT = { far: 55, gap: 0.09 } as const

interface Struck {
  event: ImpactEvent
  reaction: HitReaction
  surface: StatusSurface | null
  body: ReactionBody | null
  root: THREE.Object3D | null
  burstAt: number
  /** how far it has been driven since it was struck, for a target that was a snapshot */
  dx: number
  dz: number
}

const looking = new THREE.Vector3()
const stands = new THREE.Vector3()
const pose = makePose()

export class ElementalHitReactions {
  readonly vfx: ElementalHitVfx
  readonly feel: GameFeel
  readonly bus: ImpactFeedbackBus
  private readonly ownFeel: boolean
  private readonly struck = new Map<ImpactId, Struck>()
  /** (measuring a skeleton takes a while: once a body) */
  private readonly bodies = new WeakMap<THREE.Object3D, ReactionBody | null>()
  private readonly stop: () => void
  private time = 0

  constructor(scene: THREE.Object3D, private readonly o: HitReactionOptions) {
    this.vfx = new ElementalHitVfx(scene, o.tier)
    this.ownFeel = !o.feel
    this.feel = o.feel ?? new GameFeel(o.camera)
    this.bus = o.bus ?? impacts
    this.stop = this.bus.on('strike', (e) => this.show(e))
  }

  /** The same as `bus.strike`. */
  strike(hit: ImpactHit): ImpactEvent {
    return this.bus.strike(hit)
  }

  /** First thing in a frame, before anybody moves the bodies or the camera: they are given back as they were. */
  before(): void {
    if (this.ownFeel) this.feel.remove()
    // (the last one put on comes off first: two bodies may share a material)
    for (const s of [...this.struck.values()].reverse()) {
      s.body?.undo()
      s.surface?.undo()
    }
  }

  /** Last thing in a frame, once the bodies' clips and the camera are where they belong. `dt`: the world's time (already
   *  slowed by `timeScale`), `real`: the clock's. */
  update(dt: number, real = dt): void {
    this.time += dt
    for (const [id, s] of this.struck) {
      const t = s.event.target
      s.reaction.step(dt)
      if (s.reaction.moved > 0 && t.move) {
        const dx = s.event.dirX * s.reaction.moved, dz = s.event.dirZ * s.reaction.moved
        t.move(dx, dz)
        s.dx += dx
        s.dz += dz
      }
      const at = this.place(s)
      for (const beat of s.reaction.beats) {
        if (beat === 'land' && this.near(at.x, at.z)) this.vfx.land({ ...this.where(s.event), x: at.x, z: at.z, floor: at.y })
        this.bus.tell(beat, s.event)
      }
      if (s.body && s.reaction.active) s.body.apply(s.reaction.pose(pose), s.reaction.planted)
      if (s.surface?.active) {
        s.surface.apply(dt)
        if (this.near(at.x, at.z)) this.vfx.linger(s.surface.shows, at.x, at.y, at.z, t.height ?? IMPACT.height, s.event.force / CURVES.most, s.surface.left, dt)
      }
      if (!s.reaction.active && !s.surface?.active) this.struck.delete(id)
    }
    this.vfx.update(dt)
    if (this.ownFeel) this.feel.apply(real)
  }

  /** How fast the world runs now (1, less in the moment of a blow the player feels). With the game's own `GameFeel` that
   *  one already slows it: this is 1 then, so it is never counted twice. */
  timeScale(): number {
    return this.ownFeel ? this.feel.timeScale() : 1
  }

  /** What the reaction adds to a body that is not a skeleton of the game's (null: nothing). Written into `out`. */
  poseOf(id: ImpactId, out: ReactionPose): ReactionPose | null {
    const r = this.struck.get(id)?.reaction
    return r?.active ? r.pose(out) : null
  }

  setTier(tier: VfxTier): void {
    this.vfx.setTier(tier)
  }

  /** Let go of one body (it died, or left the scene) or of all of them. Call it instead of `before` or after it. */
  forget(id: ImpactId): void {
    const s = this.struck.get(id)
    s?.body?.undo()
    s?.surface?.undo()
    this.struck.delete(id)
  }
  clear(): void {
    this.before()
    this.struck.clear()
    this.vfx.clear()
  }

  dispose(): void {
    this.stop()
    this.clear()
    this.vfx.dispose()
  }

  private show(e: ImpactEvent): void {
    if (e.force <= 0) return
    const t = e.target
    const root = t.root ?? null
    let s = this.struck.get(t.id)
    if (s && s.root !== root) {
      this.forget(t.id)
      s = undefined
    }
    if (!s) this.struck.set(t.id, (s = { event: e, reaction: new HitReaction(), surface: root && new StatusSurface(root), body: root && t.pose !== false ? this.bodyOf(root) : null, root, burstAt: -1, dx: 0, dz: 0 }))
    const k = e.force / CURVES.most
    const tall = t.height ?? IMPACT.height
    if (t.yaw !== undefined && t.pose !== false) {
      const [px, pz] = localPush(e.dirX, e.dirZ, t.yaw)
      // (the hips are half way up, the head at nine tenths)
      if (s.reaction.hit(makeReaction(e.force, e.faction, px, pz, (e.up / tall - 0.5) / 0.4))) {
        s.event = e
        s.dx = s.dz = 0
      }
    }
    if (!e.blocked) s.surface?.start(e.faction, k)
    this.felt(e)
    if (this.time - s.burstAt < FRONT.gap && s.burstAt >= 0) return
    if (!this.near(e.x, e.z)) return
    s.burstAt = this.time
    this.vfx.burst(this.where(e))
  }

  private felt(e: ImpactEvent): void {
    const me = this.o.viewer?.() ?? null
    if (me === null || (e.by !== me && e.target.id !== me)) return
    this.o.camera.getWorldDirection(looking)
    const f = feltOf(e, Math.atan2(looking.x, looking.z))
    if (e.blocked) return this.feel.onBlocked(f.right, f.up)
    if (e.target.id === me) this.feel.onPlayerHurt(f.tier, f.right, f.up)
    else this.feel.onHit(f.tier, f.right, f.up, f.k)
    this.feel.addTrauma(f.thud)
  }

  /** Where the body is now, on the ground: its own place where it has one, else where it stood and how far it was driven. */
  private place(s: Struck): THREE.Vector3 {
    const t = s.event.target
    if (s.root) stands.setFromMatrixPosition(s.root.matrixWorld)
    else stands.set(t.x + s.dx, t.y ?? 0, t.z + s.dz)
    stands.y = this.o.groundAt?.(stands.x, stands.z) ?? t.y ?? 0
    return stands
  }

  private where(e: ImpactEvent): Parameters<ElementalHitVfx['burst']>[0] {
    const floor = this.o.groundAt?.(e.x, e.z) ?? e.target.y ?? 0
    return { faction: e.faction, x: e.x, y: e.y ?? floor + e.up, z: e.z, dirX: e.dirX, dirZ: e.dirZ, k: e.force / CURVES.most, floor }
  }

  private near(x: number, z: number): boolean {
    const c = this.o.camera.position
    return Math.hypot(x - c.x, z - c.z) < FRONT.far
  }

  private bodyOf(root: THREE.Object3D): ReactionBody | null {
    let b = this.bodies.get(root)
    if (b === undefined) this.bodies.set(root, (b = ReactionBody.of(root)))
    return b
  }
}
