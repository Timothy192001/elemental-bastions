// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/arena-gate/arena-gate.test.ts
import assert from 'node:assert/strict'
import { DEFAULT_DIFFICULTY, DIFFICULTY_NAMES } from '../../game/bot-skill.ts'
import { FACTION_IDS } from '../core/index.ts'
import {
  ARENA_DIFFICULTIES, ARENA_DIFFICULTY_NAMES, ARENA_MODES, ARENA_MODE_IDS, ArenaVisit,
  arenaConfig, arenaConfigProblem, arenaReward, createArenaGate, gateKey, pointsFor,
} from './index.ts'

assert.equal(typeof createArenaGate, 'function', 'the index loads without a page')

// modes: who fights whom
assert.deepEqual(Object.keys(ARENA_MODES).sort(), [...ARENA_MODE_IDS].sort())
for (const id of ARENA_MODE_IDS) assert.equal(ARENA_MODES[id].id, id)
const sides = ARENA_MODE_IDS.map((m) => { const c = arenaConfig(m, 'samurai', 'tide'); return [c.allies + 1, c.foes] })
assert.deepEqual(sides, [[1, 1], [2, 2], [3, 3], [1, 1]])

// the same levels, and the same words for them, as the game
assert.deepEqual(ARENA_DIFFICULTY_NAMES, DIFFICULTY_NAMES)
assert.deepEqual([...ARENA_DIFFICULTIES], Object.keys(DIFFICULTY_NAMES))

// Skill Points: harder pays more, bigger pays more, a win over a draw over a loss, always whole
assert.deepEqual(ARENA_DIFFICULTIES.map((d) => arenaReward('1v1', d).win), [10, 15, 20, 30])
assert.deepEqual(ARENA_DIFFICULTIES.map((d) => arenaReward('3v3', d).win), [24, 36, 48, 72])
assert.deepEqual(arenaReward('2v2', 'master'), { win: 48, draw: 24, loss: 12 })
const paid = ['1v1', '2v2', '3v3'] as const
paid.forEach((m, i) => ARENA_DIFFICULTIES.forEach((d, j) => {
  const r = arenaReward(m, d)
  assert.ok(Object.values(r).every(Number.isInteger), `${m} ${d} whole`)
  assert.ok(r.win > r.draw && r.draw > r.loss && r.loss > 0, `${m} ${d} order`)
  if (i) assert.ok(r.win > arenaReward(paid[i - 1], d).win, `${m} pays more than the size below`)
  if (j) assert.ok(r.win > arenaReward(m, ARENA_DIFFICULTIES[j - 1]).win, `${d} pays more than the level below`)
}))
for (const d of ARENA_DIFFICULTIES) assert.deepEqual(arenaReward('training', d), { win: 0, draw: 0, loss: 0 })

// validation: every config the doors make is good, also after a trip through JSON; others are told why not
for (const m of ARENA_MODE_IDS) for (const d of ARENA_DIFFICULTIES) for (const f of FACTION_IDS) {
  assert.equal(arenaConfigProblem(JSON.parse(JSON.stringify(arenaConfig(m, d, f)))), null)
}
const good = arenaConfig('2v2', 'shogun', 'flame')
assert.match(arenaConfigProblem(null) ?? '', /Not an arena config/)
assert.match(arenaConfigProblem({}) ?? '', /mode/)
assert.match(arenaConfigProblem({ ...good, mode: 'toString' }) ?? '', /mode/)
assert.match(arenaConfigProblem({ ...good, difficulty: 'Hard' }) ?? '', /difficulty/)
assert.match(arenaConfigProblem({ ...good, faction: 'fire' }) ?? '', /faction/)
assert.match(arenaConfigProblem({ ...good, foes: 1 }) ?? '', /fighters/)
assert.match(arenaConfigProblem({ ...good, reward: { ...good.reward, win: 9999 } }) ?? '', /reward/)
assert.match(arenaConfigProblem({ ...good, reward: null }) ?? '', /reward/)

// what a match pays comes from the table, whatever the config says
assert.equal(pointsFor(good, 'win'), 32)
assert.equal(pointsFor(good, 'loss'), 8)
assert.equal(pointsFor(good, 'left'), 0)
assert.equal(pointsFor({ ...good, reward: { win: 9999, draw: 0, loss: 0 } }, 'win'), 32)

// a visit: there and back, each step only in its turn
const v = new ArenaVisit()
assert.equal(v.difficulty, DEFAULT_DIFFICULTY)
assert.equal(v.launch(), null, 'no match from the base')
assert.equal(v.finish('win'), null, 'nothing to come back from')
assert.ok(v.open())
assert.ok(!v.open(), 'already at the doors')
assert.ok(v.leave())
assert.equal(v.place, 'base')
v.open()
v.mode = '3v3'
v.faction = 'gale'
const started = v.launch()
assert.deepEqual(started, arenaConfig('3v3', 'samurai', 'gale'))
assert.equal(v.launch(), null, 'one press, one match')
assert.ok(!v.open() && !v.leave(), 'the doors stay shut during a match')
v.mode = '1v1'
assert.deepEqual(v.finish('win'), { config: started, outcome: 'win', points: 36 })
assert.equal(v.place, 'base')
assert.equal(v.finish('win'), null, 'paid once')
assert.ok(v.open(), 'and in again')

// keys
assert.deepEqual(gateKey('ArrowRight', 'training', 'recruit'), { mode: '1v1' })
assert.deepEqual(gateKey('ArrowLeft', '1v1', 'recruit'), { mode: 'training' })
assert.deepEqual(gateKey('ArrowRight', '1v1', 'recruit', true), { difficulty: 'samurai' })
assert.deepEqual(gateKey('ArrowUp', '1v1', 'samurai'), { difficulty: 'shogun' })
assert.deepEqual(gateKey('ArrowDown', '1v1', 'recruit'), { difficulty: 'master' })
assert.deepEqual(gateKey('3', '1v1', 'recruit'), { mode: '3v3' })
assert.equal(gateKey('Enter', '1v1', 'recruit'), 'launch')
assert.equal(gateKey('Escape', '1v1', 'recruit'), 'leave')
assert.equal(gateKey('w', '1v1', 'recruit'), null)

console.log('bases arena gate: ok')
