// The body the enemy hero of a siege has up close: a fighter of their element, the same as a duel's foe, on the game's own
// motion library. It stands in the field like any fighter, so the layers for skin, robe, face and breath find it by themselves.
import * as THREE from 'three'
import { animateWithReactions } from '../../combat/hit-reactions/index.ts'
import type { CharacterFlair } from '../../character/flair.ts'
import { FACTION_COLORS, toFaction, type FactionId } from '../../bases/core/index.ts'
import type { Champion } from '../../bases/integration/stage3/champion.ts'
import { RIM, makeCaptainState, type Captain } from '../../game/captain.ts'
import type { ElementId } from '../../game/elements.ts'
import type { MotionStage } from '../../game/motion-stage.ts'
import { animInterval } from '../../game/smooth.ts'
import { footGround, heightAt, surfaceAt } from '../../game/terrain.ts'
import { Acting, BEHIND, HURT, hasBody, type Tier } from './rules.ts'

/** The coarsest of a fighter's own levels of detail: behind the loading screen each is drawn once. */
const LEVELS = 4
/** Their side's colour at the edges: enough to find them among their soldiers (a foe's on phones is `RIM.team`). */
const EDGE = 0.2
const eye = new THREE.Vector3()
const nobody = (): undefined => undefined

export interface Place { x: number; z: number; yaw: number; scale: number }
export interface View { camera: THREE.PerspectiveCamera; pixels: number; tier: Tier; coarse: boolean }

export class HeroBody {
  readonly holder = new THREE.Group()
  readonly state = makeCaptainState()
  readonly acting = new Acting()
  readonly cap: Captain
  readonly element: ElementId
  readonly faction: FactionId
  /** pictures in which it was drawn, for checks */
  drawn = 0
  private near = false
  private owed = 0
  private prime = LEVELS
  private readonly tint: THREE.Color

  constructor(cap: Captain, element: ElementId) {
    this.cap = cap
    this.element = element
    this.faction = toFaction(element)
    this.tint = new THREE.Color(FACTION_COLORS[this.faction].accent)
    this.holder.name = 'siege-enemy-hero'
    this.holder.visible = false
    this.holder.add(cap.root)
    this.state.groundAt = footGround
  }

  get shown(): boolean {
    return this.near && this.holder.visible
  }

  /** Not on the field, or out of it. */
  hide(): void {
    this.holder.visible = this.near = false
  }

  /**
   * Draws them for one picture. False: they are too far off for it, and the crowd's figure is to be drawn.
   * `flair`: the game's own layer for robes and boots.
   */
  draw(c: Champion, at: Place, hero: { x: number; z: number; up: boolean } | null, sink: number, dt: number, view: View, flair: CharacterFlair | null, stage: MotionStage): boolean {
    const { holder, cap, state: s } = this
    const { camera } = view
    eye.setFromMatrixPosition(camera.matrixWorld)
    const far = Math.hypot(at.x - eye.x, at.z - eye.z)
    const near = hasBody(far, view.tier, this.near)
    if (near !== this.near) {
      this.near = near
      this.acting.fresh()
      this.owed = 0
    }
    // (their pictures and shapes go to the graphics card while the loading screen is still up)
    const first = this.prime > 0
    if (!near && !first) {
      holder.visible = false
      return false
    }
    holder.position.set(at.x, heightAt(at.x, at.z) - sink, at.z)
    holder.rotation.y = at.yaw
    holder.scale.setScalar(at.scale)
    if (first) cap.lod.set(--this.prime)
    else cap.lod.update(eye, view.pixels / (2 * Math.tan((camera.fov * Math.PI) / 360)), cap.root, view.tier === 'low' ? 2 : view.coarse ? 1 : 0, false)
    const v = camera.matrixWorldInverse.elements
    const seen = first || v[2] * at.x + v[6] * holder.position.y + v[10] * at.z + v[14] < BEHIND
    holder.visible = seen
    if (seen) this.drawn++
    this.light(at)
    if (dt > 0) {
      this.acting.update(s, c, this.faction, this.element, hero, dt)
      this.owed += dt
      if (this.owed >= animInterval(far, seen) - 1e-4) {
        this.pose(at, sink, Math.min(this.owed, 0.2), flair, stage)
        this.owed = 0
      }
    }
    return near
  }

  private pose(at: Place, sink: number, dt: number, flair: CharacterFlair | null, stage: MotionStage): void {
    const { cap, state: s, holder } = this
    s.baseY = heightAt(at.x, at.z) - sink
    holder.updateMatrixWorld(true)
    animateWithReactions(cap.animator, cap.root, dt, s, at, nobody, null)
    if (s.alive) stage.tick(cap, dt, at.yaw)
    flair?.body(cap, this.element, dt, s, at.yaw)
  }

  /** The ground's light, their side's colour at the edges, and a short white edge when a blow lands. */
  private light(at: Place): void {
    const { groundU, rimU } = this.cap.root.userData as { groundU?: { value: number }; rimU?: { value: THREE.Vector4 } }
    if (groundU) groundU.value = surfaceAt(at.x, at.z)
    if (!rimU) return
    const { since, weight } = this.acting
    const flash = this.state.alive && since < HURT.flash ? (1 - since / HURT.flash) * Math.max(0.35, Math.min(1, weight * 2)) * RIM.flash : 0
    if (flash > EDGE) rimU.value.set(1, 1, 1, flash)
    else rimU.value.set(this.tint.r, this.tint.g, this.tint.b, this.state.alive ? EDGE : 0)
  }

  /** (shapes and pictures belong to every fighter of this kind, the materials to this body) */
  dispose(): void {
    this.holder.removeFromParent()
    const mats = new Set<THREE.Material>()
    const bones = new Set<THREE.Skeleton>()
    this.holder.traverse((o) => {
      const m = o as THREE.SkinnedMesh
      if (!m.isMesh) return
      for (const x of [m.material].flat()) mats.add(x)
      if (m.isSkinnedMesh) bones.add(m.skeleton)
    })
    for (const m of mats) m.dispose()
    for (const b of bones) b.dispose()
  }
}
