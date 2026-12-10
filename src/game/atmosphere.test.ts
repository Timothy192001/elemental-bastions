import assert from 'node:assert/strict'
import { ATMOSPHERE, heightFog } from './atmosphere.ts'
import { letterbox } from './cinematic.ts'

// height fog: more the further you look, thick in the valleys, thin on the hills
{
  const near = heightFog(4, -2, 10)
  const far = heightFog(4, -2, 100)
  assert.ok(far > near)
  // a camera down in a valley sees much more mist than one on a hill looking level
  const valley = heightFog(ATMOSPHERE.valleyY + 1, 0, 60)
  const hill = heightFog(6, 0, 60)
  // (lighter since the graphics pass: 0.022 → 0.012 fog per metre in the valley; 0.006 since 10 Dec, Tim: too foggy)
  assert.ok(valley > 0.15, `valley mist ${valley}`)
  assert.ok(hill < 0.1, `hill mist ${hill}`)
  // looking down into a valley adds mist compared with looking level from the same spot
  assert.ok(heightFog(3, -6, 60) > heightFog(3, 0, 60))
  // the player a few metres away on normal ground is barely touched
  assert.ok(heightFog(1.4 + 4, -3, 6) < 0.02)
  // never more than 1, never negative
  for (const [y, dy, d] of [[-10, 20, 500], [50, -60, 1], [0, 0, 0]]) {
    const f = heightFog(y, dy, d)
    assert.ok(f >= 0 && f <= 1)
  }
}
// letterbox bars to 2.39:1
{
  assert.equal(letterbox(844, 390), 18)
  assert.equal(letterbox(1280, 800), 132)
  assert.equal(letterbox(2390, 1000), 0)
  assert.equal(letterbox(2600, 1000), 0)
}
console.log('atmosphere tests passed')
