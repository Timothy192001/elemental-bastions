import assert from 'node:assert/strict'
import { BALANCE, addBalance, canSafetyRoll, endBreak, healthK, hitBalance, isBroken, makeBalance, parryBalance, share, stepBalance } from './balance.ts'

const idle = { guarding: false, attacking: false, staggered: false, hpShare: 1 }
const near = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`)

// break at max, broken time per kind, reset to 50%
{
  const s = makeBalance('captain')
  assert.equal(s.max, 100)
  for (let i = 0; i < 8; i++) assert.equal(addBalance(s, 12), false)
  assert.equal(addBalance(s, 12), true, '9 Earth lights break a captain')
  assert.ok(isBroken(s) && s.broke)
  near(s.brokenT, 2.2)
  assert.equal(addBalance(s, 50), false, 'nothing lands while broken')
  for (let t = 0; t < 2.2 + 1e-9; t += 0.1) stepBalance(s, 0.1, idle)
  stepBalance(s, 0.1, idle)
  assert.ok(!isBroken(s))
  near(share(s), BALANCE.reset)
}
for (const [kind, t] of [['soldier', 1.4], ['warlord', 2.6], ['rival', 2.6]] as const) {
  const s = makeBalance(kind)
  addBalance(s, 9999)
  near(s.brokenT, t)
}
{
  const p = makeBalance('captain', true)
  addBalance(p, 999)
  near(p.brokenT, BALANCE.brokenPlayer)
  assert.equal(canSafetyRoll(p), false)
  stepBalance(p, 0.5, idle)
  assert.equal(canSafetyRoll(p), true, 'safety roll after 0.5 s')
  endBreak(p)
  assert.ok(!isBroken(p))
  near(share(p), 0.5)
}

// regen delay (enemies 0.9 s, the player 1.0 s), 16 a second, x2 guarding, x0 attacking / staggered
{
  const e = makeBalance('captain')
  addBalance(e, 50)
  stepBalance(e, 0.8, idle)
  near(e.value, 50)
  stepBalance(e, 0.2, idle)
  near(e.value, 50 - 16 * 0.2)
  const before = e.value
  stepBalance(e, 1, { ...idle, attacking: true })
  near(e.value, before)
  stepBalance(e, 1, { ...idle, staggered: true })
  near(e.value, before)
  stepBalance(e, 1, { ...idle, guarding: true })
  near(e.value, before - 32)
  const p = makeBalance('captain', true)
  addBalance(p, 50)
  stepBalance(p, 0.9, idle)
  near(p.value, 50)
}

// health table: 0.15 at 20% health
near(healthK(1), 1)
near(healthK(0.6), 0.66)
near(healthK(0.3), 0.33)
near(healthK(0.2), 0.15)
{
  const s = makeBalance('captain')
  addBalance(s, 50)
  stepBalance(s, 0.8, idle)
  stepBalance(s, 1, { ...idle, hpShare: 0.2 })
  near(s.value, 50 - 16 * 0.15)
}

// blocks take 60%; flurry stacking +25% per parry within 1.2 s
{
  const s = makeBalance('captain')
  addBalance(s, 10, 'block')
  near(s.value, 6)
  const a = makeBalance('captain')
  addBalance(a, 30, 'parry')
  near(a.value, 30)
  stepBalance(a, 0.5, idle)
  addBalance(a, 30, 'parry')
  near(a.value, 30 + 30 * 1.25)
  const b = makeBalance('rival')
  addBalance(b, 30, 'parry')
  stepBalance(b, 1.5, { ...idle, attacking: true })
  addBalance(b, 30, 'parry')
  near(b.value, 60, 1e-6)
}

// numbers per hit
near(hitBalance('earth', 10, 10), 12)
near(hitBalance('air', 20, 10), 14)
near(hitBalance('fire', 1, 10), 9 * BALANCE.scaleMin)
near(hitBalance('water', 999, 10), 9 * BALANCE.scaleMax)
assert.deepEqual(parryBalance(false, false), { attacker: 30, defender: 4 })
assert.deepEqual(parryBalance(true, true), { attacker: 70, defender: 0 })

console.log('balance ok')
