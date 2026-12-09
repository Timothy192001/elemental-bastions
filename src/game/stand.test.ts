// Tests for stand.ts (MASTER_PLAN 9.2, Last Stand).
import assert from 'node:assert/strict'
import { STAND, aliveCap, bledOut, newStand, revived, reviveStep, spawnPlan, standLine, standStatus, standXp, stepStand, waveSize } from './stand.ts'

// wave sizes: the plan's numbers, scaled by skill, wave 10 is 100 at Samurai
assert.deepEqual(STAND.waves.map((_, i) => waveSize(i + 1)), [12, 18, 25, 32, 40, 50, 60, 72, 85, 100])
assert.equal(waveSize(10, 'recruit'), 70)
assert.equal(waveSize(10, 'shogun'), 125)
assert.equal(waveSize(99), 100, 'past the last wave stays at the last size')
for (let w = 2; w <= 10; w++) assert.ok(waveSize(w) > waveSize(w - 1), 'waves grow')
assert.equal(aliveCap(true), 60)
assert.equal(aliveCap(false), 95)

// the first break, then wave 1 starts with its full count
{
  const s = newStand(2)
  assert.equal(standStatus(s, true, 5), 'break')
  let t = stepStand(s, STAND.firstBreak - 0.5, 0)
  assert.equal(t.started, 0)
  t = stepStand(s, 1, 0)
  assert.equal(t.started, 1)
  assert.equal(s.phase, 'wave')
  assert.equal(s.toSpawn, 12)
  assert.equal(standStatus(s, true, 5), 'wave')
}

// the spawn plan never passes the alive cap or the wave's count, keeps the pace, and the camps take turns
{
  const s = newStand(2)
  stepStand(s, STAND.firstBreak + 0.1, 0)
  let alive = 0
  let total = 0
  const perCamp = [0, 0]
  const cap = 5
  for (let i = 0; i < 400; i++) {
    const got = spawnPlan(s, 0.05, alive, cap)
    const n = got[0] + got[1]
    perCamp[0] += got[0]
    perCamp[1] += got[1]
    alive += n
    total += n
    assert.ok(alive <= cap, 'never more alive than the cap')
    if (i % 7 === 0 && alive > 0) alive -= 1 // the heroes cut some down
  }
  assert.equal(total, 12, 'exactly the wave comes out')
  assert.equal(s.toSpawn, 0)
  assert.ok(Math.abs(perCamp[0] - perCamp[1]) <= 1, `camps share the wave (${perCamp})`)
}
{
  // pace: one enemy a camp per STAND.pace seconds
  const s = newStand(1)
  stepStand(s, STAND.firstBreak + 0.1, 0)
  let n = 0
  for (let t = 0; t < 2; t += 0.05) n += spawnPlan(s, 0.05, 0, 99)[0]
  assert.ok(n >= Math.floor(2 / STAND.pace) - 1 && n <= Math.ceil(2 / STAND.pace) + 1, `pace (${n} in 2 s)`)
  // a closed camp sends nothing
  const s2 = newStand(2)
  stepStand(s2, STAND.firstBreak + 0.1, 0)
  let a = 0
  for (let t = 0; t < 3; t += 0.05) a += spawnPlan(s2, 0.05, 0, 99, [false, true])[0]
  assert.equal(a, 0)
  // nothing comes out during a break
  const s3 = newStand(2)
  assert.deepEqual(spawnPlan(s3, 1, 0, 99), [0, 0])
}

// a wave ends only when all of it is out and none of it is standing; then a break; ten waves win
{
  const s = newStand(2)
  stepStand(s, STAND.firstBreak + 0.1, 0)
  assert.equal(stepStand(s, 0.1, 0).cleared, 0, 'not cleared while still to come out')
  s.toSpawn = 0
  assert.equal(stepStand(s, 0.1, 3).cleared, 0, 'not cleared while some stand')
  assert.equal(stepStand(s, 0.1, 0).cleared, 1)
  assert.equal(s.phase, 'break')
  assert.equal(s.breakLeft, STAND.break)
  assert.ok(standLine(s, 0).includes('Next wave in 20'))
  for (let w = 2; w <= 10; w++) {
    assert.equal(stepStand(s, STAND.break + 0.1, 0).started, w)
    assert.ok(standLine(s, 7).includes(`Wave ${w} of 10`))
    s.toSpawn = 0
    assert.equal(stepStand(s, 0.1, 0).cleared, w)
  }
  assert.equal(standStatus(s, true, 1), 'won')
  assert.ok(standLine(s, 0).includes('Every wave held'))
  assert.equal(stepStand(s, 100, 0).started, 0, 'no wave after the last')
}

// losing: the Heartstone breaks, or no hero stands
{
  const s = newStand(2)
  assert.equal(standStatus(s, false, 5), 'lost')
  assert.equal(standStatus(s, true, 0), 'lost')
}

// revive: 3 s with a teammate near; stepping away starts over; bleed-out at 30 s
{
  let p = 0
  for (let t = 0; t < 2.9; t += 0.1) p = reviveStep(p, true, 0.1)
  assert.ok(!revived(p))
  p = reviveStep(p, false, 0.1)
  assert.equal(p, 0)
  for (let t = 0; t < 3.05; t += 0.1) p = reviveStep(p, true, 0.1)
  assert.ok(revived(p))
  assert.ok(!bledOut(29.9))
  assert.ok(bledOut(30))
}

// the objective line counts what is left of the wave (on the field and still to come)
{
  const s = newStand(2)
  assert.ok(standLine(s, 0).startsWith('Hold the Heartstone. First wave in 12'))
  stepStand(s, STAND.firstBreak + 0.1, 0)
  s.toSpawn = 5
  assert.equal(standLine(s, 4), 'Wave 1 of 10 · 9 left')
}

// experience
assert.equal(standXp(0, 0, false), 0)
assert.equal(standXp(3, 10, false), 3 * 30 + 10 * 2)
assert.equal(standXp(10, 500, true), 10 * 30 + 100 * 2 + 150)

console.log('stand tests passed')
