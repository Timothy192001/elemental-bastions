import assert from 'node:assert/strict'
import { STYLE, styledSkill, wantsWall } from './fight-style.ts'
import { DIFFICULTY_NAMES, DIFFICULTY_ORDER, SKILL, isExpert } from './bot-skill.ts'
import { BEND_AI, styledTune } from './bending-ai.ts'
import type { ElementId } from './elements.ts'

const ELS: readonly ElementId[] = ['fire', 'water', 'earth', 'air']

// four levels, easy to master, each quicker and steadier than the one before
assert.deepEqual(DIFFICULTY_ORDER.map((d) => DIFFICULTY_NAMES[d]), ['Easy', 'Medium', 'Hard', 'Master'])
for (let i = 1; i < DIFFICULTY_ORDER.length; i++) {
  const [low, high] = [DIFFICULTY_ORDER[i - 1], DIFFICULTY_ORDER[i]]
  for (const el of ELS) {
    const [a, b] = [styledSkill(low, el), styledSkill(high, el)]
    assert.ok(b.react < a.react && b.bendThink < a.bendThink, `${high} ${el} is quicker than ${low}`)
    assert.ok(b.guardChance >= a.guardChance && b.dodgeChance >= a.dodgeChance && b.comboMax >= a.comboMax, `${high} ${el} defends itself better`)
  }
}
assert.deepEqual(DIFFICULTY_ORDER.filter(isExpert), ['shogun', 'master'])

// the styles: earth on its guard, water in the middle distance, fire on top of you, air out of the way
const by = (f: (el: ElementId) => number): ElementId[] => [...ELS].sort((a, b) => f(b) - f(a))
assert.equal(by((e) => STYLE[e].guard)[0], 'earth')
assert.equal(by((e) => STYLE[e].wall)[0], 'earth')
assert.equal(by((e) => STYLE[e].dodge)[0], 'air')
assert.equal(by((e) => STYLE[e].hop)[0], 'air')
assert.equal(by((e) => STYLE[e].gap)[3], 'fire', 'fire waits the least')
assert.equal(by((e) => STYLE[e].hold)[3], 'fire', 'fire stands the nearest')
assert.equal(by((e) => STYLE[e].hold)[0], 'water')
assert.ok(STYLE.fire.space[1] < STYLE.earth.space[1] && STYLE.earth.space[1] < STYLE.water.space[0])

// a style is no licence: nobody answers everything, no reaction is quicker for it, and the same one is handed out again
for (const d of DIFFICULTY_ORDER) {
  for (const el of ELS) {
    const s = styledSkill(d, el)
    assert.ok(s.guardChance <= 0.92 && s.dodgeChance <= 0.92 && s.flyChance <= 0.92)
    assert.equal(s.react, SKILL[d].react)
    assert.equal(s, styledSkill(d, el))
    const t = styledTune(BEND_AI[d], STYLE[el])
    assert.ok(t.read < 1 && t.answer < 1 && t.react[0] === BEND_AI[d].react[0] && t.open[0] > 0, `${d} ${el} in a duel`)
  }
}

// walls: earth gladly and early, fire only when it is hurt
assert.ok(wantsWall('earth', 0.8, 0.5) && !wantsWall('earth', 1, 0.5))
assert.ok(!wantsWall('fire', 0.8, 0.1) && wantsWall('fire', 0.3, 0.1))

console.log('fight-style: all good')
