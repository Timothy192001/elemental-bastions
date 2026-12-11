import assert from 'node:assert/strict'
import { FLIPBOOK, SOFT, flipFrame, groundFade } from './fx.ts'

// Step 57: the ground fade is 0 at the ground, 1 well above it, and never under its minimum height
assert.equal(groundFade(0, 1), 0)
assert.equal(groundFade(-1, 1), 0)
assert.equal(groundFade(5, 1), 1)
assert.ok(groundFade(SOFT.minFade * 0.5, 0.01) > 0.4 && groundFade(SOFT.minFade * 0.5, 0.01) < 0.6)
assert.ok(groundFade(0.2, 2) < groundFade(0.2, 0.5), 'a big puff fades over more height')

// Step 58: flipbook frames stay in their own cells
const { smoke, flame, cells } = FLIPBOOK
assert.equal(flipFrame(0, 0.5), 0)
assert.equal(flipFrame(1, 0), smoke.first)
assert.equal(flipFrame(1, 1), smoke.first + smoke.frames - 1)
for (let t = 0; t <= 1.0001; t += 0.05) {
  const s = flipFrame(1, t)
  assert.ok(s >= smoke.first && s <= smoke.first + smoke.frames - 1)
  for (const off of [0, 0.3, 0.99]) {
    const f = flipFrame(2, t, off)
    assert.ok(f >= flame.first && f <= flame.first + flame.frames - 1, `flame ${t} ${off} ${f}`)
  }
}
assert.ok(flipFrame(1, 0.4) < flipFrame(1, 0.6), 'smoke billows forward')
assert.ok(flame.first + flame.frames <= cells * cells, 'the atlas holds every frame')
assert.ok(smoke.first + smoke.frames <= flame.first, 'smoke and flame do not share cells')

console.log('fx tests passed')
