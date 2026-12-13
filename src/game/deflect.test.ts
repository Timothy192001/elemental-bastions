import assert from 'node:assert/strict'
import { DEFLECT, glanceDir, glanceLife, glanceScale, glanceSpeed } from './deflect.ts'

const near = (a: number, b: number, e = 1e-9) => Math.abs(a - b) < e

// a shot coming in dead straight (+z into a blocker facing -z) goes off to one side, a little back outward
{
  const g = glanceDir(0, 20, 0, -1, 1)
  assert.ok(near(Math.hypot(g.dx, g.dz), 1), 'unit')
  assert.ok(Math.abs(g.dx) > 0.8, `mostly sideways ${g.dx}`)
  assert.ok(g.dz < 0, 'turned back out off the guard, never through it')
  const h = glanceDir(0, 20, 0, -1, -1)
  assert.ok(Math.sign(h.dx) === -Math.sign(g.dx), 'the pick chooses the side')
}

// a shot striking the guard's right half slides off to the right: it keeps its sideways run
{
  // blocker at the origin facing -z, shot came in along +z and struck at x = +0.3 (normal leans to +x)
  const g = glanceDir(0, 20, 0.3, -1, -1)
  assert.ok(g.dx > 0, `off the side it struck ${g.dx}`)
  // a slanted shot keeps going the way it slanted, whatever the pick
  const s = glanceDir(8, 18, 0, -1, -1)
  assert.ok(s.dx > 0.8 && s.dz < 0)
}

// never back through the blocker
for (let a = 0; a < 360; a += 15) {
  const r = (a * Math.PI) / 180
  const vx = Math.sin(r) * 15
  const vz = Math.cos(r) * 15
  // the guard faces back toward where the shot came from, with some spread
  for (const lean of [-0.6, 0, 0.6]) {
    const nx = -Math.sin(r + lean)
    const nz = -Math.cos(r + lean)
    const g = glanceDir(vx, vz, nx, nz, 1)
    assert.ok(g.dx * nx + g.dz * nz > 0, `outward at ${a} ${lean}`)
  }
}

// dead-centre hit (no normal) still gives a direction
{
  const g = glanceDir(0, 10, 0, 0, 1)
  assert.ok(near(Math.hypot(g.dx, g.dz), 1) && g.dz <= 0)
}

// speed: kept share, a parry flicks harder, slows, capped
assert.ok(near(glanceSpeed(20, 0, false), 20 * DEFLECT.keep))
assert.ok(glanceSpeed(20, 0, true) > glanceSpeed(20, 0, false))
assert.ok(glanceSpeed(20, 0.4, false) < glanceSpeed(20, 0, false) * 0.5)
assert.equal(glanceSpeed(200, 0, true), DEFLECT.maxSpeed)

// size: holds then shrinks to the end share
assert.equal(glanceScale(0, 0.6), 1)
assert.ok(glanceScale(0.1, 0.6) > 0.9)
assert.ok(near(glanceScale(0.6, 0.6), DEFLECT.endScale))
assert.ok(near(glanceScale(5, 0.6), DEFLECT.endScale))
assert.ok(glanceLife(true) < glanceLife(false))

console.log('deflect tests passed')
