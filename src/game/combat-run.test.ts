import assert from 'node:assert/strict'
import { CombatRunner, type CombatHost, type CombatUnit } from './combat-run.ts'

const unit = (id: number, faction: 'fire' | 'earth', x: number, z: number, player = false): CombatUnit => ({ id, faction, x, z, yaw: 0, alive: true, hp: 100, maxHp: 100, player })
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
assert.equal(calls.length, 0, 'the Step 3 shell never acts on the game')
r.clear()
assert.equal(r.events.length, 0)
assert.equal(r.target, -1)
console.log('combat-run ok')
