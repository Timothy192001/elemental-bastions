import assert from 'node:assert/strict'
import { RIDGE_ROCK, ridgeRockColliders, ridgeRocks } from './ridge-rocks.ts'
import { RIDGES } from './terrain.ts'

const rocks = ridgeRocks()
// same rocks every time (the drawing and the colliders agree)
assert.deepEqual(ridgeRocks(), rocks)
const cs = ridgeRockColliders(rocks)
assert.ok(cs.length > 0 && cs.length <= rocks.length)

// every collider sits on a drawn rock tall enough, no bigger than its foot
for (const c of cs) {
  const k = rocks.find((r) => r.x === c.x && r.z === c.z)
  if (!k) throw new Error('collider on no rock')
  assert.ok(k.top >= RIDGE_ROCK.block)
  assert.ok(c.r <= k.foot + 1e-9 && c.r > 0.2)
}

// low rocks are stepped over
for (const k of rocks) if (k.top < RIDGE_ROCK.block) assert.ok(!cs.some((c) => c.x === k.x && c.z === k.z))

// the rocks hug their ridge
for (const k of rocks) {
  const near = RIDGES.some((r) => {
    const dx = r.bx - r.ax, dz = r.bz - r.az
    const t = Math.max(0, Math.min(1, ((k.x - r.ax) * dx + (k.z - r.az) * dz) / (dx * dx + dz * dz)))
    return Math.hypot(k.x - (r.ax + dx * t), k.z - (r.az + dz * t)) <= r.width * 0.46
  })
  assert.ok(near, 'rock on a ridge')
}
console.log('ridge-rocks: ok', rocks.length, 'rocks,', cs.length, 'block')
