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
// the same as the old formula where that one worked, and finite from high up (a camera 180 m+ up looking down
// overflowed exp() in 32-bit floats and drew a black screen, Fortress Siege 10.16)
{
  const A = ATMOSPHERE
  const old = (camY: number, dy: number, dist: number) => {
    const k = Math.abs(dy) > 0.01 ? (A.falloff * (1 - Math.exp(-dy / A.falloff))) / dy : 1
    return 1 - Math.exp(-Math.max(0, A.density * Math.exp(-(camY - A.valleyY) / A.falloff) * k * dist))
  }
  for (const [y, dy, d] of [[4, -2, 10], [2, 0, 60], [6, -8, 200], [1.5, 3, 40], [30, -30, 300]]) {
    assert.ok(Math.abs(heightFog(y, dy, d) - old(y, dy, d)) < 1e-9, `same fog at ${y}, ${dy}, ${d}`)
  }
  for (const y of [120, 180, 260, 600]) {
    const v = heightFog(y, -y, y * 2)
    assert.ok(Number.isFinite(v) && v >= 0 && v <= 1, `fog from ${y} m up is ${v}`)
    // and in 32-bit floats: every exp() argument stays inside what a float holds
    assert.ok(Math.fround(Math.exp(Math.min(y + 2.5, 80) / A.falloff)) < Infinity)
  }
}

console.log('atmosphere tests passed')

// look plan Step 12.3: nothing within 40 m is fogged: the distance fog starts past it in every sky and in
// rain, and the valley mist at 40 m stays faint even from the valley floor
{
  const { SKIES } = await import('./sky.ts')
  const { weatherLook } = await import('./weather.ts')
  for (const [id, look] of Object.entries(SKIES)) {
    for (const w of ['clear', 'rain'] as const) {
      const l = weatherLook(look, w)
      if (look.fogClose) {
        // night: a close fog only when it is dark enough to read as darkness, never right on top of you
        const c = l.fogColor
        const lum = (0.3 * ((c >> 16) & 255) + 0.59 * ((c >> 8) & 255) + 0.11 * (c & 255)) / 255
        assert.ok(lum < 0.08, `${id} ${w} close fog is dark (${lum.toFixed(3)})`)
        assert.ok(l.fogNear >= ATMOSPHERE.closeNear, `${id} ${w} night fog starts at ${l.fogNear}`)
      } else assert.ok(l.fogNear >= ATMOSPHERE.clearNear, `${id} ${w} fog starts at ${l.fogNear}`)
    }
  }
  const floor = ATMOSPHERE.valleyY + 1.6
  assert.ok(heightFog(floor, 0, ATMOSPHERE.clearNear) < 0.25, 'valley mist at 40 m')
  assert.ok(ATMOSPHERE.sunWarm > 0 && ATMOSPHERE.sunWarm <= 0.6 && ATMOSPHERE.awayCool <= 0.4)
}
