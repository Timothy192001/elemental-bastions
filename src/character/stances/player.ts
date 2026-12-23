// One fighter's stance on their body: the machine's weight between what the motion library poses and the figure.
// It writes through the library's own `MotionBody.write`, after it, so nothing in the library has to know. The fingers,
// which the library leaves to the hands, are laid over them here.

import * as THREE from 'three'
import type { ElementId } from '../../game/elements.ts'
import type { MotionBody } from '../../game/motion-body.ts'
import { samplePose } from '../../game/motion-clip.ts'
import { makePose, mixPose } from '../../game/motion-pose.ts'
import { BONES, CLOTH_START, FINGER_START, MASK, canonBone } from '../../game/motion-rig.ts'
import { idleRole } from '../../game/motion-roles.ts'
import { styleOf } from '../terms.ts'
import { FIGURES, poseFigure } from './figures.ts'
import { StanceMachine } from './machine.ts'

const BASE = makePose()
const FIG = makePose()
const FIST = makePose()
const Q = new THREE.Quaternion()
/** a clip whose hands are closed tight at this share of it, and how long a hand takes to close (s) */
const CLOSED = { role: 'stone.block', at: 0.3, time: 0.16 } as const
const FISTS = { both: MASK.fingers, right: MASK.fingers.map((w, i) => w * MASK.armR[i]) }

export class StancePlayer {
  readonly element: ElementId
  readonly machine: StanceMachine
  private readonly root: THREE.Object3D
  private body: MotionBody | null = null
  private fingers: (THREE.Object3D | null)[] = []

  constructor(element: ElementId, root: THREE.Object3D) {
    this.element = element
    this.root = root
    this.machine = new StanceMachine(styleOf(element))
  }

  /** After the body was posed; true when this changed the pose. */
  update(dt: number, body: MotionBody, busy: boolean): boolean {
    const m = this.machine
    m.step(dt, busy)
    if (m.weight <= 0) return false
    const idle = body.lib.get(idleRole(this.element)).clip
    const figure = FIGURES[m.style][m.kind]
    poseFigure(FIG, figure, m.t, samplePose(BASE, idle, 0), body.rest)
    if (figure.fists) {
      const [which, from] = figure.fists
      const c = body.lib.get(CLOSED.role).clip
      const k = Math.min(1, Math.max(0, (m.t - from) / CLOSED.time))
      mixPose(FIG, FIG, samplePose(FIST, c, c.duration * CLOSED.at), k, FISTS[which])
    }
    this.close(body, FIG.rot, m.weight)
    body.write(mixPose(FIG, body.graph.pose, FIG, m.weight))
    return true
  }

  /** The figure's fingers, by `k`, over however the hands are held. */
  private close(body: MotionBody, r: ArrayLike<number>, k: number): void {
    if (body !== this.body) {
      this.body = body
      const at = new Map<string, THREE.Object3D>()
      this.root.traverse((o) => {
        const n = canonBone(o.name)
        if (n && !at.has(n)) at.set(n, o)
      })
      this.fingers = BONES.slice(FINGER_START, CLOTH_START).map((n) => at.get(n) ?? null)
    }
    this.fingers.forEach((b, n) => {
      const i = (n + FINGER_START) * 4
      b?.quaternion.slerp(Q.set(r[i], r[i + 1], r[i + 2], r[i + 3]), k)
    })
  }
}
