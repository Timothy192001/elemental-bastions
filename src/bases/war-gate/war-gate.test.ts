// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/war-gate/war-gate.test.ts
import assert from 'node:assert/strict'
import {
  GateSession, STANCES, STANCE_IDS, attackReadiness, createWarGate, defenseReadiness, gateKey, matchPlan, trophyLine, waitText,
  type AttackStatus, type DefenseStatus, type GateStatus,
} from './index.ts'

const attack = (o: Partial<AttackStatus> = {}): AttackStatus =>
  ({ squadReady: 18, squadSize: 24, trophiesWin: 28, trophiesLose: 14, waitSeconds: 20, aiAfterSeconds: 45, ...o })
const defense = (o: Partial<DefenseStatus> = {}): DefenseStatus => ({ walls: 0.86, turretsReady: 5, turretsTotal: 6, ...o })
const status = (a: Partial<AttackStatus> = {}, d: Partial<DefenseStatus> = {}): GateStatus => ({ attack: attack(a), defense: defense(d) })

// attack readiness: only an empty squad blocks it
assert.deepEqual(attackReadiness(attack()), { level: 'good', title: 'Squad ready' })
assert.equal(attackReadiness(attack({ squadReady: 24 })).title, 'Full squad ready')
assert.equal(attackReadiness(attack({ squadReady: 12 })).level, 'good')
assert.equal(attackReadiness(attack({ squadReady: 11 })).level, 'low')
for (const squadReady of [0, -3, Number.NaN]) assert.equal(attackReadiness(attack({ squadReady })).level, 'blocked')

// defence readiness: names what is weak, never blocks
assert.deepEqual(defenseReadiness(defense()), { level: 'good', title: 'Base ready' })
assert.equal(defenseReadiness(defense({ walls: 0.5, turretsReady: 3 })).level, 'good')
assert.deepEqual(defenseReadiness(defense({ walls: 0.49 })), { level: 'low', title: 'Walls need repair' })
assert.deepEqual(defenseReadiness(defense({ turretsReady: 2 })), { level: 'low', title: 'Turrets need repair' })
assert.deepEqual(defenseReadiness(defense({ turretsReady: 0, turretsTotal: 0 })), { level: 'low', title: 'No turrets built' })
assert.deepEqual(defenseReadiness(defense({ walls: 0, turretsReady: 0 })), { level: 'low', title: 'Base exposed' })

// matchmaking: a rival if one is likely in time, else the AI siege
assert.equal(matchPlan(attack()).against, 'rival')
assert.equal(matchPlan(attack()).wait, 'About 20 s')
assert.equal(matchPlan(attack({ waitSeconds: 45 })).against, 'rival')
assert.deepEqual([matchPlan(attack({ waitSeconds: 46 })).against, matchPlan(attack({ waitSeconds: 46 })).wait], ['ai', 'Over 45 s'])
for (const o of [{ waitSeconds: null }, { waitSeconds: Number.NaN }, { aiAfterSeconds: 0 }]) {
  const p = matchPlan(attack(o))
  assert.equal(p.against, 'ai')
  assert.match(p.note, /at once/)
}
assert.deepEqual([0, 3, 22, 57, 58, 150].map(waitText), ['5 s', '5 s', '20 s', '55 s', '1 min', '3 min'])
assert.equal(trophyLine(attack()), '+28 / \u221214')
assert.equal(trophyLine(attack({ trophiesLose: 0 })), '+28 / 0')

// callbacks: one choice a visit, sent after the gate has closed
function visit(s: GateStatus, stance?: 'sally' | 'lockdown') {
  const log: string[] = []
  const session = new GateSession(s, {
    onChooseAttack: () => log.push('attack'),
    onChooseDefend: (st) => log.push(`defend ${st}`),
    onCancel: () => log.push('cancel'),
  }, stance, () => log.push('closed'))
  return { log, session }
}
let v = visit(status())
assert.ok(v.session.attack())
assert.equal(v.session.open, false)
assert.equal(v.session.attack() || v.session.defend() || v.session.cancel(), false)
assert.deepEqual(v.log, ['closed', 'attack'])

v = visit(status())
v.session.defend()
assert.deepEqual(v.log, ['closed', 'defend lockdown'])

v = visit(status({}, { walls: 0, turretsReady: 0 }))
v.session.stance = 'sally'
assert.ok(v.session.defend(), 'a ruined base can still be defended')
assert.deepEqual(v.log, ['closed', 'defend sally'])

v = visit(status())
v.session.cancel()
assert.deepEqual(v.log, ['closed', 'cancel'])

// no fighters: attack does nothing and the gate stays open, until fresh numbers allow it
v = visit(status({ squadReady: 0 }))
assert.equal(v.session.attack(), false)
assert.equal(v.session.open, true)
assert.deepEqual(v.log, [])
v.session.status = status({ squadReady: 1 })
assert.ok(v.session.attack())
assert.deepEqual(v.log, ['closed', 'attack'])

// handlers that take no arguments, and no onCancel, are fine
let plain = 0
new GateSession(status(), { onChooseAttack: () => {}, onChooseDefend: () => { plain++ } }).defend()
assert.ok(new GateSession(status(), { onChooseAttack: () => {}, onChooseDefend: () => {} }).cancel())
assert.equal(plain, 1)

// keys, stances, and the overlay's file loads without a page
assert.deepEqual(['Escape', 'ArrowLeft', 'ArrowRight', 'Enter', 'w'].map(gateKey), ['cancel', 'to-attack', 'to-defend', null, null])
assert.deepEqual(STANCE_IDS.map((s) => STANCES[s].name), ['Forward Sally', 'Lockdown Fort'])
assert.equal(typeof createWarGate, 'function')
console.log('war-gate.test.ts ok')
