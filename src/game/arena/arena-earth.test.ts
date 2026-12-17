import assert from 'node:assert/strict'
import { ARENA_EARTH, SLABS, hoverSpot, lobVelocity, makeSlab, rockCount, rockDamage, rockLevel, rockSize, slabBlock, slabCross, slabRise, slabTake } from './arena-earth.ts'

// charge level and the rocks it pulls up
assert.equal(rockLevel(0.1, 0.18, 1), 0)
assert.ok(Math.abs(rockLevel(1, 0.18, 1) - 1) < 1e-9)
assert.equal(rockCount(0), 1)
assert.equal(rockCount(1), 3)
assert.ok(rockCount(0.5) >= 1 && rockCount(0.5) <= 3)
assert.ok(rockDamage(1) > rockDamage(0))
assert.ok(rockSize(1) > rockSize(0))

// a lob lands on the target: step the flight and check
{
  const R = ARENA_EARTH.rock
  const dx = 3
  const dz = 12
  const dy = -0.4
  const v = lobVelocity(dx, dy, dz, R.speed, R.gravity)
  assert.ok(v.vy > 0, 'a lob goes up first')
  const t = v.t
  const x = v.vx * t
  const z = v.vz * t
  const y = v.vy * t - 0.5 * R.gravity * t * t
  assert.ok(Math.abs(x - dx) < 1e-6 && Math.abs(z - dz) < 1e-6 && Math.abs(y - dy) < 1e-6)
}

// the hover spots spread sideways and stay in front
{
  const a = hoverSpot(0, 0, 0, 0, 3)
  const b = hoverSpot(0, 0, 0, 2, 3)
  assert.ok(a.z > 0.5 && b.z > 0.5)
  assert.ok(Math.abs(a.x - b.x) > 2)
}

// a slab facing +z at the origin: a shot flying at it from the front stops on its front face
{
  const s = makeSlab(0, 0, 0, 'earth')
  const p = slabCross(s, 0, 10, 0, -10, 0.3)
  assert.ok(p && p.z > 0.5 && p.z < 1.2, `stops on the front face (z=${p?.z})`)
  // from the side, beside the slab: passes
  assert.equal(slabCross(s, 6, 10, 6, -10, 0.3), null)
  // too short to reach
  assert.equal(slabCross(s, 0, 10, 0, 6, 0.3), null)
  // a shot that starts inside is caught at once
  assert.ok(slabCross(s, 0, 0.2, 0, -5, 0.2))
  // rotated slab (facing +x): a shot along x is stopped, along z passes through the gap beside it
  const t = makeSlab(0, 0, Math.PI / 2, 'earth')
  assert.ok(slabCross(t, 10, 0, -10, 0, 0.3))
  assert.equal(slabCross(t, 0, 10, 0, 6, 0.3), null)
  // a fast shot that skips across the slab in one step is still caught
  assert.ok(slabCross(s, 0.5, 40, 0.5, -40, 0.1))
}

// blocking: only other teams' shots, the slab takes damage and breaks
{
  SLABS.length = 0
  const s = makeSlab(0, 0, 0, 'earth')
  SLABS.push(s)
  assert.equal(slabBlock(0, 10, 0, -10, 0.3, 'earth', 30), null, 'own team passes')
  const hit = slabBlock(0, 10, 0, -10, 0.3, 'water', 30)
  assert.ok(hit)
  assert.equal(s.struck, 1)
  assert.ok(s.hp < ARENA_EARTH.slab.hp)
  assert.equal(s.broken, false)
  slabTake(s, 100, 0, 0)
  assert.equal(s.broken, true)
  assert.equal(slabBlock(0, 10, 0, -10, 0.3, 'water', 30), null, 'a broken slab stops nothing')
  SLABS.length = 0
}

// rise: up in 0.25 s, sunk at the end
assert.equal(slabRise(0, 6), 0)
assert.equal(slabRise(1, 6), 1)
assert.equal(slabRise(6, 6), 0)

console.log('arena-earth ok')
