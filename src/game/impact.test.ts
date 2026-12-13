import assert from 'node:assert/strict'
import { IMPACT, type WallHit, impactLevel, shakeFor, slamStun, stripInto, wallImpact } from './impact.ts'
import { slideVelocity } from './sim.ts'

// a fighter thrown east at 12 m/s into a wall circle just east of it
{
  const wall = [{ x: 2, z: 0, r: 1.2 }]
  const k = { x: 12, z: 0 }
  const out = slideVelocity(0, 0, k.x, k.z, 0.4, wall)
  const hit = wallImpact(k.x, k.z, out.vx, out.vz) as WallHit
  assert.ok(hit, 'a hard throw into a wall hits it')
  assert.ok(Math.abs(hit.speed - 12) < 1e-6)
  assert.ok(hit.nx < -0.99, 'normal points back away from the wall')
  const [sx, sz] = stripInto(k.x, k.z, hit.nx, hit.nz)
  assert.ok(Math.abs(sx) < 1e-9 && Math.abs(sz) < 1e-9, 'the knockback stops at the wall')
}

// a glancing throw keeps its sideways part
{
  const wall = [{ x: 2, z: 0, r: 1.2 }]
  const out = slideVelocity(0, 0, 9, 9, 0.4, wall)
  const hit = wallImpact(9, 9, out.vx, out.vz) as WallHit
  assert.ok(hit)
  const [sx, sz] = stripInto(9, 9, hit.nx, hit.nz)
  assert.ok(Math.abs(sx) < 1e-9 && Math.abs(sz - 9) < 1e-9, 'slides along the wall')
}

// soft pushes and open ground do not count
assert.equal(wallImpact(3, 0, 0, 0), null, 'a slow push into a wall is no hit')
assert.equal(wallImpact(12, 0, 12, 0), null, 'nothing in the way, no hit')

// moving away from a wall leaves the knockback alone
{
  const [sx, sz] = stripInto(-5, 2, -1, 0)
  assert.deepEqual([sx, sz], [-5, 2])
}

// levels, stun and shake
assert.equal(impactLevel(IMPACT.minSpeed), 0)
assert.equal(impactLevel(IMPACT.full * 2), 1)
assert.ok(slamStun(0) === IMPACT.stunMin && slamStun(1) === IMPACT.stun)
assert.equal(shakeFor(1, IMPACT.shakeRange + 1), 0, 'no shake far away')
assert.ok(shakeFor(1, 0) > shakeFor(0, 0) && shakeFor(1, 2) > shakeFor(1, 8), 'more shake closer and harder')

console.log('impact tests passed')
