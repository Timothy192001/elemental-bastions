import assert from 'node:assert/strict'
import { LOCK, newStance, normalizeStance, offCentre, pickTarget, shouldDrop, stepStance, switchTarget, type LockFoe, stanceDodgeDir } from './lockon.ts'

const foe = (id: number, x: number, z: number, more: Partial<LockFoe> = {}): LockFoe => ({ id, x, z, alive: true, hidden: false, ...more })

// camera at the origin looking +z (yaw 0); screen right is -x
assert.ok(offCentre(0, 0, 0, -3, 10) > 0, 'a foe at -x is right of centre')
assert.ok(offCentre(0, 0, 0, 3, 10) < 0)
assert.ok(Math.abs(offCentre(0, 0, 0, 0, 10)) < 1e-12)

// pick: nearest the centre, weighted by distance; not behind, not out of range, not hidden or dead
assert.equal(pickTarget([foe(1, 4, 8), foe(2, 0.3, 12)], 0, 0, 0), 2, 'the one in the middle')
assert.equal(pickTarget([foe(1, 0, 15), foe(2, 0.4, 4)], 0, 0, 0), 2, 'equal angle: the nearer')
assert.equal(pickTarget([foe(1, 0, -5)], 0, 0, 0), -1, 'behind')
assert.equal(pickTarget([foe(1, 0, LOCK.range + 1)], 0, 0, 0), -1, 'too far')
assert.equal(pickTarget([foe(1, 0, 5, { hidden: true }), foe(2, 0, 6, { alive: false })], 0, 0, 0), -1)
// turned round, the other one
assert.equal(pickTarget([foe(1, 0, 8), foe(2, 0, -8)], 0, 0, Math.PI), 2)

// switch: the next one to the right / left on screen, or stay
const row = [foe(1, 6, 10), foe(2, 0, 10), foe(3, -6, 10), foe(4, -12, 10)]
assert.equal(switchTarget(row, 2, 1, 0, 0, 0), 3, 'right of centre is -x')
assert.equal(switchTarget(row, 3, 1, 0, 0, 0), 4)
assert.equal(switchTarget(row, 2, -1, 0, 0, 0), 1)
assert.equal(switchTarget(row, 1, -1, 0, 0, 0), 1, 'nothing further left: stay')

// drop: dead, too far, hidden long enough
assert.equal(shouldDrop(foe(1, 0, 5), 0, 0, 0), false)
assert.equal(shouldDrop(foe(1, 0, 5, { alive: false }), 0, 0, 0), true)
assert.equal(shouldDrop(foe(1, 0, LOCK.drop + 1), 0, 0, 0), true)
assert.equal(shouldDrop(foe(1, 0, 5), 0, 0, LOCK.hidden), true)
assert.equal(shouldDrop(undefined, 0, 0, 0), true)

// auto stance: needs a near foe and a fight; leaves `linger` s after the last foe leaves `out` m
const s = newStance()
stepStance(s, 'auto', 4, false, false, 0.1)
assert.equal(s.on, false, 'a near foe alone is not a fight')
stepStance(s, 'auto', 4, true, false, 0.1)
assert.equal(s.on, true)
stepStance(s, 'auto', 7, false, false, 1)
assert.equal(s.on, true, 'still inside `out`')
for (let t = 0; t < LOCK.linger - 0.2; t += 0.1) stepStance(s, 'auto', 20, false, false, 0.1)
assert.equal(s.on, true, 'lingers')
for (let t = 0; t < 0.5; t += 0.1) stepStance(s, 'auto', 20, false, false, 0.1)
assert.equal(s.on, false, 'then leaves')
// manual and off
stepStance(s, 'manual', 2, true, false, 0.1)
assert.equal(s.on, false)
stepStance(s, 'manual', 30, false, true, 0.1)
assert.equal(s.on, true)
stepStance(s, 'off', 2, true, true, 0.1)
assert.equal(s.on, false)
assert.equal(normalizeStance('manual'), 'manual')
assert.equal(normalizeStance('x'), 'auto')

console.log('lockon tests passed')

// Step 38: strafing legs and the held circle
{
  const { strafeLegs, orbitWant, STRAFE } = await import('./lockon.ts')
  assert.equal(strafeLegs(0).hip, 0)
  assert.equal(strafeLegs(0).back, false)
  assert.ok(Math.abs(strafeLegs(Math.PI / 2).hip - Math.PI / 2) < 1e-9, 'a side step turns the legs that way')
  const back = strafeLegs(Math.PI)
  assert.ok(back.back && Math.abs(back.hip) < 1e-9, 'straight back is a backpedal, legs forward')
  const bl = strafeLegs(Math.PI * 0.75)
  assert.ok(bl.back && bl.hip < 0, 'back-left: backpedal with the legs turned a little')
  assert.ok(Math.abs(strafeLegs(-Math.PI / 2).hip) <= STRAFE.hipMax)

  // circling a target 4 m away at 5 m/s for 6 s keeps within 10 cm of 4 m
  let x = 0
  let z = -4
  let hold = -1
  const dt = 1 / 60
  let worst = 0
  for (let i = 0; i < 360; i++) {
    // push straight right of the line to the target (sideways)
    const r = Math.hypot(x, z)
    const w = orbitWant(x, z, 0, 0, (-z / r) * 5, (x / r) * 5, hold, dt)
    hold = w.hold
    assert.ok(Math.abs(Math.hypot(w.x, w.z) - 5) < 2.6, 'speed roughly kept')
    x += w.x * dt
    z += w.z * dt
    if (i > 30) worst = Math.max(worst, Math.abs(Math.hypot(x, z) - 4))
  }
  assert.ok(worst < 0.1, `circle drift ${worst.toFixed(3)} m`)
  assert.ok(Math.atan2(x, z) !== Math.atan2(0, -4), 'it went round')
  // a push toward the target is not a strafe
  const inw = orbitWant(0, -4, 0, 0, 0, 5, 4, dt)
  assert.equal(inw.hold, -1)
  assert.equal(inw.z, 5)
  console.log('lockon strafe tests passed')
}

// Step 41: the step-in
{
  const { stepInDistance, stepInTime, STEP_IN } = await import('./lockon.ts')
  assert.equal(stepInDistance(1.2, 1.4), 0, 'already close: no step')
  assert.equal(stepInDistance(5, 1.4), 0, 'too far: no step')
  const d = stepInDistance(3, 1.4)
  assert.ok(Math.abs(d - (3 - 1.4 * STEP_IN.close)) < 1e-9, 'steps to striking range')
  assert.ok(stepInDistance(4, 0.5) <= STEP_IN.max, 'at most max')
  assert.ok(Math.abs(stepInDistance(3, 1.4, 0.5) - d * 0.5) < 1e-9, 'bots by skill')
  assert.ok(stepInTime(0.3) <= STEP_IN.time && stepInTime(0.1) < 0.1, 'done before the hit lands')
  console.log('lockon step-in tests passed')
}

// Step 49: dodges round a target go by the stick relative to it
{
  // target due north (+z) of the player
  const fwd = stanceDodgeDir(0, 0, 0, 5, 1, 0) as [number, number]
  assert.ok(Math.abs(fwd[0]) < 1e-9 && Math.abs(fwd[1] - 1) < 1e-9, 'forward is toward the target')
  const back = stanceDodgeDir(0, 0, 0, 5, -1, 0) as [number, number]
  assert.ok(back[1] < -0.99, 'back is away')
  const right = stanceDodgeDir(0, 0, 0, 5, 0, 1) as [number, number]
  assert.ok(right[0] < -0.99, 'right as you face north is -x (screen-right of a +z facing)')
  const left = stanceDodgeDir(0, 0, 0, 5, 0, -1) as [number, number]
  assert.ok(left[0] > 0.99)
  // target east: forward is +x, right is +z
  const r2 = stanceDodgeDir(0, 0, 5, 0, 0, 1) as [number, number]
  assert.ok(r2[1] > 0.99)
  assert.equal(stanceDodgeDir(0, 0, 0, 5, 0, 0), null, 'no stick: move.ts picks back')
  console.log('lockon dodge tests passed')
}

