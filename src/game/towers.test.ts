import assert from 'node:assert/strict'
import { ORDER, STAT } from './elements.ts'
import { LOB_GRAVITY, STARTER_DAMAGE, STARTER_SIDES, TOWERS, leadAim, lobVelocity, makeTower, splashShare, stepTower, towerDps, windupGlow } from './towers.ts'

const oldDps = STAT.towerDamage / STAT.towerPeriod

for (const id of ORDER) {
  const t = TOWERS[id]
  // same pressure as the old homing towers if every shot lands (they can now miss, so not more)
  assert.ok(Math.abs(towerDps(t) - oldDps) / oldDps < 0.1, `${id} dps ${towerDps(t).toFixed(1)} vs ${oldDps.toFixed(1)}`)
  assert.ok(t.windup >= 0.4 && t.windup < t.period, `${id} wind-up is a real warning`)
  // a warning you can act on: wind-up plus flight time at half range
  const flight = t.range / 2 / t.speed
  assert.ok(t.windup + flight >= 0.7, `${id} time to react ${(t.windup + flight).toFixed(2)}`)
  assert.ok(t.range >= STAT.towerRange - 0.01 && t.range <= STAT.towerRange + 2)
}
// the gate's pair of starter towers: a little more than the old single tower, never double
assert.ok(STARTER_SIDES.length * STARTER_DAMAGE >= 1 && STARTER_SIDES.length * STARTER_DAMAGE <= 1.3)
assert.equal(TOWERS.fire.shot, 'lob')
assert.equal(TOWERS.earth.shot, 'lob')
assert.equal(TOWERS.water.shot, 'bolt')
assert.equal(TOWERS.air.shot, 'bolt')

// the cycle: wind up, fire, cool down, and again; the whole cycle is `period`
{
  const t = TOWERS.fire
  const s = makeTower()
  const dt = 0.01
  const events: [string, number][] = []
  for (let i = 0; i < 500; i++) {
    const e = stepTower(s, t, dt, true)
    if (e) events.push([e, i * dt])
  }
  const starts = events.filter((e) => e[0] === 'start').map((e) => e[1])
  const fires = events.filter((e) => e[0] === 'fire').map((e) => e[1])
  assert.ok(starts.length >= 2 && fires.length >= 2)
  assert.ok(Math.abs(fires[0] - starts[0] - t.windup) < 0.03, 'fires after the wind-up')
  assert.ok(Math.abs(fires[1] - fires[0] - t.period) < 0.03, 'one shot per period')
  // losing the target during the wind-up cancels it
  const c = makeTower()
  for (let i = 0; i < 60 && c.phase !== 'windup'; i++) stepTower(c, t, dt, true)
  assert.equal(c.phase, 'windup')
  assert.equal(stepTower(c, t, dt, false), 'cancel')
  assert.equal(c.phase, 'idle')
  // no target: nothing happens
  const idle = makeTower()
  for (let i = 0; i < 300; i++) assert.equal(stepTower(idle, t, dt, false), null)
}

// the glow rises through the wind-up
{
  const t = TOWERS.earth
  const s = makeTower()
  assert.equal(windupGlow(s, t), 0)
  s.phase = 'windup'
  s.t = t.windup
  const early = windupGlow(s, t)
  s.t = t.windup * 0.5
  const mid = windupGlow(s, t)
  s.t = 0.25
  const late = windupGlow(s, t)
  assert.ok(early < mid && mid < late && late <= 1)
}

// aiming ahead: a still target is aimed at; a moving one is met where it will be
{
  assert.deepEqual(leadAim(0, 0, 10, 0, 0, 0, 20, 1), { x: 10, z: 0 })
  const a = leadAim(0, 0, 10, 0, 0, 4, 20, 1)
  const tShot = Math.hypot(a.x, a.z) / 20
  assert.ok(Math.abs(a.z - 4 * tShot) < 0.05, 'intercept')
  const half = leadAim(0, 0, 10, 0, 0, 4, 20, 0.5)
  assert.ok(half.z > 0 && half.z < a.z)
}

// a lob lands where it was aimed
{
  const v = lobVelocity(0, 3, 0, 12, 1, -5, 15)
  let x = 0
  let y = 3
  let z = 0
  let vy = v.vy
  const dt = 0.001
  for (let t = 0; t < v.time; t += dt) {
    x += v.vx * dt
    z += v.vz * dt
    vy -= LOB_GRAVITY * dt
    y += vy * dt
  }
  assert.ok(Math.hypot(x - 12, z + 5) < 0.1 && Math.abs(y - 1) < 0.1, `lands at ${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}`)
  assert.ok(v.vy > 0, 'arcs up first')
}

// splash: full in the middle, half at the edge, none outside
assert.equal(splashShare(0, 3), 1)
assert.equal(splashShare(3, 3), 0.5)
assert.equal(splashShare(3.1, 3), 0)

console.log('tower tests passed')
