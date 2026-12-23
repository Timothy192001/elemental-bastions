import assert from 'node:assert/strict'
import './arena-set.test.ts' // the courts and props of every arena (kept out of package.json's long test line)
import { DUEL } from './duel.ts'
import { TRIAL, meadowRocks, nearTouches, ropeDrop, ropePosts, trialGround, trialLayout } from './trial-field.ts'

const l = trialLayout()
// the same every time
assert.deepEqual(trialLayout(), l)
const inner = l.craters.filter((c) => Math.hypot(c.x, c.z) < TRIAL.rope.r)
assert.equal(inner.length, TRIAL.craters.inner, 'shallow craters in the ring')
assert.ok(l.craters.length >= TRIAL.craters.inner + TRIAL.craters.outer - 2, 'most outer craters placed')
// the starting marks are clear and match the Duel's
for (const m of TRIAL.marks) {
  assert.ok(Math.abs(Math.abs(m.x) - DUEL.apart / 2) < 1e-9 && m.z === DUEL.start.z, 'marks are the Duel start')
  for (const c of l.craters) assert.ok(Math.hypot(c.x - m.x, c.z - m.z) >= TRIAL.markClear + c.r - 1e-9, 'no crater on a mark')
  for (const h of l.hollows) assert.ok(Math.hypot(h.x - m.x, h.z - m.z) >= TRIAL.markClear, 'no hollow on a mark')
}
// craters inside the ring are shallow and stay inside the Duel's ring; craters do not overlap
for (const c of inner) {
  assert.ok(c.depth <= 0.6, 'ring craters are shallow (wade, never trapped)')
  assert.ok(Math.hypot(c.x, c.z) + c.r < DUEL.ring, 'ring craters lie inside the soft ring')
}
for (let i = 0; i < l.craters.length; i++) for (let j = i + 1; j < l.craters.length; j++) {
  const a = l.craters[i], b = l.craters[j]
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= a.r + b.r, 'craters apart')
}
for (const c of l.craters) assert.ok(c.water > 0 && c.water < c.depth, 'water below the rim')
// the rope stands just outside the soft ring, the props outside the rope and off the touches
assert.ok(TRIAL.rope.r > DUEL.ring && TRIAL.rope.r < DUEL.ring + 3)
for (const p of l.props) {
  if (p.kind.startsWith('ruin')) continue
  assert.ok(Math.hypot(p.x, p.z) > TRIAL.rope.r + 3, `${p.kind} outside the rope`)
  assert.ok(!nearTouches(p.x, p.z, 0), `${p.kind} off the torii, braziers and houses`)
  assert.ok(Math.hypot(p.x, p.z) <= TRIAL.out + 1e-9, 'inside the field')
}
assert.ok(l.props.filter((p) => p.kind === 'fence').length >= TRIAL.fences - 2, 'fences placed')
assert.ok(l.props.filter((p) => p.kind.startsWith('snag')).length >= TRIAL.snags - 4, 'trees placed')
for (const h of TRIAL.ruins) assert.ok(Math.hypot(h.x, h.z) > TRIAL.rope.r + 10, 'houses well outside the ring')
// ground cuts: one per crater and hollow
assert.equal(trialGround(l).length, l.craters.length + l.hollows.length)
// the rope: posts round the ring, sagging between them
assert.equal(ropePosts().length, TRIAL.rope.posts)
for (const p of ropePosts()) assert.ok(Math.abs(Math.hypot(p.x, p.z) - TRIAL.rope.r) < 1e-9)
assert.equal(ropeDrop(0), TRIAL.rope.height)
assert.ok(ropeDrop(0.5) < ropeDrop(0.2) && ropeDrop(0.5) > 0.5)
// Trial 2's meadow: the outcrops stand far outside the fight, out of the pools, the same every time
const rocks = meadowRocks()
assert.equal(rocks.length, TRIAL.ruins.length * 3)
assert.deepEqual(meadowRocks(), rocks)
for (const r of rocks) {
  assert.ok(Math.hypot(r.x, r.z) - r.r > DUEL.ring + 6, 'an outcrop never stands in the ring')
  for (const c of l.craters) assert.ok(Math.hypot(c.x - r.x, c.z - r.z) > c.r, 'nor in a pool')
}
console.log('trial-field ok')
