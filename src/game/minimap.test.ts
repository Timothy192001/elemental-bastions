import assert from 'node:assert/strict'
import { worldToRadar } from './minimap.ts'

const near = (a: number, b: number, eps = 1e-9): boolean => Math.abs(a - b) < eps
const R = 50

// Ahead of the player is up on the rotating radar, at any yaw (game forward = (sin yaw, cos yaw)).
for (const yaw of [0, 0.7, 2.1, -1.3, Math.PI]) {
  const r = worldToRadar(10, -5, yaw, 10 + Math.sin(yaw) * 20, -5 + Math.cos(yaw) * 20, 40, R, true)
  assert.ok(near(r.sx, 0), `ahead sx @${yaw}`)
  assert.ok(near(r.sy, -25), `ahead sy @${yaw}`)
  assert.equal(r.clamped, false)
}

// The 3D view's screen-right is (-cos yaw, sin yaw): that lands on the radar's right edge side.
for (const yaw of [0, 1.1, -2.4]) {
  const r = worldToRadar(0, 0, yaw, -Math.cos(yaw) * 10, Math.sin(yaw) * 10, 40, R, true)
  assert.ok(near(r.sx, 12.5), `right sx @${yaw}`)
  assert.ok(near(r.sy, 0), `right sy @${yaw}`)
}

// North-up: +Z is up, -X is right (same handedness as the 3D view at yaw 0).
const n = worldToRadar(0, 0, 0.9, 0, 10, 40, R, false)
assert.ok(near(n.sx, 0) && near(n.sy, -12.5))
const e = worldToRadar(0, 0, 0.9, -10, 0, 40, R, false)
assert.ok(near(e.sx, 12.5) && near(e.sy, 0))

// Rim clamp keeps far things on the circle and flags them.
const far = worldToRadar(0, 0, 0, 100, 100, 40, R, true)
assert.equal(far.clamped, true)
assert.ok(near(Math.hypot(far.sx, far.sy), R))

// Player at the centre.
const self = worldToRadar(3, 4, 1, 3, 4, 40, R, true)
assert.ok(near(self.sx, 0) && near(self.sy, 0) && !self.clamped)

// Bad range falls back instead of exploding.
const bad = worldToRadar(0, 0, 0, 1, 0, 0, R, true)
assert.ok(Number.isFinite(bad.sx) && Number.isFinite(bad.sy))

console.log('minimap tests passed')
