import { MathUtils, Quaternion, Vector3, type Object3D } from 'three'
import type { BaseHero } from '../../bases/hero/index.ts'
import { SHAPES, type Finger } from '../../game/hand-pose.ts'
import { breath, Expression, flex } from './expression.ts'

// Save only the channels we touch. A later emote or stance can replace a
// channel outright. Never put a stale pose back over its work.
class Turn {
  readonly before = new Quaternion()
  readonly after = new Quaternion()
  constructor(readonly node: Object3D) {}
  restore(): void {
    if (this.node.quaternion.equals(this.after)) this.node.quaternion.copy(this.before)
  }
}

class Lift {
  readonly before = new Vector3()
  readonly after = new Vector3()
  constructor(readonly node: Object3D, readonly share: number) {}
  restore(): void {
    if (this.node.position.equals(this.after)) this.node.position.copy(this.before)
  }
}

interface Digit {
  turn: Turn
  axis: Vector3
  phase: number
  scale: number
  closed: Quaternion
  open: Quaternion
}

export class LivingMotion {
  readonly face = new Expression()
  private readonly lifts: Lift[] = []
  private readonly digits: Digit[] = []
  private readonly head?: Turn
  private readonly q = new Quaternion()
  private readonly axis = new Vector3()
  private time = 0
  private guard = 0
  private cast = 0
  private applied = false

  constructor(private readonly hero: BaseHero) {
    const { root, animator } = hero.captain
    const head = root.getObjectByName('Head')
    if (head) this.head = new Turn(head)
    for (const name of ['spine_03', 'clavicle_l', 'clavicle_r']) {
      const node = root.getObjectByName(name)
      if (node) this.lifts.push(new Lift(node, name === 'spine_03' ? 1 : 0.32))
    }
    // HandRig already measured the local palm axis and fitted the thumb to
    // each fist. Cache those targets without changing its animation state.
    for (const hand of animator.hands) {
      let phase = hand.side === 'l' ? 0 : 0.63
      for (const [name, chain] of hand.fingers) {
        const thumb = name === 'thumb'
        const fist = thumb ? hand.fist.thumb : hand.fist.fingers[name as Finger]
        const palm = thumb ? SHAPES.palm.thumb : SHAPES.palm.fingers[name as Finger]
        if (!fist || !palm) continue
        chain.forEach((joint, i) => {
          const target = (shape: typeof fist) => {
            const angle = i === 0 ? shape.c1 : i === 1 ? shape.c2 : shape.c3
            const turn = joint.rest.clone().multiply(this.q.setFromAxisAngle(joint.curl, angle))
            if (!i) turn.multiply(this.q.setFromAxisAngle(joint.side, 'oppose' in shape ? shape.oppose : shape.spread))
            return turn
          }
          this.digits.push({
            turn: new Turn(joint.bone), axis: joint.curl, phase,
            scale: thumb ? 0.25 : i === 1 ? 1 : 0.6,
            closed: target(fist), open: target(palm),
          })
        })
        phase += 0.29
      }
    }
  }

  restore(): void {
    if (!this.applied) return
    this.head?.restore()
    for (const lift of this.lifts) lift.restore()
    for (const digit of this.digits) digit.turn.restore()
    this.applied = false
  }

  apply(dt: number, defense: boolean): void {
    const { state: s, stance, captain } = this.hero
    const move = captain.animator.motion
    const strike = !!(s.bend || s.cast || move?.casting || s.comboStep >= 0)
    const combat = defense || strike || s.blocking || s.charging || s.calm === false
    const victory = stance.machine.active && stance.machine.kind === 'victory'
    this.face.step(dt, combat, victory, s.lookYaw)
    this.time += dt
    const t = this.time
    const idle = 1 - MathUtils.smoothstep(s.speed, 0.05, 1.1)
    const quiet = s.grounded && s.alive && !strike && !s.dodging && !s.hurt && !stance.machine.active
    const settle = quiet ? idle * (combat ? 0.34 : 1) : 0
    const rise = quiet ? (0.00055 + 0.0026 * settle) * breath(t) + settle * 0.00085 * Math.sin(t * 0.81) : 0
    this.applied = true
    // Translate vertically in the parent's frame. No pitch on the spine,
    // lateral shoulder travel, pelvis displacement or change of wrist angle.
    for (const lift of this.lifts) {
      const { node } = lift
      lift.before.copy(node.position)
      if (rise && node.parent) {
        const m = node.parent.matrixWorld.elements
        this.axis.set(m[1], m[5], m[9])
        node.position.addScaledVector(this.axis, rise * lift.share / (this.axis.lengthSq() || 1))
      }
      lift.after.copy(node.position)
    }
    const h = this.head
    if (h) {
      h.before.copy(h.node.quaternion)
      if (settle) {
        const m = h.node.matrixWorld.elements
        this.axis.set(m[1], m[5], m[9]).normalize()
        const yaw = 0.035 * Math.sin(t * 0.83) + 0.008 * this.face.eyes.x
        h.node.quaternion.multiply(this.q.setFromAxisAngle(this.axis, settle * yaw))
        const right = this.hero.root.matrixWorld.elements
        this.axis.set(
          m[0]*right[0] + m[1]*right[1] + m[2]*right[2],
          m[4]*right[0] + m[5]*right[1] + m[6]*right[2],
          m[8]*right[0] + m[9]*right[1] + m[10]*right[2],
        ).normalize()
        h.node.quaternion.multiply(this.q.setFromAxisAngle(this.axis, settle * 0.011 * Math.sin(1.54 * t)))
      }
      h.after.copy(h.node.quaternion)
    }
    const opening = s.charging || (strike && move?.hand === 'palm')
    this.cast = MathUtils.damp(this.cast, opening ? 1 : 0, 18, dt)
    this.guard = MathUtils.damp(this.guard, combat && !opening && !victory ? (strike || s.blocking ? 1 : 0.68) : 0, 11, dt)
    // Respect authored finger keys during a move or a scripted stance.
    const keyed = strike ? MathUtils.clamp(move?.fingers ?? 0, 0, 1) : 0
    const free = !s.alive || stance.machine.active ? 0 : 1 - keyed
    for (const d of this.digits) {
      const bone = d.turn.node
      d.turn.before.copy(bone.quaternion)
      const bend = flex(t, d.phase, s.speed) * d.scale * free * (1 - this.guard) * (1 - this.cast)
      bone.quaternion.multiply(this.q.setFromAxisAngle(d.axis, bend))
        .slerp(d.closed, free * this.guard).slerp(d.open, free * this.cast)
      d.turn.after.copy(bone.quaternion)
    }
  }
}
