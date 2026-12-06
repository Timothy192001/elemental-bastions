import {
  ARM_P,
  BONE_COUNT,
  HIPS,
  SHIN_N,
  SHIN_P,
  THIGH_N,
  THIGH_P,
  computeSkin,
  makePose,
  walkPose,
} from './rig.ts'

function assert(cond: unknown, msg?: string): asserts cond {
  if (!cond) throw new Error(msg || 'assertion failed')
}

// A few probe vertices in the model's own space (x, y, z).
const probes = [
  [0.0, 0.8, 0.0], // head
  [0.0, 0.2, 0.0], // chest
  [-0.18, -0.45, 0.0], // -x thigh
  [0.18, -0.45, 0.0], // +x thigh
  [-0.18, -0.85, 0.0], // -x shin
  [0.18, -0.85, 0.0], // +x shin
  [0.4, 0.0, 0.0], // +x forearm
]
const flat = probes.flat()
const skin = computeSkin(flat)
assert(skin.indices.length === probes.length * 4, 'four indices per vertex')

for (let i = 0; i < probes.length; i++) {
  let sum = 0
  for (let k = 0; k < 4; k++) {
    assert(skin.indices[i * 4 + k] < BONE_COUNT, 'bone index in range')
    assert(skin.weights[i * 4 + k] >= 0, 'no negative weights')
    sum += skin.weights[i * 4 + k]
  }
  assert(Math.abs(sum - 1) < 1e-5, `weights sum to 1 at probe ${i}`)
}

const top = (i: number) => skin.indices[i * 4]
assert(top(0) === HIPS, 'head follows the hips')
assert(top(1) === HIPS, 'chest follows the hips')
assert(top(2) === THIGH_N, '-x thigh')
assert(top(3) === THIGH_P, '+x thigh')
assert(top(4) === SHIN_N, '-x shin')
assert(top(5) === SHIN_P, '+x shin')

// Standing still leaves every joint at rest.
const pose = makePose()
walkPose(1.3, 0, 0, pose)
for (let i = 0; i < BONE_COUNT; i++) assert(pose.rot[i] === 0, 'standing is the rest pose')
assert(pose.dip === 0 && pose.armPZ === 0, 'no dip or arm swing while standing')

// Running swings the legs in opposition.
walkPose(Math.PI / 2, 1, 0, pose)
assert(pose.rot[THIGH_P] * pose.rot[THIGH_N] < 0, 'thighs swing opposite ways')

// A strike raises the sword arm overhead and brings it back.
walkPose(0, 0, 0.22, pose)
assert(pose.rot[ARM_P] < -1.5, 'sword arm is raised at the top of the swing')
walkPose(0, 0, 1, pose)
assert(Math.abs(pose.rot[ARM_P]) < 0.3, 'sword arm settles after the swing')

console.log('rig tests passed')
