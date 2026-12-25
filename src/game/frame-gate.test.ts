import assert from 'node:assert/strict'
import { FrameGate } from './frame-gate.ts'

/** A screen of `hz` with jittery timestamps; a drawn frame costs `work` ms and swallows the calls it runs over. */
function run(hz: number, work: number, on = true, seconds = 4) {
  const g = new FrameGate()
  g.on = on
  const step = 1000 / hz
  const shown: number[] = []
  let calls = 0
  for (let k = 0; k * step < seconds * 1000; ) {
    const now = k * step + Math.sin(k * 7.3) * 0.4
    calls++
    const drawn = g.due(now)
    if (drawn && k * step > 1500) shown.push(now)
    k += drawn ? Math.max(1, Math.ceil(work / step)) : 1
  }
  const gaps = shown.slice(1).map((t, i) => t - shown[i])
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length
  return { fps: 1000 / mean, worst: Math.max(...gaps), best: Math.min(...gaps), every: g.every, calls, skipped: g.skipped }
}

// a fast screen: an even 60 (72 on 144 Hz)
for (const [hz, want] of [[120, 60], [144, 72], [240, 60]] as const) {
  const r = run(hz, 5)
  assert.ok(Math.abs(r.fps - want) < 1, `${hz} Hz: ${r.fps.toFixed(1)} a second`)
  assert.ok(r.worst - r.best < 2, `${hz} Hz: even frames (${r.best.toFixed(1)}..${r.worst.toFixed(1)} ms)`)
}
// ... also when each frame takes longer than one refresh of it
{
  const r = run(120, 12)
  assert.ok(Math.abs(r.fps - 60) < 1, `120 Hz, 12 ms a frame: ${r.fps.toFixed(1)}`)
}
// a phone too slow for 60 loses nothing to the gate
{
  const [with_, without] = [run(120, 23), run(120, 23, false)]
  assert.ok(Math.abs(with_.fps - without.fps) < 0.5, `${with_.fps} against ${without.fps}`)
}
// 60 and 90 Hz screens, and one held at 30 (low power mode), get every call
for (const hz of [30, 60, 90]) {
  const r = run(hz, 5)
  assert.equal(r.skipped, 0, `${hz} Hz`)
  assert.ok(Math.abs(r.fps - hz) < 1)
}
// off: nothing is ever skipped
assert.equal(run(120, 5, false).skipped, 0)

// a tab that comes back draws at once, and so does a clock that went backwards
{
  const g = new FrameGate()
  g.on = true
  let t = 0
  for (let i = 0; i < 200; i++) g.due((t += 1000 / 120))
  assert.equal(g.every, 2)
  assert.ok(g.due(t + 60_000))
  assert.ok(g.due(5))
}
console.log('frame-gate: ok')
