import assert from 'node:assert/strict'
import { IDLE, makeIdle, stepIdle, glanceLead, type IdleInput } from './idle.ts'

// a fixed sequence of "random" numbers, so the tests are repeatable
function seq(seed = 1): () => number {
  let x = seed
  return () => {
    x = (x * 16807) % 2147483647
    return (x - 1) / 2147483646
  }
}
const dt = 1 / 60
const run = (st: ReturnType<typeof makeIdle>, secs: number, inp: IdleInput, rand: () => number, each?: () => void) => {
  for (let i = 0; i < Math.round(secs / dt); i++) {
    stepIdle(st, dt, inp, rand)
    each?.()
  }
}
const calmIn: IdleInput = { standing: true, busy: false, foeDist: Infinity }

// relaxes only after the calm spell, fully within a few seconds after that
{
  const r = seq(3)
  const st = makeIdle(r)
  run(st, IDLE.calmAfter - 0.5, calmIn, r)
  assert.ok(st.relax < 0.01, `still in the stance before ${IDLE.calmAfter} s (${st.relax})`)
  run(st, 4.5, calmIn, r)
  assert.ok(st.relax > 0.95, `relaxed a few seconds later (${st.relax})`)
}

// an enemy at 14 m: back in the stance within 0.3 s; an enemy at 16 m does not wake it
{
  const r = seq(5)
  const st = makeIdle(r)
  run(st, 14, calmIn, r)
  run(st, 1, { ...calmIn, foeDist: 16 }, r)
  assert.ok(st.relax > 0.9, 'an enemy past 15 m is ignored')
  run(st, 0.3, { ...calmIn, foeDist: 14 }, r)
  assert.ok(st.relax < 0.05, `snaps back into the stance fast (${st.relax})`)
  // and fighting restarts the calm clock
  run(st, 1, { ...calmIn, busy: true }, r)
  assert.equal(st.calm, 0)
}

// breathing goes all the way in and out, slower when relaxed
{
  const r = seq(7)
  const st = makeIdle(r)
  let lo = 1
  let hi = 0
  let ins = 0
  let prev = st.breath
  run(st, 6.4, { ...calmIn, busy: true }, r, () => {
    lo = Math.min(lo, st.breath)
    hi = Math.max(hi, st.breath)
    if (prev < 0.5 && st.breath >= 0.5) ins++
    prev = st.breath
  })
  assert.ok(lo < 0.02 && hi > 0.98, 'full breaths')
  assert.equal(ins, 2, 'two breaths in 6.4 s in the stance')
}

// the weight shifts from foot to foot every few seconds, smoothly and within the limit
{
  const r = seq(11)
  const st = makeIdle(r)
  let flips = 0
  let side = st.side
  let maxStep = 0
  let prev = st.shift
  let maxAbs = 0
  run(st, 30, { ...calmIn, busy: true }, r, () => {
    if (st.side !== side) flips++
    side = st.side
    maxStep = Math.max(maxStep, Math.abs(st.shift - prev))
    maxAbs = Math.max(maxAbs, Math.abs(st.shift))
    prev = st.shift
  })
  assert.ok(flips >= 30 / IDLE.shiftEvery[1] - 1 && flips <= 30 / IDLE.shiftEvery[0] + 1, `shifts every 3-6 s (${flips} in 30 s)`)
  assert.ok(maxAbs <= IDLE.shiftDist + 1e-9, 'never past the limit')
  assert.ok(maxStep < 0.003, `no jumps (${maxStep} m in one frame)`)
  // walking off: the hips come back to the middle
  run(st, 1, { ...calmIn, standing: false }, r)
  assert.ok(Math.abs(st.shift) < 0.001)
}

// glances: now and then while calm, never with an enemy near, cut short smoothly
{
  const r = seq(13)
  const st = makeIdle(r)
  let glances = 0
  let was = false
  let maxYaw = 0
  run(st, 60, calmIn, r, () => {
    const on = st.glanceT >= 0
    if (on && !was) glances++
    was = on
    maxYaw = Math.max(maxYaw, Math.abs(st.glanceYaw))
  })
  assert.ok(glances >= 4 && glances <= 12, `occasional glances (${glances} a minute)`)
  assert.ok(maxYaw <= IDLE.glanceYaw[1] + 1e-9 && maxYaw >= IDLE.glanceYaw[0] * 0.9)
  // with an enemy near nothing starts
  const st2 = makeIdle(seq(17))
  run(st2, 60, { ...calmIn, foeDist: 10 }, r, () => assert.equal(st2.glanceYaw, 0))
  // a glance in progress is cut short within ~0.3 s, without a jump
  const st3 = makeIdle(seq(19))
  while (!(st3.glanceT > IDLE.glanceEase + 0.05)) stepIdle(st3, dt, calmIn, r)
  let prev = st3.glanceYaw
  let maxStep = 0
  run(st3, 0.35, { ...calmIn, foeDist: 10 }, r, () => {
    maxStep = Math.max(maxStep, Math.abs(st3.glanceYaw - prev))
    prev = st3.glanceYaw
  })
  assert.ok(Math.abs(st3.glanceYaw) < 0.02, `head back (${st3.glanceYaw})`)
  assert.ok(maxStep < 0.12, 'no snap')
  // the eyes lead the head toward the glance, then back
  const st4 = makeIdle(seq(23))
  while (st4.glanceT < 0) stepIdle(st4, dt, calmIn, r)
  stepIdle(st4, dt, calmIn, r)
  assert.equal(Math.sign(glanceLead(st4)), Math.sign(st4.glanceToYaw))
}

// the drift is small
{
  const r = seq(29)
  const st = makeIdle(r)
  run(st, 20, calmIn, r, () => assert.ok(Math.abs(st.tipYaw) <= IDLE.drift && Math.abs(st.tipPitch) <= IDLE.drift))
}

console.log('idle tests passed')
