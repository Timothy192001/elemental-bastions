import {
  ARM_P,
  BONE_COUNT,
  HIPS,
  SHIN_N,
  SHIN_P,
  THIGH_N,
  THIGH_P,
  applyMotion,
  computeSkin,
  STRIKE_SHAPES,
  makeMotion,
  makePose,
  makeStrikeBody,
  rollOffset,
  strikePose,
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

// --- Air, landing and roll shapes ---
{
  const base = makePose()
  walkPose(0.7, 1, 0, base)
  const same = makePose()
  walkPose(0.7, 1, 0, same)
  applyMotion(makeMotion(), same)
  for (let i = 0; i < BONE_COUNT; i++) assert(same.rot[i] === base.rot[i], 'no motion leaves the walk alone')
  assert(same.dip === base.dip, 'no motion, same dip')

  const tucked = makePose()
  walkPose(0.7, 1, 0, tucked)
  applyMotion({ ...makeMotion(), tuck: 1 }, tucked)
  assert(tucked.rot[THIGH_P] < -1 && tucked.rot[THIGH_N] < -0.6, 'a tuck pulls both thighs forward')
  assert(tucked.rot[SHIN_P] > 1 && tucked.rot[SHIN_N] > 1, 'a tuck folds both knees')

  const landing = makePose()
  walkPose(0, 0, 0, landing)
  applyMotion({ ...makeMotion(), land: 1 }, landing)
  assert(landing.dip > 0.1, 'landing drops the hips')
  assert(landing.rot[SHIN_P] > 0.5, 'landing bends the knees')

  // A swing in the air keeps the sword arm.
  const swingAir = makePose()
  walkPose(0, 0, 0.3, swingAir)
  const armBefore = swingAir.rot[ARM_P]
  applyMotion({ ...makeMotion(), tuck: 1 }, swingAir)
  assert(swingAir.rot[ARM_P] === armBefore, 'jumping does not drop the sword mid-swing')

  // Rolling forward (+z) tips the head forward and keeps the pivot in place.
  const o = { axisX: 0, axisZ: 0, x: 0, y: 0, z: 0 }
  rollOffset(0, 1, 0, 0.6, o)
  assert(Math.abs(o.x) + Math.abs(o.y) + Math.abs(o.z) < 1e-9, 'no turn, no offset')
  assert(o.axisX === 1 && o.axisZ === -0, 'forward roll spins about +x')
  rollOffset(0, 1, Math.PI, 0.6, o)
  assert(Math.abs(o.y - 1.2) < 1e-9, 'upside down, the feet are lifted by twice the pivot height')
  rollOffset(1, 0, Math.PI / 2, 0.6, o)
  assert(Math.abs(o.axisZ + 1) < 1e-9, 'sideways roll spins about -z')
}
console.log('rig motion tests passed')
{
  const p = makePose()
  walkPose(0, 0, 0, p)
  applyMotion({ ...makeMotion(), guard: 1 }, p)
  assert(p.rot[ARM_P] < -1 && p.armPZ < 0, 'guard raises the sword arm across the body')
  const q = makePose()
  walkPose(0, 0, 0, q)
  applyMotion(makeMotion(), q)
  assert(q.rot[ARM_P] === 0 && q.armPZ === 0, 'no guard, arms at rest')
  console.log('rig guard tests passed')
}
{
  // Every strike starts and ends on the walk pose, and is in its follow-through just after impact.
  const kinds = Object.keys(STRIKE_SHAPES) as (keyof typeof STRIKE_SHAPES)[]
  const body = makeStrikeBody()
  for (const kind of kinds) {
    const at = (u: number) => {
      const p = makePose()
      walkPose(0, 0, 0, p)
      strikePose(kind, u, 0.45, p, body)
      return p
    }
    const start = at(0)
    const end = at(1)
    assert(Math.abs(start.rot[ARM_P]) < 1e-9 && Math.abs(start.armPZ) < 1e-9, `${kind}: starts at rest`)
    assert(Math.abs(end.rot[ARM_P]) < 1e-9 && Math.abs(end.armPZ) < 1e-9, `${kind}: ends at rest`)
    assert(Math.abs(body.twist) < 1e-9 && Math.abs(body.lean) < 1e-9, `${kind}: body back to rest`)
    const wound = at(0.3)
    const sh = STRIKE_SHAPES[kind]
    assert(Math.abs(wound.rot[ARM_P] - sh.wind[0]) < Math.abs(sh.wind[0] - sh.follow[0]) * 0.6 + 0.05, `${kind}: winds up first`)
    const after = at(0.6)
    assert(Math.abs(after.rot[ARM_P] - sh.follow[0]) < 0.25, `${kind}: follows through after impact`)
  }
  const sp = makePose()
  walkPose(0, 0, 0, sp)
  strikePose('spin', 0.6, 0.45, sp, body)
  assert(Math.abs(body.spin - Math.PI * 2) < 0.2, 'spin turns a full circle by the follow-through')
  console.log('rig strike tests passed')
}
{
  // Lowering the hips bends the knees to match: shins stay upright, so the feet stay flat and planted.
  const p = makePose()
  walkPose(0, 0, 0, p)
  applyMotion({ ...makeMotion(), land: 1 }, p)
  const thigh = p.rot[THIGH_P]
  const shinAbs = thigh + p.rot[SHIN_P]
  assert(Math.abs(shinAbs) < 1e-9, 'landing keeps the shins upright')
  const drop = 0.32 * (1 - Math.cos(thigh))
  assert(Math.abs(drop - p.dip) < 1e-6, 'the knee bend lowers the hips exactly as far as the dip')
  // Same for a crouching strike and the guard stance.
  const s = makePose()
  walkPose(0, 0, 0, s)
  applyMotion({ ...makeMotion(), strike: 'sweep', strike01: 0.6, strikeImpact: 0.45 }, s)
  assert(s.dip > 0.05 && Math.abs(0.32 * (1 - Math.cos(s.rot[THIGH_N])) - s.dip) < 1e-6, 'a low sweep crouches on bent knees')
  // In the air nothing is planted.
  const a = makePose()
  walkPose(0, 0, 0, a)
  applyMotion({ ...makeMotion(), tuck: 1, land: 0 }, a)
  assert(a.rot[THIGH_P] + a.rot[SHIN_P] > 0.3, 'a jump tuck still folds the feet up behind')
  console.log('rig planting tests passed')
}
