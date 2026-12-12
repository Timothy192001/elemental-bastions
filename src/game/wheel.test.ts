import assert from 'node:assert/strict'
import { ORDER } from './elements.ts'
import { HARMONY_MOVES } from './harmonist.ts'
import { KIT_LISTS } from './kit.ts'
import { isCurrent, moveName, wheelMoves, wheelPick, wheelSpot } from './wheel.ts'

// every element: the attack list then the skill list, every move named
for (const el of ORDER) {
  const moves = wheelMoves(el, el, false)
  assert.equal(moves.length, KIT_LISTS.attack.length + KIT_LISTS.skill.length)
  assert.deepEqual(moves.map((m) => m.slot), [...KIT_LISTS.attack, ...KIT_LISTS.skill])
  for (const m of moves) assert.ok(m.name && m.name !== m.slot && !m.name.includes('undefined'), `${el} ${m.slot}: ${m.name}`)
  assert.equal(new Set(moves.map((m) => m.name)).size, moves.length, `${el}: two moves share a name`)
}
assert.equal(moveName('fire', 'sig', 'fire'), 'Flamethrower')
assert.equal(moveName('water', 'control', 'water'), 'Ice Prison')

// the Harmonist: its eight moves (each its own element) then its bastion's skills
const h = wheelMoves('fire', 'earth', true)
assert.equal(h.length, HARMONY_MOVES.length + KIT_LISTS.skill.length)
h.slice(0, HARMONY_MOVES.length).forEach((m, i) => {
  assert.equal(m.harmony, i)
  assert.equal(m.el, HARMONY_MOVES[i].el)
})
assert.ok(h.slice(HARMONY_MOVES.length).every((m) => m.button === 'skill' && m.el === 'earth'))

// which move a button holds
const fire = wheelMoves('fire', 'fire', false)
assert.ok(isCurrent(fire[2], 'sig', 'wall', 0, false))
assert.ok(!isCurrent(fire[0], 'sig', 'wall', 0, false))
assert.ok(isCurrent(fire[5], 'sig', 'wall', 0, false)) // skill list starts at 5 with the wall
assert.ok(isCurrent(h[3], 'tech1', 'wall', 3, true))

// picking: each item's own spot picks it, round an ellipse wider than tall; the middle picks nothing
for (const n of [4, 9, 12]) {
  for (let i = 0; i < n; i++) {
    const s = wheelSpot(i, n, 300, 140)
    assert.equal(wheelPick(s.x, s.y, n, 300, 140), i, `n ${n} item ${i}`)
    assert.equal(wheelPick(s.x * 2, s.y * 2, n, 300, 140), i, 'past the rim still counts')
  }
}
assert.equal(wheelPick(0, -140, 9, 300, 140), 0) // straight up: the first move
assert.equal(wheelPick(5, 5, 9, 300, 140), -1)
assert.equal(wheelPick(10, 10, 0, 300, 140), -1)
console.log('wheel ok')
