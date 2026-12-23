// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/game/cloth-swing.test.ts
import assert from 'node:assert/strict'
import { CLOTH, ClothSwing, hemRipple, splitWeights, swingShare } from './cloth-swing.ts'

// a run-up, a run and a stop along +z: it stays behind, streams back, swings on past, hangs still
for (const dt of [1 / 30, 1 / 60, 1 / 120]) {
  const c = new ClothSwing()
  let z = 0
  let v = 0
  const go = (seconds: number, to: number, each?: () => void): void => {
    for (let t = 0; t < seconds - 1e-9; t += dt) {
      v += Math.max(-30 * dt, Math.min(30 * dt, to - v))
      z += v * dt
      c.update(dt, 0, 1, z, 0, 0, -v * 0.35)
      each?.()
    }
  }
  go(0.2, 0)
  go(0.2, 6)
  assert.ok(c.skirt.z.x < -0.08, `behind at the start: ${c.skirt.z.x.toFixed(2)}`)
  go(1.5, 6)
  assert.ok(c.skirt.z.x < -0.03 && c.skirt.z.x > -0.16, `streaming: ${c.skirt.z.x.toFixed(2)}`)
  let on = 0
  let sash = 0
  go(0.6, 0, () => {
    on = Math.max(on, c.skirt.z.x)
    sash = Math.max(sash, c.sash.z.x)
  })
  assert.ok(on > 0.05 && sash > on, `it swings on at the stop: skirt ${on.toFixed(2)}, sash ${sash.toFixed(2)}`)
  go(3, 0)
  assert.ok(Math.abs(c.skirt.z.x) < 0.01 && Math.abs(c.sash.z.x) < 0.02, 'and hangs still')
  assert.ok(Math.abs(c.skirt.x.x) < 1e-6)
}
// late in a turn, open in a drop; put somewhere else it does not fly after itself; never past its length
{
  const c = new ClothSwing()
  let yaw = 0
  for (let i = 0; i < 12; i++) c.update(1 / 60, 0, 1, 0, (yaw += 0.1), 0, 0)
  assert.ok(c.late.x < -0.05)
  let y = 3
  for (let i = 0; i < 20; i++) c.update(1 / 60, 0, (y -= 0.08), 0, yaw, 0, 0)
  assert.ok(c.open.x > 0.05)
  c.update(1 / 60, 40, 1, 9, 0, 0, 0)
  assert.deepEqual([c.skirt.x.x, c.skirt.z.x, c.late.x, c.open.x], [0, 0, 0, 0])
  for (let i = 0; i < 400; i++) {
    c.update(1 / 60, 40 + (i % 2), 1, 9, i, 30, 30)
    for (const [s, most] of [[c.skirt.x, CLOTH.skirt.most], [c.sash.z, CLOTH.sash.most], [c.late, CLOTH.turnMost]] as const) assert.ok(Math.abs(s.x) <= most + 1e-9)
  }
}
// the shares: none at the hips, most at the hem; the weights always add up, on at most four bones, none lost
{
  assert.equal(swingShare(-0.1, 0.6, 0.6), 0)
  assert.ok(swingShare(0.3, 0.6, 0.6) < swingShare(0.6, 0.6, 0.6) && swingShare(0.6, 0.6, 0.6) <= 0.6)
  const twin = (b: number): number => (b === 1 || b === 2 || b === 3 ? b + 10 : -1)
  for (const w0 of [[1, 0, 0, 0], [0.6, 0.4, 0, 0], [0.5, 0.3, 0.2, 0], [0.4, 0.3, 0.2, 0.1]]) {
    const j = [1, 2, 3, 0]
    const w = [...w0]
    assert.ok(splitWeights(j, w, 0.5, twin))
    assert.ok(Math.abs(w.reduce((a, b) => a + b, 0) - 1) < 1e-9 && w.every((x) => x >= 0))
    assert.equal(new Set(j.filter((_, i) => w[i] > 0)).size, w.filter((x) => x > 0).length, 'no bone twice')
    const swings = w.reduce((n, x, i) => n + (j[i] > 10 ? x : 0), 0)
    assert.ok(swings > 0.3 && swings < 0.56, `${w0}: ${swings.toFixed(2)} of it swings`)
  }
  assert.ok(!splitWeights([5, 0, 0, 0], [1, 0, 0, 0], 0.5, twin), 'an arm keeps its sleeve')
}

// a wind runs round the hem in ripples: no part moves with the next, more of it in a gust, never a flap
{
  let apart = 0
  let most = 0
  for (let t = 0; t < 6; t += 1 / 60) {
    apart = Math.max(apart, Math.abs(hemRipple(t, 0, 5) - hemRipple(t, CLOTH.apart, 5)))
    most = Math.max(most, Math.abs(hemRipple(t, 1, 40)))
    assert.ok(Math.abs(hemRipple(t + 1 / 60, 1, 40) - hemRipple(t, 1, 40)) < 0.015, 'smooth from frame to frame')
  }
  assert.ok(apart > 0.03 && most <= CLOTH.rippleMost && most > hemRipple(0.2, 1, 1))
  assert.equal(Math.abs(hemRipple(1, 1, 0)), 0)
}
console.log('cloth-swing ok')
