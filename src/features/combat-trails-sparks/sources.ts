// What draws ribbons: thrown moves, read from the lists of whoever flies them, and the hands and feet of fighters other than
// the player, met where they are posed. Nothing is written to; nothing is made in a frame.
import * as THREE from 'three'
import type { CaptainState } from '../../game/captain.ts'
import type { ElementId } from '../../game/elements.ts'
import type { KitRunner } from '../../game/kit-run.ts'
import type { TechniqueRunner } from '../../game/techniques-run.ts'
import type { Field } from '../charged-techniques/seam.ts'
import { Ground } from './ground.ts'
import { BODIES, FLIERS, LIMBS, limbTrack, type Ribbons } from './ribbons.ts'
import { FLIGHT, FLIGHTS, LIMB, LOOK_OF, doing, ribbonWide } from './rules.ts'

type Thing = Field['things'][number]
interface Shot { readonly x: number; readonly y: number; readonly z: number; readonly c: { readonly faction: ElementId }; readonly el?: ElementId; readonly wait?: number; readonly flying?: boolean }

/** The lists of the older moves, which the computer's fighters throw in most modes, and how wide each one's ribbon is (m). */
const TECHNIQUES = [['balls', 0.17], ['daggers', 0.06], ['boulders', 0.32], ['blades', 0.24], ['cannons', 0.26]] as const
const JABS = 0.12

const slow2 = FLIGHT.slow * FLIGHT.slow
const far2 = FLIGHT.far * FLIGHT.far

/** Gives each thrown move a place with two ribbons as long as it is on its way. */
export class Fliers {
  private readonly ribbons: Ribbons
  private readonly who: (object | null)[] = Array.from({ length: FLIERS }, () => null)
  private readonly seen = new Uint8Array(FLIERS)
  /** the camera's place */
  private readonly eye = new Float32Array(2)
  private readonly ground = new Ground()

  constructor(ribbons: Ribbons) {
    this.ribbons = ribbons
  }

  clear(): void {
    this.who.fill(null)
    this.ground.clear()
  }

  begin(camera: THREE.Camera): void {
    this.seen.fill(0)
    this.eye[0] = camera.matrixWorld.elements[12]
    this.eye[1] = camera.matrixWorld.elements[14]
  }

  end(): void {
    for (let i = 0; i < FLIERS; i++) if (!this.seen[i]) this.who[i] = null
  }

  /** The place of `o`: its own, else one whose last ribbon is gone, else any that is free, else -1. */
  private placeOf(o: object): number {
    let free = -1
    let clean = -1
    for (let i = 0; i < FLIERS; i++) {
      if (this.who[i] === o) return i
      if (this.who[i]) continue
      free = i
      if (clean < 0 && !this.ribbons.shows(i * 2) && !this.ribbons.shows(i * 2 + 1)) clean = i
    }
    const i = clean < 0 ? free : clean
    if (i < 0) return -1
    this.who[i] = o
    this.ribbons.drop(i * 2)
    this.ribbons.drop(i * 2 + 1)
    return i
  }

  private near(x: number, z: number): boolean {
    const dx = x - this.eye[0]
    const dz = z - this.eye[1]
    return dx * dx + dz * dz < far2
  }

  /** The move field: whatever the player, and Trial 2's opponent, has thrown. */
  field(things: readonly Thing[]): void {
    const { ground } = this
    const { now } = this.ribbons
    for (let k = 0; k < things.length; k++) {
      const t = things[k]
      const f = FLIGHTS[t.kind]
      if (!f || t.phase === 'end' || t.pt < 0 || !this.near(t.x, t.z)) continue
      // (a line of ice runs while it rises and stands after; the rest is on its way once it moves)
      if (f.from === 'front' ? t.phase !== 'rise' : f.from === 'tip' ? t.phase !== 'live' : t.vx * t.vx + t.vz * t.vz < slow2) continue
      const i = this.placeOf(t)
      if (i < 0) continue
      this.seen[i] = 1
      const look = LOOK_OF[t.el]
      const run = f.from === 'front' ? t.len : f.from === 'tip' ? t.len * 0.96 : 0
      const x = t.x + Math.sin(t.yaw) * run
      const z = t.z + Math.cos(t.yaw) * run
      now[3] = 1
      now[4] = ribbonWide(f.wide, t.r || t.half)
      if (f.from !== 'ends') {
        now[0] = x
        now[1] = f.up ? t.high * f.up : t.y
        now[2] = z
        ground.lift(now)
        this.ribbons.put(i * 2, look)
        continue
      }
      for (let e = 0; e < 2; e++) {
        const off = (e ? 1 : -1) * t.half * 0.96
        now[0] = x + Math.cos(t.yaw) * off
        now[2] = z - Math.sin(t.yaw) * off
        now[1] = t.high * f.up
        ground.lift(now)
        this.ribbons.put(i * 2 + e, look)
      }
    }
  }

  /** The older moves of the computer's fighters. */
  techniques(r: TechniqueRunner): void {
    const lists = r as unknown as Readonly<Record<(typeof TECHNIQUES)[number][0], readonly Shot[]>>
    for (let k = 0; k < TECHNIQUES.length; k++) this.shots(lists[TECHNIQUES[k][0]], TECHNIQUES[k][1])
  }

  kit(r: KitRunner): void {
    this.shots((r as unknown as { readonly jabs: readonly Shot[] }).jabs, JABS)
  }

  private shots(list: readonly Shot[], wide: number): void {
    const { now } = this.ribbons
    for (let k = 0; k < list.length; k++) {
      const s = list[k]
      if ((s.wait !== undefined && s.wait > 0) || s.flying === false || !this.near(s.x, s.z)) continue
      const i = this.placeOf(s)
      if (i < 0) return
      this.seen[i] = 1
      now[0] = s.x
      now[1] = s.y
      now[2] = s.z
      now[3] = 1
      now[4] = wide
      this.ribbons.put(i * 2, LOOK_OF[s.el ?? s.c.faction])
    }
  }
}

/** Joints of the shared skeleton: hands at the knuckles, feet at the ball. */
const JOINTS = ['middle_01_l', 'middle_01_r', 'ball_l', 'ball_r'] as const
/** seconds without being posed until a body gives its place away, and between two asks for a new one's faction */
const AWAY = 0.3
const ASK = 0.2

interface Body {
  root: THREE.Object3D | null
  joints: readonly THREE.Object3D[] | null
  look: number
  fresh: boolean
  /** seconds since it was posed, and left of a throw */
  readonly time: Float32Array
  /** each limb's last place, against the body */
  readonly was: Float32Array
}

export class Limbs {
  private readonly ribbons: Ribbons
  private readonly known = new WeakMap<THREE.Object3D, readonly THREE.Object3D[] | null>()
  private readonly bodies: readonly Body[] = Array.from({ length: BODIES }, () => ({ root: null, joints: null, look: 0, fresh: true, time: new Float32Array(2), was: new Float32Array(LIMBS * 3) }))
  private readonly p = new THREE.Vector3()
  private wait = 0

  constructor(ribbons: Ribbons) {
    this.ribbons = ribbons
  }

  clear(): void {
    for (const b of this.bodies) b.root = b.joints = null
    this.wait = 0
  }

  step(dt: number): void {
    if (this.wait > 0) this.wait -= dt
    for (let i = 0; i < BODIES; i++) {
      const b = this.bodies[i]
      if (b.root && (b.time[0] += dt) > AWAY) b.root = b.joints = null
    }
  }

  private jointsOf(root: THREE.Object3D): readonly THREE.Object3D[] | null {
    let j = this.known.get(root)
    if (j === undefined) {
      const found = JOINTS.map((n) => root.getObjectByName(n))
      this.known.set(root, (j = found.every(Boolean) ? (found as THREE.Object3D[]) : null))
    }
    return j
  }

  private placeOf(root: THREE.Object3D | null): number {
    for (let i = 0; i < BODIES; i++) if (this.bodies[i].root === root) return i
    return -1
  }

  /** The body `root` has just been posed; it stands at `at`. `lookAt` (its faction's number, or -1) is only asked when it takes a place. */
  posed(root: THREE.Object3D, at: THREE.Vector3, dt: number, s: CaptainState, lookAt: (x: number, z: number) => number): void {
    const { ribbons, p } = this
    const casts = !!s.cast
    let i = this.placeOf(root)
    if (i < 0) {
      // (a place is only given to whoever strikes)
      if (this.wait > 0 || doing(s, casts ? 1 : 0) < 1) return
      i = this.placeOf(null)
      const joints = i < 0 ? null : this.jointsOf(root)
      if (!joints) return
      this.wait = ASK
      const look = lookAt(at.x, at.z)
      if (look < 0) return
      const b = this.bodies[i]
      b.root = root
      b.joints = joints
      b.look = look
      b.fresh = true
      b.time[1] = 0
      for (let l = 0; l < LIMBS; l++) ribbons.drop(limbTrack(i, l))
      this.wait = 0
    }
    const b = this.bodies[i]
    const { was, time } = b
    time[0] = 0
    if (casts) time[1] = s.castLead + LIMB.after
    else if (time[1] > 0) time[1] -= dt
    const what = doing(s, time[1])
    const { now } = ribbons
    for (let l = 0; l < LIMBS; l++) {
      const j = b.joints![l]
      j.updateWorldMatrix(true, false)
      p.setFromMatrixPosition(j.matrixWorld)
      const o = l * 3
      const x = p.x - at.x
      const y = p.y - at.y
      const z = p.z - at.z
      const dx = x - was[o]
      const dy = y - was[o + 1]
      const dz = z - was[o + 2]
      const speed = b.fresh ? 0 : Math.sqrt(dx * dx + dy * dy + dz * dz) / dt
      was[o] = x
      was[o + 1] = y
      was[o + 2] = z
      const k = Math.min(1, Math.max(0, (speed - LIMB.slow) / (LIMB.fast - LIMB.slow)))
      now[0] = p.x
      now[1] = p.y
      now[2] = p.z
      now[3] = what * k * k * (3 - 2 * k)
      now[4] = l > 1 ? LIMB.foot : LIMB.hand
      ribbons.put(limbTrack(i, l), b.look)
    }
    b.fresh = false
  }
}
