import assert from 'node:assert/strict'
import { ELEMENT_GAIT, elementGait, runShare } from './element-gait.ts'

const els = ['earth', 'fire', 'water', 'air'] as const

// the run's carriage fades in with speed
assert.equal(runShare(0), 0)
assert.equal(runShare(10), 1)
assert.ok(runShare(3) > 0 && runShare(3) < 1)

// standing still with no stand weight changes nothing
for (const el of els) {
  const p = elementGait(el, 0, 0, 0, 0)
  for (const v of Object.values(p)) assert.ok(Math.abs(v) < 1e-9, `${el} rest`)
}

// each element's character
const run = (el: (typeof els)[number], phase = 0) => elementGait(el, 6, phase, 0, 0)
assert.ok(run('fire').lean > run('earth').lean && run('earth').lean > run('water').lean && run('water').lean > run('air').lean, 'fire leans most, air least')
assert.ok(elementGait('earth', 0, 0, 0, 1).drop > elementGait('air', 0, 0, 0, 1).drop, 'earth sits lowest')
assert.ok(elementGait('air', 0, 0, 0, 1).drop < 0, 'air rides high')
const swayOf = (el: (typeof els)[number]) => Math.max(...[0, 0.25, 0.5, 0.75].map((p) => Math.abs(run(el, p).roll)))
assert.ok(els.every((el) => el === 'water' || swayOf('water') > swayOf(el)), 'water sways most')
const bounceOf = (el: (typeof els)[number]) => {
  const d = [0.125, 0.375].map((p) => run(el, p).drop)
  return Math.abs(d[0] - d[1])
}
assert.ok(els.every((el) => el === 'air' || bounceOf('air') > bounceOf(el)), 'air bounces most')

// nothing big: small adjustments on top of the clips
for (const el of els) {
  const g = ELEMENT_GAIT[el]
  assert.ok(Math.abs(g.runLean) < 0.35 && Math.abs(g.standDrop) < 0.06 && Math.abs(g.bounce) < 0.04 && g.sway < 0.1, `${el} small`)
  for (let p = 0; p < 1; p += 0.05) {
    const q = elementGait(el, 6, p, p * 7, 0.5)
    assert.ok(Math.abs(q.drop) < 0.09 && Math.abs(q.roll) < 0.12)
  }
}

console.log('element-gait ok')
