import assert from 'node:assert/strict'
import { FACTION_IDS } from '../../core/index.ts'
import {
  BODY, CREW, MACHINES, bendLimb, crewPose, crowding, impactShare, machinePose, makeCrewPose,
  makePose, markRadius, seatAt,
} from './rules.ts'

const near = (a: number, b: number, by: number, what: string): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not ${b}`)

// ---- the machines move without a jump, all through a cycle and into the next ----
for (const kind of FACTION_IDS) {
  const p = makePose(), seat = { y: 0, z: 0 }
  let last: number[] | null = null
  const RELOAD = 2.5, WIND = 0.9, dt = 1 / 240
  for (let t = 0; t < RELOAD + WIND; t += dt) {
    if (t < RELOAD) machinePose(kind, t / RELOAD, 0, t, p)
    else machinePose(kind, 1, Math.max(1e-4, (t - RELOAD) / WIND), t, p)
    const now = [p.pitch, p.draw, p.seated, p.glow]
    if (last) now.forEach((v, i) => assert.ok(Math.abs(v - last![i]) < 0.12, `${kind} jumps at ${t.toFixed(3)} s (${i}): ${last![i]} to ${v}`))
    last = now
    seatAt(kind, p, seat)
    assert.ok(Number.isFinite(seat.y + seat.z) && seat.y > 0.2 && seat.y < 3.8, `${kind}: its shot stays over the platform`)
  }
  assert.ok(p.ammo === 1 || kind === 'flame', `${kind} is loaded when it is ready`)
  assert.equal(p.seated, 1)
}
{
  // the sling's arm is at its release just as the shot leaves, and carries on from there
  const a = machinePose('stone', 1, 1, 9, makePose()).pitch
  near(a, machinePose('stone', 0, 0, 0, makePose()).pitch, 0.02, 'the arm goes on from its throw')
}

// ---- the crews: living elbows and knees, feet on the floor, whole cycles ----
const limb = new Float64Array(6)
const bend = (a: number, b: number, ...at: number[]): void => bendLimb(Float64Array.from(at), a, b, limb)
const inside = (ax: number, ay: number, az: number, a: number, b: number): number => {
  const d = Math.hypot(limb[3] - ax, limb[4] - ay, limb[5] - az)
  return Math.acos(Math.min(1, Math.max(-1, (a * a + b * b - d * d) / (2 * a * b))))
}
for (const kind of FACTION_IDS) {
  CREW[kind].forEach((keys, who) => {
    const name = `${kind} ${who}`
    assert.equal(keys[0][0], 0)
    assert.equal(keys[keys.length - 1][0], 1)
    const p = makeCrewPose()
    for (let u = 0; u <= 1.0001; u += 0.005) {
      crewPose(keys, Math.min(1, u), 3, p)
      const hip = BODY.hip - p.crouch, back = -Math.sin(p.lean) * 0.16
      assert.ok(Math.hypot(p.x, p.z) < 2.6, `${name} stays on the tower`)
      assert.ok(Math.hypot(p.x, p.z) > 0.6, `${name} stays out of the machine`)
      for (let side = 0; side < 2; side++) {
        const k = side ? -1 : 1, h = side * 3
        const sx = k * BODY.shoulderX, sy = hip + BODY.shoulder * Math.cos(p.lean), sz = back + BODY.shoulder * Math.sin(p.lean)
        bend(BODY.upperArm, BODY.foreArm, sx, sy, sz, p.hands[h], p.hands[h + 1], p.hands[h + 2], k * 0.6, -0.8, -0.45)
        const elbow = inside(sx, sy, sz, BODY.upperArm, BODY.foreArm)
        assert.ok(elbow <= BODY.straightest + 1e-6 && elbow > 0.35, `${name}: an elbow at ${(elbow * 180) / Math.PI} degrees`)
        near(Math.hypot(limb[0] - sx, limb[1] - sy, limb[2] - sz), BODY.upperArm, 1e-6, `${name}: the upper arm keeps its length`)
        near(Math.hypot(limb[3] - limb[0], limb[4] - limb[1], limb[5] - limb[2]), BODY.foreArm, 1e-6, `${name}: the forearm keeps its length`)
        bend(BODY.thigh, BODY.shin, k * BODY.hipX, hip, back, k * 0.16, p.feet[h + 1], k * 0.1, k * 0.15, 0, 1)
        const knee = inside(k * BODY.hipX, hip, back, BODY.thigh, BODY.shin)
        assert.ok(knee <= BODY.straightest + 1e-6 && knee > 0.7, `${name}: a knee at ${(knee * 180) / Math.PI} degrees`)
        near(limb[4], p.feet[h + 1], 0.035, `${name}: the foot is on the floor`)
      }
    }
  })
}

// ---- marks ----
for (const kind of FACTION_IDS) {
  assert.ok(MACHINES[kind].join > 0)
  assert.ok(markRadius(kind, 0) > 0.5)
  assert.ok(markRadius(kind, 3.5) >= markRadius(kind, 1.8))
}
assert.equal(impactShare(1), 1)
assert.ok(impactShare(40) >= 0.3 && impactShare(40) < 0.5)
assert.ok(crowding(10, 1) < 0.1)

console.log('turrets-visuals rules ok')
