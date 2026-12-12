import assert from 'node:assert/strict'
import { CombatRunner, type CombatHost, type CombatUnit } from './combat-run.ts'

const unit = (id: number, faction: 'fire' | 'earth', x: number, z: number, player = false): CombatUnit => ({ id, faction, x, z, yaw: 0, alive: true, hp: 100, maxHp: 100, player, kind: 'captain', guarding: false, attacking: false, staggered: false })
let units = [unit(1, 'earth', 0, 0, true), unit(2, 'fire', 0, 3), unit(3, 'earth', 0, 2)]
let locked = -1
const calls: string[] = []
const host: CombatHost = {
  units: () => units,
  player: () => units.find((u) => u.player) ?? null,
  foe: (a, b) => a !== b,
  camYaw: () => 0,
  locked: () => locked,
  hurt: () => calls.push('hurt'),
  stagger: () => calls.push('stagger'),
  launch: () => calls.push('launch'),
  push: () => calls.push('push'),
  shake: () => calls.push('shake'),
  hitStop: () => calls.push('hitStop'),
  slowMo: () => calls.push('slowMo'),
  text: () => calls.push('text'),
  sfx: () => calls.push('sfx'),
  broken: (id, s) => calls.push(`broken ${id} ${s}`),
}
const r = new CombatRunner(host)
r.update(1 / 30)
assert.equal(r.target, 2, 'the foe in front, not the ally nearer')
assert.equal(r.events.at(-1)?.kind, 'target')
units = [units[0], { ...units[1], alive: false }, units[2]]
r.update(1 / 30)
assert.equal(r.target, -1)
assert.equal(r.events.at(-1)?.kind, 'untarget')
units = [units[0], unit(2, 'fire', 0, 3), unit(4, 'fire', 0, -20)]
locked = 4
r.update(1 / 30)
assert.equal(r.target, 4, 'a lock wins')
assert.equal(calls.length, 0, 'targeting alone never acts on the game')
r.clear()
assert.equal(r.events.length, 0)
assert.equal(r.target, -1)
// Step 5: balance through the runner
units = [unit(1, 'earth', 0, 0, true), unit(2, 'fire', 0, 3)]
const foe2 = units[1]
for (let i = 0; i < 8; i++) assert.equal(r.balanceHit(foe2, 1, 'earth', 10, 10, false), false)
assert.equal(r.balanceHit(foe2, 1, 'earth', 10, 10, false), true, '9 clean Earth lights break a captain')
assert.ok(r.isBroken(2))
assert.equal(calls.at(-1), 'broken 2 2.2')
assert.equal(r.events.at(-1)?.kind, 'broken')
for (let i = 0; i < 70; i++) r.update(1 / 30)
assert.ok(!r.isBroken(2))
assert.ok(Math.abs(r.balanceShare(2) - 0.5) < 0.05, 'bar back at half')
// a blocked light puts 60% on
r.clear()
r.balanceHit(foe2, 1, 'earth', 10, 10, true)
assert.ok(Math.abs(r.balanceShare(2) - 0.072) < 1e-6)
// parries: attacker +30, defender +4; the player's safety roll after 0.5 s of a break
r.clear()
r.balanceParry(units[0], foe2, false, false)
assert.ok(Math.abs(r.balanceShare(2) - 0.3) < 1e-6 && Math.abs(r.balanceShare(1) - 0.04) < 1e-6)
r.balanceAdd(units[0], 2, 999)
assert.ok(r.isBroken(1))
assert.equal(r.safetyRoll(1), false)
for (let i = 0; i < 16; i++) r.update(1 / 30)
assert.equal(r.safetyRoll(1), true)
assert.ok(!r.isBroken(1))
// dead fighters lose their bar
units = [units[0], { ...foe2, alive: false }]
r.update(1 / 30)
assert.equal(r.bal.has(2), false)
console.log('combat-run ok')
{
  // Step 6: bonus windows (riposte) and hit armour run out
  const r2 = new CombatRunner(host)
  r2.grantBonus(1, 'riposte', 0.8, 1.4, 20, true)
  for (let i = 0; i < 12; i++) r2.update(1 / 30)
  const b = r2.takeBonus(1)
  assert.ok(b && b.dmg === 1.4 && b.unblockable)
  assert.equal(r2.takeBonus(1), null, 'used once')
  r2.grantBonus(1, 'riposte', 0.8, 1.4, 20, true)
  for (let i = 0; i < 30; i++) r2.update(1 / 30)
  assert.equal(r2.takeBonus(1), null, 'gone after 0.8 s')
  r2.giveArmour(2, 0.6)
  assert.ok(r2.hasArmour(2))
  for (let i = 0; i < 20; i++) r2.update(1 / 30)
  assert.ok(!r2.hasArmour(2))
  console.log('combat-run bonus ok')
}
{
  // Step 8: shed pips (3, one back every 12 s), only out of hit-stun, not while broken
  const r3 = new CombatRunner(host)
  assert.equal(r3.shedPips(1), 3)
  assert.equal(r3.trySpendShed(1, false), false)
  assert.ok(r3.trySpendShed(1, true) && r3.trySpendShed(1, true) && r3.trySpendShed(1, true))
  assert.equal(r3.trySpendShed(1, true), false)
  for (let i = 0; i < 12 * 30 + 2; i++) r3.update(1 / 30)
  assert.equal(r3.shedPips(1), 1)
  r3.balanceAdd({ id: 1, kind: 'captain', player: true }, 2, 999)
  assert.equal(r3.trySpendShed(1, true), false, 'not while broken')
  console.log('combat-run shed ok')
}
