import assert from 'node:assert/strict'
import { PACE, learnRefresh, newPacer, paceFrame } from './frame-pace.ts'

// a seeded jitter
let seed = 7
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648)

// a 60 Hz screen whose timestamps jitter by up to +-1.2 ms
{
  const p = newPacer()
  const r = 1 / 60
  let realT = 0
  let gameT = 0
  const steps: number[] = []
  for (let i = 0; i < 600; i++) {
    const shown = (i + 1) * r
    const stamp = shown + (rnd() - 0.5) * 0.0024
    const raw = stamp - realT
    realT = stamp
    const d = paceFrame(p, raw)
    gameT += d
    if (i > PACE.window) steps.push(d)
  }
  assert.ok(Math.abs(p.refresh - r) < 0.0005, `learned 60 Hz: ${(1 / p.refresh).toFixed(1)}`)
  // raw steps jitter by up to 2.4 ms; paced ones stay within a few hundredths of a millisecond of the refresh
  const even = steps.filter((d) => Math.abs(d - r) < 0.0002).length
  assert.ok(even / steps.length > 0.97, `nearly every frame steps one refresh (${even}/${steps.length})`)
  assert.ok(Math.abs(gameT - realT) < r * 1.01, `the game clock keeps up with the real one (${(gameT - realT).toFixed(4)} s apart)`)
}

// dropped frames become exactly two refreshes
{
  const p = newPacer()
  const r = 1 / 60
  for (let i = 0; i < 40; i++) paceFrame(p, r + (rnd() - 0.5) * 0.002)
  const d = paceFrame(p, 2 * r + 0.0011)
  assert.ok(Math.abs(d - 2 * p.refresh) < 1e-9 && Math.abs(p.refresh - r) < 0.0005, `a dropped frame = two refreshes (${(d * 1000).toFixed(2)} ms)`)
}

// a long stall passes through raw and leaves no debt
{
  const p = newPacer()
  for (let i = 0; i < 40; i++) paceFrame(p, 1 / 60)
  assert.equal(paceFrame(p, 0.2), 0.2)
  assert.equal(p.debt, 0)
}

// 120 Hz and 90 Hz screens are learned too
for (const hz of [120, 90, 144]) {
  const p = newPacer()
  for (let i = 0; i < 60; i++) paceFrame(p, 1 / hz + (rnd() - 0.5) * 0.0008)
  assert.ok(Math.abs(1 / p.refresh - hz) < 3, `${hz} Hz learned as ${(1 / p.refresh).toFixed(1)}`)
}

// no steady rate (frame times all over the place): raw times pass through
{
  const p = newPacer()
  const out: number[] = []
  const raws: number[] = []
  for (let i = 0; i < 80; i++) {
    const raw = 0.008 + rnd() * 0.03
    raws.push(raw)
    out.push(paceFrame(p, raw))
  }
  const same = out.filter((d, i) => d === raws[i]).length
  assert.ok(same > 60, `mostly raw when there is no steady rate (${same}/80)`)
}

// a mostly dropped-frame stream (30 fps on a 60 Hz screen) still paces at its own steady step
{
  const p = newPacer()
  for (let i = 0; i < 60; i++) paceFrame(p, 1 / 30 + (rnd() - 0.5) * 0.002)
  const d = paceFrame(p, 1 / 30 + 0.0007)
  assert.ok(Math.abs(d - 1 / 30) < 0.0012, `30 fps paces to ~1/30 (${d.toFixed(4)})`)
}

assert.equal(learnRefresh([]), 0)
assert.equal(paceFrame(newPacer(), 0), 0)
console.log('frame-pace tests passed')
