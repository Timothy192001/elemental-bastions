import assert from 'node:assert/strict'
import { GUARD, dropGuard, makeGuard, parryWindowFor, resetGuard, resolveGuard, stepGuard, stepRoot, ROOT } from './guard.ts'

const near = (a: number, b: number, m = '') => assert.ok(Math.abs(a - b) < 1e-9, `${m} ${a} vs ${b}`)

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

// combat-depth 6: perfect vs normal; an early press is a block
{
  const g = makeGuard()
  stepGuard(g, true, DT)
  assert.equal(resolveGuard(g, 0, 1, 0, 1), 'parried')
  assert.ok(g.perfect, 'a hit right after the press is a perfect parry')
  const n = makeGuard()
  stepGuard(n, true, DT)
  for (let t = DT; t < 0.12; t += DT) stepGuard(n, true, DT)
  assert.equal(resolveGuard(n, 0, 1, 0, 1), 'parried')
  assert.ok(!n.perfect, '0.12 s after the press: normal parry')
  const e = makeGuard()
  for (let t = 0; t < 0.3; t += DT) stepGuard(e, true, DT)
  assert.equal(resolveGuard(e, 0, 1, 0, 1), 'blocked', 'pressing early is safe: a block')
}

// combat-depth 6: mashing shrinks the window to 0.04 s; a parry or 0.5 s of rest puts it back
{
  const g = makeGuard()
  stepGuard(g, true, DT)
  near(g.window, GUARD.parryWindow)
  for (let i = 1; i <= 6; i++) {
    stepGuard(g, false, DT)
    stepGuard(g, true, DT)
  }
  near(g.window, GUARD.minWindow)
  near(g.perfectLen, 0)
  for (let t = 0; t < GUARD.minWindow + DT; t += DT) stepGuard(g, true, DT)
  assert.equal(resolveGuard(g, 0, 1, 0, 1), 'blocked', 'a mashed window is tiny')
  stepGuard(g, false, DT)
  for (let t = 0; t < GUARD.mashGap + DT; t += DT) stepGuard(g, false, DT)
  stepGuard(g, true, DT)
  near(g.window, GUARD.parryWindow, 'rest resets')
  // one mash, then a parry resets it
  stepGuard(g, false, DT)
  stepGuard(g, true, DT)
  near(g.window, GUARD.parryWindow - GUARD.mashStep)
  assert.equal(resolveGuard(g, 0, 1, 0, 1), 'parried')
  stepGuard(g, false, DT)
  stepGuard(g, true, DT)
  near(g.window, GUARD.parryWindow - GUARD.mashStep, 'the press after the parry: mash count started again at 1')
  assert.equal(g.mash, 1)
  // Water's window is 0.03 s longer
  const w = makeGuard()
  stepGuard(w, true, DT, 0.03)
  near(w.window, GUARD.parryWindow + 0.03)
  near(parryWindowFor(0).perfect, GUARD.perfectWindow)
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

// combat-depth 15: Stone Root: 1 s held still roots you (blocks from behind); moving, letting go or a hit first resets
{
  const g = makeGuard()
  stepGuard(g, true, 0.016)
  for (let t = 0; t < 0.9; t += 0.1) stepRoot(g, 0, 0.1)
  assert.equal(g.rooted, false)
  assert.equal(resolveGuard(g, 0, 1, 0, -1), 'hit', 'from behind before the root: hit')
  assert.equal(g.stillT, 0, 'a hit starts the count again')
  for (let t = 0; t < 1.05; t += 0.1) stepRoot(g, 0, 0.1)
  assert.equal(g.rooted, true)
  g.parryT = 0
  assert.equal(resolveGuard(g, 0, 1, 0, -1), 'blocked', 'rooted: blocks from behind')
  stepRoot(g, 2, 0.1)
  assert.equal(g.rooted, false, 'moving ends it')
  for (let t = 0; t < 1.05; t += 0.1) stepRoot(g, 0, 0.1)
  assert.equal(g.rooted, true)
  stepGuard(g, false, 0.016)
  stepRoot(g, 0, 0.1)
  assert.equal(g.rooted, false, 'letting go ends it')
  assert.ok(ROOT.time === 1.0)
}

console.log('guard tests passed')
