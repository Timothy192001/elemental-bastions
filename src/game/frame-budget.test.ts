import assert from 'node:assert/strict'
import { BUDGET, LOAD_SHED, budgetSpent, budgetStep, crowdShare, frameStats, newBudget, resetBudget, restBudget, shareFor, shed, stepBudget, thin, type Budget } from './frame-budget.ts'

/** A made-up phone: ms its processor needs, ms its graphics need at full size, the screen's refresh. */
interface Phone {
  cpu: number
  gpu: number
  hz?: number
}
/** Runs `seconds` of it; every frame ends on a refresh, as on a real screen. */
function run(b: Budget, seconds: number, phone: (t: number) => Phone, each?: (t: number, dt: number) => void): { changes: number; late: number; frames: number } {
  const out = { changes: 0, late: 0, frames: 0 }
  for (let t = 0; t < seconds; ) {
    const p = phone(t)
    const s = budgetStep(b)
    const gpu = p.gpu * (0.25 + 0.75 * s.res * s.res) * (s.shadowEvery > 1 ? 0.93 : 1)
    const tick = 1000 / (p.hz ?? 60)
    const dt = (Math.ceil(Math.max(p.cpu, gpu) / tick - 1e-6) * tick) / 1000
    if (stepBudget(b, dt)) out.changes++
    if (dt > 0.02) out.late++
    out.frames++
    t += dt
    each?.(t, dt)
  }
  return out
}

// a phone that keeps up gives nothing up
{
  const b = newBudget('medium')
  assert.equal(run(b, 60, () => ({ cpu: 8, gpu: 12 })).changes, 0)
  assert.ok(b.share > 0.999 && b.step === 0)
}

// one that is short of pixels comes down to where it runs at 60, and stays there without see-sawing
{
  const b = newBudget('medium')
  run(b, 8, () => ({ cpu: 8, gpu: 22 }))
  assert.ok(b.step > 0 && b.capped === 0, `step ${b.step}`)
  const r = run(b, 240, () => ({ cpu: 8, gpu: 22 }))
  assert.ok(r.changes <= 12, `${r.changes} changes in four minutes`)
  assert.ok(r.late / r.frames < 0.06, `${((100 * r.late) / r.frames).toFixed(1)}% late`)
}

// back at full size once the heavy part is over
{
  const b = newBudget('medium')
  run(b, 10, () => ({ cpu: 8, gpu: 22 }))
  run(b, 60, () => ({ cpu: 8, gpu: 10 }))
  assert.equal(b.step, 0)
}

// Low Power Mode (30 a second whatever is drawn), and a processor that is the slow part: the pixels come back, all the
// particles too, for giving them up bought nothing
for (const phone of [{ cpu: 5, gpu: 8, hz: 30 }, { cpu: 30, gpu: 9 }]) {
  const b = newBudget('medium')
  run(b, 12, () => phone)
  assert.equal(b.step, 0, JSON.stringify(phone))
  assert.ok(b.capped > 0 && budgetSpent(b))
  run(b, 8, () => phone)
  assert.equal(b.step, 0)
  assert.ok(b.share > 0.98)
  // and over ten minutes it asks again only now and then
  assert.ok(run(b, 600, () => phone).changes < 80)
}

// a slam's few heavy frames: particles go within a tenth of a second or two, the picture's size does not
{
  const b = newBudget('medium')
  run(b, 5, () => ({ cpu: 8, gpu: 12 }))
  let least = 1
  const r = run(b, 0.45, () => ({ cpu: 8, gpu: 40 }), () => (least = Math.min(least, b.share)))
  assert.equal(r.changes, 0)
  assert.ok(least < 0.7, `share ${least}`)
  run(b, 5, () => ({ cpu: 8, gpu: 12 }))
  assert.ok(b.share > 0.95)
}

// a single stall (a file, a notification) is not a slow phone
{
  const b = newBudget('medium')
  stepBudget(b, 0.9)
  assert.equal(run(b, 10, () => ({ cpu: 8, gpu: 12 })).changes, 0)
  assert.equal(stepBudget(b, 0), false)
  assert.equal(stepBudget(b, NaN), false)
}

// the ladder only ever gives up, a little at a time, and the picture never gets coarse enough to look like another game
for (const [tier, list] of Object.entries(BUDGET.steps)) {
  assert.deepEqual(list[0], { res: 1, shadowEvery: 1 }, tier)
  for (let i = 1; i < list.length; i++) {
    assert.ok(list[i].res <= list[i - 1].res && list[i].shadowEvery >= list[i - 1].shadowEvery)
    assert.ok(list[i - 1].res - list[i].res <= 0.151)
  }
}
assert.ok(1.5 * Math.min(...BUDGET.steps.medium.map((s) => s.res)) >= 1, 'Medium never goes under one pixel a point')

// a new match keeps what the phone needs, another tier begins at its own top
{
  const b = newBudget('medium')
  run(b, 8, () => ({ cpu: 8, gpu: 24 }))
  const was = b.step
  b.share = 0.5
  restBudget(b)
  assert.equal(b.step, was)
  assert.equal(b.share, 1)
  resetBudget(b, 'low')
  assert.equal(b.step, 0)
  assert.equal(b.tier, 'low')
}

// shares: monotone, all at an easy pace, never under the least
assert.equal(shareFor(BUDGET.goal, BUDGET.goal), 1)
assert.ok(Math.abs(shareFor(1, BUDGET.goal) - BUDGET.least) < 1e-9)
assert.equal(crowdShare(0), 1)
assert.ok(Math.abs(crowdShare(1e6) - BUDGET.crowd.least) < 1e-9)

// thinning is even: of any run of n about share * n are made, and with everything allowed all of them
for (const share of [1, 0.85, 0.5, 0.4]) {
  shed(share)
  let owed = 0
  let made = 0
  for (let i = 1; i <= 200; i++) {
    const t = thin(owed)
    owed = t.owed
    if (t.make) made++
    assert.ok(Math.abs(made - share * i) <= 1.001, `${made} of ${i} at ${share}`)
  }
  assert.ok(LOAD_SHED.grow >= 1 && LOAD_SHED.grow < 1.25)
  // what a burst covers goes down with it
  assert.ok(share * LOAD_SHED.grow ** 2 <= 1.0001)
}
shed(1)
assert.deepEqual([LOAD_SHED.grow, LOAD_SHED.cover], [1, 1])

const st = frameStats([...Array(98).fill(1 / 60), 0.04, 0.05])
assert.equal(st.frames, 100)
assert.equal(st.p50, 16.67)
assert.equal(st.worst, 50)
assert.deepEqual([st.late, st.veryLate], [0.02, 0.02])
assert.equal(frameStats([]).fps, 0)

console.log('frame budget tests passed')
