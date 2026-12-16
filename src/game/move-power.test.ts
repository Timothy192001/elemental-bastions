import assert from 'node:assert/strict'
import { BLAST_SIZE, POWER, blastAt, blastShake, powerCount, type PowerEl } from './move-power.ts'

const ELS: PowerEl[] = ['fire', 'water', 'earth', 'air']

// every element's moves are drawn bigger and with more particles than before (the old look was x1)
for (const el of ELS) {
  assert.ok(POWER[el].count >= 1.5, `${el} count`)
  assert.ok(POWER[el].size >= 1.25, `${el} size`)
  assert.equal(powerCount(el, 1000, 400), 400, 'capped')
  assert.ok(powerCount(el, 10) > 10)
}

// each blast grows, then is gone; nothing is drawn before it goes off
for (const el of ELS) {
  const a = blastAt(el, 1, 0.05)
  const b = blastAt(el, 1, 0.2)
  assert.ok(b.ringR > a.ringR, `${el} ring grows`)
  assert.ok(b.colH >= a.colH, `${el} column rises`)
  assert.ok(a.ringA > 0 && a.colA > 0, `${el} shows at once`)
  const end = blastAt(el, 1, 3)
  assert.equal(end.ringA, 0)
  assert.equal(end.colA, 0)
  assert.equal(end.flashA, 0)
  assert.ok(end.done, `${el} done`)
  assert.ok(!blastAt(el, 1, 0.1).done)
  assert.equal(blastAt(el, 1, -0.1).ringA, 0)
  // bigger blasts are bigger, but capped
  assert.ok(blastAt(el, 2, 0.3).ringR > blastAt(el, 1, 0.3).ringR)
  assert.equal(blastAt(el, 50, 0.3).ringR, blastAt(el, BLAST_SIZE.max, 0.3).ringR)
}

// distinct: fire and air shoot up (a pillar / a funnel, narrower at the top), water flares out (a crown), earth is
// low and wide and shakes hardest; air's ring is the widest and fastest, earth's the slowest; air spins
const c = (el: PowerEl) => POWER[el].blast
assert.ok(c('fire').column.flare < 1 && c('air').column.flare < 1)
assert.ok(c('water').column.flare > 2)
assert.ok(c('earth').column.h < c('water').column.h && c('earth').column.r > c('fire').column.r)
for (const el of ['fire', 'water', 'air'] as PowerEl[]) assert.ok(c('earth').shake > c(el).shake)
for (const el of ['fire', 'water', 'earth'] as PowerEl[]) {
  assert.ok(c('air').ring.r > c(el).ring.r)
  assert.ok(c('air').ring.time < c(el).ring.time)
  assert.ok(c('air').column.spin > c(el).column.spin * 3)
  assert.ok(c('earth').ring.time >= c(el === 'earth' ? 'fire' : el).ring.time)
}
assert.ok(c('fire').column.h > c('water').column.h)
assert.equal(c('earth').flash.r, 0, 'earth has no glowing flash')
assert.equal(c('air').flash.r, 0, 'air is unseen but for its wind')

// shake
assert.equal(blastShake('fire', 0.1), 0)
assert.ok(blastShake('earth', 1) > blastShake('air', 1))
assert.ok(blastShake('fire', 10) <= c('fire').shake * 1.6 + 1e-9)

console.log('move-power.test.ts ok')
