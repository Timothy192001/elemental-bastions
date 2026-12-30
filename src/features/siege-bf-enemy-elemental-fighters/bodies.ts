// Close up, an elemental fighter has the body the siege's enemy hero has (`siege-enemy-hero`'s `HeroBody`): face and eyes,
// hands, a robe that swings, the motion library's steps and blows of their element. Only a few of them at once, those nearest
// the camera on plain ground (on the wall walk and in a trench the feet would look for the field below): one on Low, two on
// Medium, three on High. The rest are the crowd's figures. Made behind the loading screen; a body passes from one fighter to
// another as the camera moves, never made in the fight.
import * as THREE from 'three'
import type { Champion } from '../../bases/integration/stage3/champion.ts'
import type { Tier } from '../../bases/integration/stage3/siege-world.ts'
import type { CharacterFlair } from '../../character/flair.ts'
import type { Captain } from '../../game/captain.ts'
import type { ElementId } from '../../game/elements.ts'
import type { MotionStage } from '../../game/motion-stage.ts'
import { heightAt } from '../../game/terrain.ts'
import { MOST, type Cadre, type Fighter } from './cadre.ts'
import type { Closeups } from './looks.ts'

/** Bodies at most, by quality. */
export const BODIES: Readonly<Record<Tier, number>> = { low: 1, medium: 2, high: 3 }
/** m from the camera within which a fighter may have one (`siege-enemy-hero`'s own distances decide the rest). */
export const REACH: Readonly<Record<Tier, number>> = { low: 22, medium: 34, high: 44 }
/** s between two choices of who has a body. */
const CHOOSE = 0.4
/** A body's levels of detail (`siege-enemy-hero`: it draws each once, the first pictures it is in). */
const LEVELS = 4

interface Place { x: number; z: number; yaw: number; scale: number }
interface View { camera: THREE.PerspectiveCamera; pixels: number; tier: Tier; coarse: boolean }

/** What is used of `siege-enemy-hero`'s body (its body.ts: the test says so if it changes). */
export interface HeroBodyLike {
  readonly holder: THREE.Group
  readonly cap: Captain
  readonly acting: { fresh(): void }
  hide(): void
  draw(c: Champion, at: Place, hero: { x: number; z: number; up: boolean } | null, sink: number, dt: number, view: View, flair: CharacterFlair | null, stage: MotionStage): boolean
  dispose(): void
}
export type HeroBodyClass = new (cap: Captain, el: ElementId) => HeroBodyLike

interface Worn {
  body: HeroBodyLike
  /** the fighter who has it (-1 nobody), drawn in this frame */
  owner: number
  drawn: boolean
  hands: [THREE.Object3D | null, THREE.Object3D | null]
  neck: THREE.Object3D | null
  hips: THREE.Object3D | null
  /** pictures left in which it is drawn wherever it is, so that each of its levels of detail is sent to the card early */
  prime: number
}

const breath = (): Promise<void> => new Promise((r) => setTimeout(r, 0))
const T = new THREE.Vector3()

/** `n` bodies of this element's fighter, or null when there is no such fighter (the crowd's figures then do). */
export async function makeBodies(stage: MotionStage, Body: HeroBodyClass, el: ElementId, n: number, scene: THREE.Object3D, flair: () => CharacterFlair | null, pixels: () => number, coarse: boolean): Promise<Bodies | null> {
  const id = stage.character(el, 'trial')
  if (id === null || n <= 0) return null
  await stage.ready([id], breath)
  const made: HeroBodyLike[] = []
  for (let i = 0; i < n; i++) {
    const cap = stage.body(id, el)
    if (!cap || !(await stage.posed(cap))) break
    const b = new Body(cap, el)
    b.holder.name = 'siege-bf-elemental-fighter-body'
    b.hide()
    scene.add(b.holder)
    made.push(b)
  }
  return made.length ? new Bodies(made, stage, flair, pixels, coarse) : null
}

export class Bodies implements Closeups {
  private readonly worn: Worn[]
  private readonly of = new Int8Array(MOST).fill(-1)
  private readonly far = new Float64Array(MOST)
  private readonly order = new Int8Array(MOST)
  private readonly place: Place = { x: 0, z: 0, yaw: 0, scale: 1 }
  private readonly view: View
  private readonly stage: MotionStage
  private readonly flair: () => CharacterFlair | null
  private readonly pixels: () => number
  private chooseIn = 0

  /** `pixels`: the height of the picture, for the bodies' levels of detail. */
  constructor(bodies: HeroBodyLike[], stage: MotionStage, flair: () => CharacterFlair | null, pixels: () => number, coarse: boolean) {
    this.stage = stage
    this.flair = flair
    this.pixels = pixels
    this.view = { camera: null as unknown as THREE.PerspectiveCamera, pixels: 1, tier: 'medium', coarse }
    this.worn = bodies.map((body): Worn => {
      const r = body.cap.root
      return { body, owner: -1, drawn: false, hands: [r.getObjectByName('hand_r') ?? null, r.getObjectByName('hand_l') ?? null], neck: r.getObjectByName('neck_01') ?? r.getObjectByName('Head') ?? null, hips: r.getObjectByName('pelvis') ?? null, prime: LEVELS }
    })
  }

  get count(): number {
    return this.worn.length
  }

  begin(cadre: Cadre, camera: THREE.PerspectiveCamera, tier: Tier, dt: number): void {
    this.view.camera = camera
    this.view.tier = tier
    this.view.pixels = Math.max(1, this.pixels())
    for (const w of this.worn) w.drawn = false
    if ((this.chooseIn -= dt) <= 0) {
      this.chooseIn = CHOOSE
      this.choose(cadre, camera, tier)
    }
    // (whoever has none yet is drawn once at each level where a fighter stands, behind the loading screen)
    for (const w of this.worn) {
      if (w.owner >= 0) continue
      w.body.hide()
      if (w.prime <= 0) continue
      let f: Fighter | null = null
      for (const q of cadre.fighters) if (!f && cadre.shown(q) && this.plain(q)) f = q
      if (!f) continue
      w.prime--
      const p = this.place
      p.x = f.x
      p.z = f.z
      p.yaw = f.yaw
      p.scale = 1
      w.body.draw(f.puppet, p, null, 0, 1 / 60, this.view, this.flair(), this.stage)
    }
  }

  /** The nearest fighters on plain ground have the bodies; whoever keeps one keeps it while still among the nearest. */
  private choose(cadre: Cadre, camera: THREE.PerspectiveCamera, tier: Tier): void {
    T.setFromMatrixPosition(camera.matrixWorld)
    const most = Math.min(BODIES[tier], this.worn.length)
    const reach = REACH[tier]
    let n = 0
    for (const f of cadre.fighters) {
      const dx = f.x - T.x
      const dz = f.z - T.z
      const d = Math.sqrt(dx * dx + dz * dz)
      if (!cadre.shown(f) || !this.plain(f) || d > reach) continue
      this.far[f.i] = d
      // (in order of distance: a handful at most)
      let k = n++
      while (k > 0 && this.far[this.order[k - 1]] > d) {
        this.order[k] = this.order[k - 1]
        k--
      }
      this.order[k] = f.i
    }
    const keep = Math.min(n, most)
    // whoever is no longer among the nearest gives theirs back
    for (const w of this.worn) {
      if (w.owner < 0) continue
      let still = false
      for (let k = 0; k < keep; k++) if (this.order[k] === w.owner) still = true
      if (!still) this.free(w)
    }
    for (let k = 0; k < keep; k++) {
      const i = this.order[k]
      if (this.of[i] >= 0) continue
      for (let j = 0; j < this.worn.length; j++) {
        const w = this.worn[j]
        if (w.owner >= 0) continue
        w.owner = i
        this.of[i] = j
        // (nothing of whom it was before shows)
        w.body.acting.fresh()
        break
      }
    }
  }

  private free(w: Worn): void {
    if (w.owner >= 0) this.of[w.owner] = -1
    w.owner = -1
    w.body.hide()
  }

  /** On the field's own ground: not on the wall walk, not down in a trench. */
  private plain(f: Fighter): boolean {
    return f.lift <= 0 && f.kind !== 'trench'
  }

  draw(f: Fighter, y: number, sink: number, dt: number, hero: { x: number; z: number; up: boolean } | null): boolean {
    const j = this.of[f.i]
    if (j < 0) return false
    const w = this.worn[j]
    const p = this.place
    p.x = f.x
    p.z = f.z
    p.yaw = f.yaw
    p.scale = 1
    // (the body stands on the game's own ground: the siege's lying lower is a sinking, as when the fallen go down)
    const down = heightAt(f.x, f.z) - y
    if (f.up ? Math.abs(down) > 0.25 : down < sink - 0.25) return false
    w.drawn = w.body.draw(f.puppet, p, hero, Math.max(0, down), dt, this.view, this.flair(), this.stage)
    return w.drawn
  }

  hand(f: Fighter, which: 0 | 1, out: THREE.Vector3): boolean {
    const j = this.of[f.i]
    const b = j >= 0 ? this.worn[j].hands[which] : null
    if (!b) return false
    b.updateWorldMatrix(true, false)
    out.setFromMatrixPosition(b.matrixWorld)
    return true
  }

  neck(f: Fighter, out: THREE.Vector3, up: THREE.Vector3): boolean {
    const j = this.of[f.i]
    const w = j >= 0 ? this.worn[j] : null
    if (!w?.neck) return false
    w.neck.updateWorldMatrix(true, false)
    out.setFromMatrixPosition(w.neck.matrixWorld)
    if (w.hips) {
      w.hips.updateWorldMatrix(false, false)
      up.setFromMatrixPosition(w.hips.matrixWorld)
      up.subVectors(out, up).normalize()
    } else up.set(0, 1, 0)
    return true
  }

  end(): void {
    for (const w of this.worn) if (w.owner >= 0 && !w.drawn) w.body.hide()
  }

  join(scene: THREE.Object3D): void {
    for (const w of this.worn) {
      w.body.hide()
      scene.add(w.body.holder)
    }
  }

  detach(): void {
    for (const w of this.worn) {
      this.free(w)
      w.body.holder.removeFromParent()
    }
  }

  info(): Record<string, unknown> {
    return { bodies: this.worn.length, worn: this.worn.filter((w) => w.owner >= 0).length }
  }

  dispose(): void {
    for (const w of this.worn) w.body.dispose()
    this.worn.length = 0
    this.of.fill(-1)
  }
}
