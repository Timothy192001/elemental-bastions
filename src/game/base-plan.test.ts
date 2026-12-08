import assert from 'node:assert/strict'
import { LAYOUTS, ORDER } from './elements.ts'
import { RING, hugSpots, landmarks, ringBlocks } from './base-plan.ts'

for (const id of ORDER) {
  const lay = LAYOUTS[id]
  const blocks = ringBlocks(lay.yaw)
  // Same ring as before: 18 steps minus the gate gap, gate pillars either side of it.
  const old: number[] = []
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2
    const diff = Math.atan2(Math.sin(a - lay.yaw), Math.cos(a - lay.yaw))
    if (Math.abs(diff) >= 0.62) old.push(a)
  }
  assert.deepEqual(blocks.map((b) => b.a), old)
  assert.ok(blocks.some((b) => b.tall))

  // Props hugging the walls sit inside a wall block's collider.
  for (const s of hugSpots(lay.yaw)) {
    const inside = blocks.some((b) => Math.hypot(s.x - Math.sin(b.a) * RING.radius, s.z - Math.cos(b.a) * RING.radius) < RING.colliderR - 0.2)
    assert.ok(inside, `${id} hug spot covered`)
  }

  // Landmarks stay behind the base: away from the gate, the spawn point and the tower slot.
  const fx = Math.sin(lay.yaw)
  const fz = Math.cos(lay.yaw)
  const spawn = { x: fx * 15, z: fz * 15 }
  const tower = { x: lay.tower.x - lay.x, z: lay.tower.z - lay.z }
  for (const l of landmarks(id, lay.yaw)) {
    assert.ok(l.x * fx + l.z * fz < -10, `${id} ${l.kind} behind the base`)
    for (const c of l.colliders) {
      const r = Math.hypot(c.x, c.z)
      assert.ok(r - c.r > RING.radius + RING.colliderR + 2, `${id} ${l.kind} leaves a path behind the wall (${r.toFixed(1)})`)
      assert.ok(Math.hypot(c.x - spawn.x, c.z - spawn.z) > 20 && Math.hypot(c.x - tower.x, c.z - tower.z) > 20)
    }
  }
}
console.log('base plan tests ok')
