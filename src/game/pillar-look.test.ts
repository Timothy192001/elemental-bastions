import assert from 'node:assert/strict'
import { PILLAR } from './move.ts'
import { BEDS, PILLAR_LENGTH, PILLAR_LOOK, STONES, bedAt, collarUp, pillarHeight, pillarStands, pillarTop } from './pillar-look.ts'

// layers: one on the other without a gap, as long as the highest pillar with its root, never two of one stone together
assert.ok(Math.abs(PILLAR_LENGTH - PILLAR.height - PILLAR_LOOK.root) < 1e-9)
assert.ok(BEDS.length >= 10 && new Set(BEDS.map((b) => b.stone)).size === Object.keys(STONES).length)
BEDS.forEach((b, i) => {
  assert.ok(b.y1 > b.y0)
  if (i) {
    assert.equal(b.y0, BEDS[i - 1].y1)
    assert.notEqual(b.stone, BEDS[i - 1].stone)
    assert.ok(Math.abs(b.r - BEDS[i - 1].r) > 0.02, 'a ledge between them')
  }
})
assert.equal(bedAt(0), BEDS[0])
assert.equal(bedAt(99), BEDS[BEDS.length - 1])

// never higher than the rule, from wherever and however fast
for (let y = 0; y < 8; y += 0.5) for (const vy of [0, 5, 9, 30]) {
  const h = pillarHeight(y, vy, 12)
  assert.ok(h <= PILLAR.height && h >= PILLAR_LOOK.least, `${y} ${vy} ${h}`)
}
// it carries the feet up, and stays when they come down
let top = 0
for (let i = 0; i < 60; i++) {
  const feet = 1 + 9 * (i / 60) - 12 * (i / 60) ** 2
  const now = pillarTop(top, feet, 2.6, 1 / 60)
  assert.ok(now >= top && now <= 2.6)
  top = now
}
assert.equal(top, 2.6)

// up, standing, gone before the next one may come
assert.equal(pillarStands(0), 1)
assert.equal(pillarStands(PILLAR_LOOK.stand), 1)
assert.equal(pillarStands(PILLAR_LOOK.stand + PILLAR_LOOK.sink), 0)
assert.ok(PILLAR.height / PILLAR_LOOK.speed + PILLAR_LOOK.stand + PILLAR_LOOK.sink < PILLAR.cooldown, 'one at a time')
assert.equal(collarUp(0, 0), 0)
assert.ok(Math.abs(collarUp(1, 0) - 1) < 1e-9)
assert.equal(collarUp(9, PILLAR_LOOK.collarStay + PILLAR_LOOK.collarSink + 0.01), 0)
console.log('pillar-look tests passed')
