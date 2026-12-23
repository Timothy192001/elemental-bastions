import assert from 'node:assert/strict'
import { COMBOS, COMBO_LAST } from './combo.ts'
import { ORDER } from './elements.ts'
import { STRIKE, arcRoll, markFade, markRadius, strikeMarks, strikeSize, trailAlpha, trailShows } from './strike-fx.ts'

// every blow of every element shows it: something in the air, and never too much of it
for (const el of ORDER) {
  COMBOS[el].forEach((h, step) => {
    const kick = h.limb === 'foot'
    const last = step === COMBO_LAST
    for (const second of [false, true]) {
      const marks = strikeMarks(el, kick, last, second)
      assert.ok(marks.length >= 3 && marks.length <= 6, `${el} ${step}: ${marks.length} marks`)
      assert.ok(marks.some((m) => m.kind === 'arc'), `${el} ${step}: an arc behind the strike`)
      for (const m of marks) {
        assert.ok(m.life >= 0.15 && m.life <= 0.6, 'gone before it hides the fight')
        assert.ok(m.to > m.from && m.to < 4.2, `${el} ${step} ${m.kind}: ${m.to} m`)
        assert.ok(m.alpha > 0.5 && m.alpha <= 1)
        assert.equal(markFade(m, 1), 0)
        assert.ok(markFade(m, 0) > 0.5, 'there on the frame it lands')
        assert.ok(markRadius(m, 0) === m.from && Math.abs(markRadius(m, 1) - m.to) < 1e-9)
      }
      assert.equal(strikeMarks(el, kick, last, second), marks, 'made once')
    }
    // the limb trails its element round the blow
    assert.ok(trailShows(h.hitAt, h.hitAt) && trailShows(h.hitAt - 0.05, h.hitAt))
    assert.ok(!trailShows(h.dur, h.hitAt) || h.dur - h.hitAt <= STRIKE.tail)
  })
}
// each has its own signs
const kinds = (el: (typeof ORDER)[number]): string[] => strikeMarks(el, false, false, false).map((m) => m.kind)
assert.ok(kinds('earth').includes('burst') && strikeMarks('earth', false, false, false).some((m) => m.plane === 'flat'), 'Earth: a shock over the ground')
assert.ok(kinds('water').includes('star') && kinds('water').includes('ring'), 'Water: spray and frost')
assert.ok(kinds('fire').includes('bolt'), 'Fire: lightning snaps off it')
assert.ok(kinds('air').includes('ring') && strikeMarks('air', false, false, false).some((m) => m.drift > 3), 'Air: a crescent that flies on')
// the second side turns its own part up: more frost, more lightning
for (const el of ORDER) {
  const a = strikeMarks(el, false, false, false)
  const b = strikeMarks(el, false, false, true)
  assert.ok(b[2].to > a[2].to * 1.3 && b[0].to === a[0].to, el)
}
// bigger for a kick, biggest for the finisher; the chain's arcs do not all lie the same way
assert.ok(1 < strikeSize(true, false) && strikeSize(true, false) < strikeSize(true, true))
assert.ok(new Set([0, 1, 2, 3, 4].map((s) => arcRoll(s, false))).size >= 4)
assert.equal(trailAlpha(0), 1)
assert.equal(trailAlpha(STRIKE.trailLife), 0)
// everybody about to land at once still fits
assert.ok(STRIKE.trails.high * 6 <= STRIKE.marks)
console.log('strike-fx ok')
