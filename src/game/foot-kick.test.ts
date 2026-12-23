import assert from 'node:assert/strict'
import { GIVES, KICK, THROW, groundOf, kickPlan, landStrength, makeStance, stepLanding, stepPivot, type Ground, type KickKind, type Tier } from './foot-kick.ts'

// ---- the ground under the foot
assert.equal(groundOf('grass', null, 0, false), 'grass')
assert.equal(groundOf('dirt', null, 0, false), 'soil')
assert.equal(groundOf('dirt', null, 0, true), 'mud')
assert.equal(groundOf('lavaRock', null, 0, false), 'ash')
assert.equal(groundOf('water', 'granite', 1, false), 'none', 'water splashes by itself')
assert.equal(groundOf('wood', null, 0, false), 'none')
assert.equal(groundOf('wood', 'flagstone', 1, false), 'stone', "an arena's paving lies over whatever the sounds take it for")
assert.equal(groundOf('grass', 'cracked', 1, false), 'clay')
assert.equal(groundOf('grass', 'granite', 0.1, false), 'grass', 'off the court')
assert.equal(groundOf('stone', null, 0, true), 'none', 'wet stone')

// ---- how much
const kinds = Object.keys(THROW) as KickKind[]
const grounds = Object.keys(GIVES) as Ground[]
for (const k of kinds) {
  for (const g of grounds) {
    const low = { ...kickPlan(k, g, 1, 'low') }
    const high = { ...kickPlan(k, g, 1, 'high') }
    assert.ok(low.dust <= high.dust && low.bits <= high.bits)
    assert.ok(high.dust + high.bits <= 24, 'small beside any move')
    assert.ok(kickPlan(k, g, 0.1, 'high').dust <= high.dust)
    if (g === 'none') assert.equal(high.dust + high.bits, 0)
  }
}
assert.ok(kickPlan('run', 'soil', 0.5, 'low').dust >= 1, 'a run raises something on every tier')
assert.ok(kickPlan('sprint', 'soil', 1, 'high').bits > kickPlan('sprint', 'stone', 1, 'high').bits)
// the pool holds ten hard landings at once, a phone's fewer
for (const t of ['low', 'medium', 'high'] as Tier[]) assert.ok(KICK.cap[t] >= 6 * kickPlan('land', 'soil', 1, t).dust)

// ---- digging in
const dt = 1 / 60
const run = (s: ReturnType<typeof makeStance>, vx: number, vz: number, n: number, firm = true): number => {
  let hits = 0
  for (let i = 0; i < n; i++) if (stepPivot(s, vx, vz, firm, dt) > 0) hits++
  return hits
}
{
  const s = makeStance()
  assert.equal(run(s, 0, 8, 60), 0, 'a run sets off without one')
  assert.equal(run(s, 0, -8, 1), 1, 'turned right round')
  assert.ok(s.vz > 6, 'the dirt goes on the old way')
  assert.equal(run(s, 0, -8, 20), 0, 'once')
}
{
  const s = makeStance()
  run(s, 0, 9, 60)
  assert.equal(run(s, 0, 0, 20), 1, 'a dead stop')
}
{
  // a wide curve and a run easing off do not dig in, nor does anything in the air
  const s = makeStance()
  run(s, 0, 8, 60)
  let hits = 0
  for (let a = 0; a < Math.PI; a += 0.05) hits += run(s, Math.sin(a) * 8, Math.cos(a) * 8, 1)
  assert.equal(hits, 0)
  const air = makeStance()
  run(air, 0, 9, 60, false)
  assert.equal(run(air, 0, -9, 10, false), 0)
  const slow = makeStance()
  run(slow, 0, 3, 60)
  assert.equal(run(slow, 0, -3, 10), 0, 'a walk')
}

// ---- landings
{
  const s = makeStance()
  assert.equal(stepLanding(s, 0, true), 0)
  for (const y of [0.4, 1.2, 1.6, 0.9]) assert.equal(stepLanding(s, y, false), 0)
  const jump = stepLanding(s, 0, true)
  assert.ok(jump > 0.2 && jump < 1)
  assert.equal(stepLanding(s, 0, true), 0, 'once')
  assert.equal(landStrength(0.2), 0, 'a step down')
  assert.ok(landStrength(8) === 1 && landStrength(3) > jump)
}
console.log('foot-kick tests passed')
