// The showcase has its own relaxed pose. Combat's elbow limits, guard and foot
// planting still apply when the player explicitly previews a move.
import * as THREE from 'three'
import { makeCaptainState, type Captain } from '../game/captain.ts'
import { ClothRig } from '../game/cloth-bones.ts'
import { SHAPES } from '../game/hand-pose.ts'
import { measureBody } from '../game/motion-body.ts'
import { LEG_BONES, solveLeg } from '../game/motion-legs.ts'
import { makeJoints, makePose, placeJoints, restPose } from '../game/motion-pose.ts'
import { BONE, BONES } from '../game/motion-rig.ts'
import type { RoleId } from '../game/motion-roles.ts'

// Apply a rotation in figure space while the body is still off the turntable.
function turn(bone: THREE.Object3D, x: number, y: number, z: number): void {
  const parent = bone.parent!.getWorldQuaternion(new THREE.Quaternion())
  const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'XYZ'))
  const local = parent.clone().invert().multiply(rotation).multiply(parent)
  bone.quaternion.premultiply(local)
}

function stand(cap: Captain) {
  const root = cap.root
  const bone = (name: string) => root.getObjectByName(name)!
  const { rest, scale } = measureBody(root)!
  const pose = restPose(makePose(), rest)
  const joints = placeJoints(makeJoints(), pose, rest)
  const hips = bone('pelvis')
  // Settle over the left leg and let the other knee soften. The pelvis is
  // expressed in the armature's Z-up frame, the IK targets in figure space.
  pose.hips.set([0.035, -0.016, 0])
  hips.position.x += pose.hips[0] * rest.leg / scale
  hips.position.z += pose.hips[1] * rest.leg / scale
  turn(hips, 0, 0, 0.026)
  hips.quaternion.toArray(pose.rot, BONE.pelvis * 4)
  const feet = ([0, 1] as const).map(side => {
    const { foot } = LEG_BONES[side]
    const yaw = side ? -0.21 : 0.13
    const ankle = new THREE.Vector3().fromArray(joints.pos, foot * 3)
    ankle.x += (side ? -0.062 : 0.049) * rest.leg
    ankle.z += (side ? 0.083 : -0.061) * rest.leg
    const flat = new THREE.Quaternion().fromArray(joints.turn, foot * 4)
    flat.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw))
    return { side, yaw, ankle, flat }
  })
  placeJoints(joints, pose, rest)
  for (const { side, yaw, ankle, flat } of feet) {
    solveLeg(pose, joints, rest, side, ankle.toArray(), [Math.sin(yaw), 0, Math.cos(yaw)], flat.toArray())
    const { thigh, calf, foot } = LEG_BONES[side]
    for (const i of [thigh, calf, foot]) bone(BONES[i]).quaternion.fromArray(pose.rot, i * 4)
  }

  turn(bone('spine_01'), 0, -0.055, -0.036)
  turn(bone('neck_01'), 0, -0.12, 0.01)
  turn(bone('Head'), 0.025, -0.13, 0)
  for (const side of ['l', 'r']) {
    const s = side === 'l' ? 1 : -1
    // Lower the collar, then swing the outstretched bind arm down. The
    // palms rotate inward with it. Leave clearance for the bracers.
    turn(bone('clavicle_' + side), 0, 0, -s * 0.066)
    turn(bone('upperarm_' + side), 0.021, 0, -s * 1.335)
    turn(bone('lowerarm_' + side), side === 'l' ? -0.17 : -0.21, 0, -s * 0.105)
    turn(bone('hand_' + side), 0.085, s * 0.12, -s * 0.065)
  }
  for (const hand of cap.animator.hands) hand.apply(SHAPES.relaxed)
  return feet
}

export class Standing {
  readonly feet: ReturnType<typeof stand>
  readonly height: number
  private readonly state = makeCaptainState()
  private readonly cloth: ClothRig | null
  private readonly wind = new THREE.Vector3()
  private readonly bones: { bone: THREE.Bone; q: THREE.Quaternion; p: THREE.Vector3 }[] = []
  private readonly chest: THREE.Object3D
  private readonly head: THREE.Object3D
  private preview = false
  private weight = 0

  constructor(private readonly cap: Captain) {
    this.feet = stand(cap)
    this.cloth = ClothRig.find(cap.root)
    this.chest = cap.root.getObjectByName('spine_03')!
    this.head = cap.root.getObjectByName('Head')!
    this.height = this.head.getWorldPosition(new THREE.Vector3()).y * 1.12
    cap.root.traverse(o => {
      if (o instanceof THREE.Bone) this.bones.push({ bone: o, q: o.quaternion.clone(), p: o.position.clone() })
    })
  }

  get playing(): boolean {
    return this.preview
  }

  play(role: RoleId): void {
    this.cap.animator.motion?.body.event({ kind: 'play', role })
    this.preview = !!this.cap.animator.motion
  }

  update(t: number, dt: number): void {
    const { root, animator } = this.cap
    if (this.preview) {
      animator.update(dt, this.state)
      const playing = animator.motion?.body.graph.state.startsWith('play:')
      this.weight = THREE.MathUtils.clamp(this.weight + dt * (playing ? 7 : -3.5), 0, 1)
      this.preview = this.weight > 0
      if (this.weight === 1) return
    }
    const idle = 1 - THREE.MathUtils.smoothstep(this.weight, 0, 1)
    root.position.multiplyScalar(1 - idle)
    for (const { bone, q, p } of this.bones) {
      bone.quaternion.slerp(q, idle)
      bone.position.lerp(p, idle)
    }
    const breath = Math.sin(1.47 * t) * idle
    this.chest.rotateX(-0.011 * breath)
    this.chest.rotateZ(0.009 * Math.sin(0.79 * t) * idle)
    this.chest.translateY(0.0035 * breath)
    this.head.rotateX(0.007 * breath)
    this.head.rotateY(0.016 * Math.sin(0.91 * t) * idle)
    if (this.cloth && t > 0) {
      root.updateWorldMatrix(true, true)
      this.wind.set(1.6 + Math.sin(1.8 * t), 0, 1.25)
      if (root.parent) this.wind.applyQuaternion(root.parent.quaternion)
      this.cloth.update(dt, this.wind)
    }
  }
}
