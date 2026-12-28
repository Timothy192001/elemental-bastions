// node --experimental-transform-types src/features/cast-effort/effort.test.ts
import assert from 'node:assert/strict'
import { makeCaptainState } from '../../game/captain.ts'
import { FaceClock, NO_CUE } from '../hero-facial-expressions/mood.ts'
import type { FeatureContext } from '../types.ts'
import plugin from './register.ts'

const original = FaceClock.prototype.step
const stop = plugin.mount!({} as FeatureContext) as () => void
try {
  for (const fps of [30, 60, 120]) {
    const dt = 1 / fps
    const active = new FaceClock(3), control = new FaceClock(3), other = new FaceClock(3)
    const s = makeCaptainState()
    s.foeDist = 2
    const idle = { ...s }
    for (let i = 0; i < fps; i++) {
      s.charging = i >= fps / 2
      active.step(dt, s)
      original.call(control, dt, s)
      other.step(dt, idle)
    }
    assert.ok(active.weights.press > 0.97 && other.weights.press < 0.61)
    assert.equal(active.weights.stretch, 0)
    s.charging = false
    s.castLead = 0.2
    for (let i = 0; i <= fps / 2; i++) {
      s.cast = i === 0 ? 'cast' : ''
      const w = active.step(dt, s)
      const base = original.call(control, dt, s)
      for (const key of ['lid', 'lower', 'pitch', 'yaw'] as const) assert.equal(w[key], base[key])
      if (i / fps < 0.15) assert.equal(w.stretch, 0)
      if (i === fps / 5 + Math.round(fps * 0.035)) {
        assert.ok(w.stretch > 0.54 && w.press < 0.1 && w.jaw < 0.32)
        const frozen = { ...w }
        assert.deepEqual(active.step(0, s), frozen)
      }
    }
    assert.deepEqual(active.weights, control.weights)
  }

  for (const interruption of ['hit', 'win', 'out']) {
    const a = new FaceClock(7), b = new FaceClock(7)
    const s = makeCaptainState()
    s.cast = 'cast'
    s.castLead = 0.35
    a.step(1/60, s)
    original.call(b, 1/60, s)
    s.cast = ''
    s.hits = interruption === 'hit' ? 1 : 0
    for (let i = 0; i < 48; i++) {
      s.alive = interruption !== 'out' || i > 1
      const cue = { ...NO_CUE, won: interruption === 'win' && i === 0 }
      assert.deepEqual(a.step(1/60, s, cue), original.call(b, 1/60, s, cue))
    }
  }
} finally {
  stop()
}
assert.equal(FaceClock.prototype.step, original)
console.log('Cast effort timing, eye channels, recovery, interruptions and cleanup passed.')
