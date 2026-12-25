// One fighter from the end of the fight on: waits until the body is free, then leads it through its figure, on the bones.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { busyBody } from '../../character/flair.ts'
import type { CaptainState } from '../../game/captain.ts'
import type { MotionBody } from '../../game/motion-body.ts'
import { samplePose } from '../../game/motion-clip.ts'
import { makeJoints, makePose, placeJoints, type Pose } from '../../game/motion-pose.ts'
import { BONE, BONES, CLOTH_START, FINGER_START, canonBone } from '../../game/motion-rig.ts'
import { FIGURES, type Kind } from './figures.ts'
import { Performance, type Ground } from './pose.ts'

export const WAIT = {
  /** s after the last blow: the winner breathes out; the loser has hit the ground */
  win: 0.35,
  lose: 0.95,
  /** a body still at something is waited for this long, one in the air until it lands, and nobody longer than `most` */
  patience: 1.35,
  most: 3.5,
  /** a pelvis lower than this share of the leg lies on the ground */
  lying: 0.5,
} as const

const J = makeJoints()
const NOW = makePose()
const FIST = makePose()
const Q = new THREE.Quaternion()
/** a clip whose hands are closed tight at this share of it */
const CLOSED = { role: 'stone.block', at: 0.3 } as const

export class Act {
  readonly win: boolean
  readonly faction: FactionId
  kind: Kind | null = null
  show: Performance | null = null
  /** where the feet are, the ground under them, and the way the body faces */
  readonly at = { x: 0, y: 0, z: 0, yaw: 0 }
  private readonly body: MotionBody
  private readonly root: THREE.Object3D
  private readonly skin: THREE.MeshStandardMaterial
  private readonly fingers: (THREE.Object3D | null)[]
  private fist: Pose | null = null
  private waited = 0
  private due = 0
  private gone = 0
  private floor: ((x: number, z: number) => number) | null = null
  private readonly flat: (x: number, z: number) => number
  private readonly under: Ground

  /** `root`: the captain's own, `skin` what the game heats and freezes; `floor`: the ground of a body that is not told its own. */
  constructor(win: boolean, faction: FactionId, body: MotionBody, root: THREE.Object3D, skin: THREE.MeshStandardMaterial, floor: (x: number, z: number) => number) {
    this.win = win
    this.faction = faction
    this.body = body
    this.root = root
    this.skin = skin
    this.flat = floor
    const named = new Map<string, THREE.Object3D>()
    root.traverse((o) => {
      const n = canonBone(o.name)
      if (n && !named.has(n)) named.set(n, o)
    })
    this.fingers = BONES.slice(FINGER_START, CLOTH_START).map((n) => named.get(n) ?? null)
    this.under = (x, z) => {
      const { at } = this
      const [c, s] = [Math.cos(at.yaw), Math.sin(at.yaw)]
      // (a step or an edge beside them is no place for a foot to go looking for)
      const d = (this.floor ?? this.flat)(at.x + x * c + z * s, at.z - x * s + z * c) - at.y
      return Math.abs(d) < 0.3 ? d : 0
    }
    this.place()
  }

  /** Real seconds have gone by (a match that is ending runs its own clock slower). */
  tick(dt: number): void {
    this.due += dt
  }

  /** After the body was posed, each frame. True: it is ours, and nobody may set its boots down again. */
  lay(dt: number, s: CaptainState): boolean {
    const step = this.due > 0 ? this.due : dt
    this.due = 0
    this.floor = s.groundAt
    this.place()
    if (!s.alive) this.gone += step
    if (!this.show) {
      this.waited += step
      const kind = this.free(s)
      if (!kind) return false
      this.kind = kind
      this.show = new Performance(FIGURES[kind][this.faction], this.body.rest, this.body.graph.pose)
      const { clip } = this.body.lib.get(CLOSED.role)
      this.fist = samplePose(FIST, clip, clip.duration * CLOSED.at)
    }
    const { show, body } = this
    show.step(step)
    show.pose(NOW, this.fist!, this.under)
    body.write(NOW, 1)
    // (the figure's own height, whatever the clip under it lifts)
    body.root.position.y = 0
    const w = show.weight
    for (let n = 0; n < this.fingers.length; n++) {
      const i = (n + FINGER_START) * 4
      this.fingers[n]?.quaternion.slerp(Q.set(NOW.rot[i], NOW.rot[i + 1], NOW.rot[i + 2], NOW.rot[i + 3]), w)
    }
    this.root.updateMatrixWorld(true)
    return show.grounded
  }

  /** Once a frame, after the game has lit them: the last blow's glow and white rim fade. (The game's clocks for both stop
   *  with the fighter, and they would shine for good.) */
  cool(): void {
    if (this.gone <= 0) return
    this.skin.emissiveIntensity *= Math.max(0, 1 - this.gone / 0.8)
    const rim = (this.root.userData.rimU as { value: THREE.Vector4 } | undefined)?.value
    if (rim && rim.x === 1 && rim.y === 1 && rim.z === 1) rim.w *= Math.max(0, 1 - this.gone / 0.15)
  }

  /** What it can begin now, if anything. */
  private free(s: CaptainState): Kind | null {
    const { waited, body, win } = this
    if (waited > WAIT.most || waited < (win ? WAIT.win : WAIT.lose)) return null
    const { rest, graph } = body
    placeJoints(J, graph.pose, rest, FINGER_START)
    const low = J.pos[BONE.pelvis * 3 + 1] < WAIT.lying * rest.leg
    const landed = s.grounded && !s.flying && s.height < 0.05
    if (win) return landed && s.alive && s.downT < 0 && !low && (!busyBody(s, s.hits) || waited > WAIT.patience) ? 'victory' : null
    if (!s.alive || s.downT >= 0) return low ? 'rise' : waited > WAIT.patience + 0.6 ? 'sink' : null
    return landed && (!busyBody(s, s.hits) || waited > WAIT.patience) ? (low ? 'rise' : 'sink') : null
  }

  private place(): void {
    const { at } = this
    const e = (this.root.parent ?? this.root).matrixWorld.elements
    at.x = e[12]
    at.z = e[14]
    at.yaw = Math.atan2(e[8], e[10])
    at.y = (this.floor ?? this.flat)(at.x, at.z)
  }
}
