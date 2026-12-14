import assert from 'node:assert/strict'
import { HIT_SWAY, hitKick, kickPeak, kickSway, makeSway, stepSway, swayResting } from './hit-sway.ts'

// a front hit bends the chest back to about the peak, then it rebounds a little past upright and settles
{
  const s = makeSway()
  kickSway(s, 'front')
  let low = 0
  let high = 0
  let lowAt = 0
  let headLowAt = 0
  let headLow = 0
  for (let i = 0; i < 120; i++) {
    stepSway(s, 1 / 60)
    if (s.pitch.t < low) {
      low = s.pitch.t
      lowAt = i
    }
    if (s.pitch.h < headLow) {
      headLow = s.pitch.h
      headLowAt = i
    }
    high = Math.max(high, s.pitch.t)
  }
  assert.ok(Math.abs(-low - HIT_SWAY.peak.pitch) < 0.02, `peak ${low}`)
  assert.ok(high > 0.01 && high < 0.3 * -low, `rebound ${high}`)
  // the head lags the chest and goes further (the whip)
  assert.ok(headLowAt > lowAt, `head at ${headLowAt} chest at ${lowAt}`)
  assert.ok(-headLow > -low)
  // at rest within two seconds
  for (let i = 0; i < 60; i++) stepSway(s, 1 / 60)
  assert.ok(swayResting(s))
}

// sides: a hit from the left pushes right and turns away; front and back push opposite ways
{
  const l = hitKick('left')
  const r = hitKick('right')
  assert.ok(l.roll > 0 && r.roll < 0 && l.twist < 0 && r.twist > 0)
  assert.ok(hitKick('front').pitch < 0 && hitKick('back').pitch > 0)
  // heavier hits bend further
  assert.ok(Math.abs(hitKick('front', HIT_SWAY.heavy).pitch) > Math.abs(hitKick('front').pitch))
}

// the same at 30 fps as at 120 fps (fixed inner steps)
{
  const a = makeSway()
  const b = makeSway()
  kickSway(a, 'right')
  kickSway(b, 'right')
  for (let i = 0; i < 15; i++) stepSway(a, 1 / 30)
  for (let i = 0; i < 60; i++) stepSway(b, 1 / 120)
  assert.ok(Math.abs(a.roll.t - b.roll.t) < 0.01)
}

assert.ok(kickPeak(10, 0.4) > 0 && kickPeak(10, 0.4) < 1)

console.log('hit-sway ok')
