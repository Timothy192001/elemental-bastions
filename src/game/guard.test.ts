import assert from 'node:assert/strict'
import { GUARD, dropGuard, makeGuard, resetGuard, resolveGuard, stepGuard } from './guard.ts'

const DT = 1 / 60

// Not holding: every hit lands.
{
  const g = makeGuard()
  stepGuard(g, false, DT)
  assert.equal(resolveGuard(g, 0, 1, 0, 1), 'hit', 'no guard, hit lands')
}

// Press then get hit at once: parry. Keep holding past the window: block.
{
  const g = makeGuard()
  stepGuard(g, true, DT)
  assert.equal(resolveGuard(g, 0, 1, 0, 3), 'parried', 'hit inside the window is parried')
  assert.ok(g.parried && !g.blocked, 'parry event set')
  for (let t = 0; t < GUARD.parryWindow + 0.05; t += DT) stepGuard(g, true, DT)
  assert.equal(resolveGuard(g, 0, 1, 0, 3), 'blocked', 'still holding after the window: block')
  assert.ok(g.blocked && !g.parried, 'block event set')
  stepGuard(g, true, DT)
  assert.ok(!g.blocked && !g.parried, 'events last one tick')
}

// Only from the front.
{
  const g = makeGuard()
  for (let i = 0; i < 30; i++) stepGuard(g, true, DT)
  assert.equal(resolveGuard(g, 0, 1, 0, -2), 'hit', 'a hit from behind gets through')
  assert.equal(resolveGuard(g, 0, 1, 2, 0), 'hit', 'a hit from the side (90°) gets through')
  const a = (60 * Math.PI) / 180
  assert.equal(resolveGuard(g, 0, 1, Math.sin(a), Math.cos(a)), 'blocked', '60° off centre is blocked')
  assert.equal(resolveGuard(g, 0, 1, 0, 0), 'hit', 'no direction (lava) cannot be blocked')
}

// Mashing does not keep the parry open.
{
  const g = makeGuard()
  stepGuard(g, true, DT) // opens a window
  stepGuard(g, false, DT)
  stepGuard(g, true, DT) // too soon: no new window
  for (let t = 0; t < GUARD.parryWindow; t += DT) stepGuard(g, true, DT)
  assert.equal(resolveGuard(g, 0, 1, 0, 1), 'blocked', 'a mashed re-press only blocks')

  stepGuard(g, false, DT)
  for (let t = 0; t < GUARD.parryRetry; t += DT) stepGuard(g, false, DT)
  stepGuard(g, true, DT)
  assert.equal(resolveGuard(g, 0, 1, 0, 1), 'parried', 'after a rest, a fresh press parries again')
}

// Holding the button from before does not count as a press.
{
  const g = makeGuard()
  for (let i = 0; i < 60; i++) stepGuard(g, true, DT)
  assert.equal(g.parryT, 0, 'holding does not keep reopening the window')
}

// Dropping the guard (stagger, dodge, swing).
{
  const g = makeGuard()
  stepGuard(g, true, DT)
  dropGuard(g)
  assert.equal(resolveGuard(g, 0, 1, 0, 1), 'hit', 'dropped guard takes the hit')
  stepGuard(g, true, DT)
  assert.equal(resolveGuard(g, 0, 1, 0, 1), 'blocked', 'still held after a drop: blocks again, no fresh parry')
}

{
  const g = makeGuard()
  stepGuard(g, true, DT)
  resetGuard(g)
  assert.deepEqual(g, makeGuard(), 'reset')
}

assert.ok(GUARD.blockDamage > 0 && GUARD.blockDamage < 0.5, 'block soaks most of a hit, not all')

console.log('guard tests passed')
