// Tests for arena-set.ts: where the paving lies, how damp the ground is, and that the props never trap anyone.
import assert from 'node:assert/strict'
import { COURT, COURT_FILE, PROP_GAP, arenaPools, arenaProps, courtAt, courtDiscs, courtMask, dampAt, maskHalf, meadowSolids, propCircles, toriiPosts } from './arena-set.ts'
import { ARENA, arenaGates } from './arena.ts'
import { CITY } from './base-plan.ts'
import { FIELD } from './bending-world.ts'
import { DUEL } from './duel.ts'
import { currentMap, mapList, useMap } from './maps.ts'
import { TRIAL } from './trial-field.ts'

const was = currentMap().id
for (const def of mapList()) {
  useMap(def.id)
  const c = def.court
  const discs = courtDiscs(def)
  const pools = arenaPools(def)
  if (c) {
    // 1. paved in the middle of each disc for the most part, open ground past the edge
    for (const d of discs) {
      let paved = 0
      let n = 0
      for (let x = -d.r; x <= d.r; x += 1.5) for (let z = -d.r; z <= d.r; z += 1.5) {
        if (Math.hypot(x, z) > d.r - c.fray) continue
        n++
        if (courtAt(c, discs, d.x + x, d.z + z) > 0.5) paved++
      }
      assert.ok(paved / n > 0.7, `${def.id}: ${Math.round((paved / n) * 100)}% paved`)
      assert.ok(courtAt(c, discs, d.x + d.r + c.fray * 2.1 + 0.1, d.z) === 0 || discs.length > 1 || !!c.way)
    }
    // 2. the mask says the same, and its border is open ground
    const size = 96
    const m = courtMask(c, discs, pools, size)
    assert.equal(m.length, size * size * 2)
    for (let i = 0; i < size; i++) for (const o of [i, (size - 1) * size + i, i * size, i * size + size - 1]) assert.ok(m[o * 2] === 0 && m[o * 2 + 1] === 0)
    const half = maskHalf(c, discs)
    const i = Math.floor(((discs[0].x + 3) / (2 * half) + 0.5) * size)
    const j = Math.floor((discs[0].z / (2 * half) + 0.5) * size)
    const x = ((i + 0.5) / size - 0.5) * 2 * half
    const z = ((j + 0.5) / size - 0.5) * 2 * half
    assert.equal(m[(j * size + i) * 2], Math.round(courtAt(c, discs, x, z) * 255))
    assert.ok(COURT_FILE[c.stone].length > 0 && COURT.size <= 1024)
    if (c.cities) assert.ok(discs.some((d) => d.r > CITY.wallR))
  }
  // 3. the ground is soaked in a pool and dry well away from it
  for (const p of pools) {
    assert.ok(dampAt(pools, p.x, p.z) > 0.99)
    assert.ok(dampAt([p], p.x + p.r * 1.6 + 1, p.z) === 0)
  }

  // 4. the props: the same every time; two of them touch or leave room to walk through
  const props = arenaProps(def)
  assert.deepEqual(arenaProps(def), props)
  if (!def.dressing) {
    assert.equal(props.length, 0)
    continue
  }
  const want = { shrine: 16, canyon: 8, columns: 6 }[def.dressing]
  assert.ok(props.length >= want, `${def.id}: ${props.length} props`)
  const solid = props.map(propCircles)
  for (let a = 0; a < solid.length; a++) {
    for (let b = a + 1; b < solid.length; b++) {
      for (const p of solid[a]) for (const q of solid[b]) {
        const gap = Math.hypot(p.x - q.x, p.z - q.z) - p.r - q.r
        assert.ok(gap <= 0 || gap >= PROP_GAP - 1e-9, `${def.id}: a ${gap.toFixed(2)} m gap`)
      }
    }
    // a wall has no holes: nobody slips into one
    for (let k = 1; k < solid[a].length; k++) assert.ok(Math.hypot(solid[a][k].x - solid[a][k - 1].x, solid[a][k].z - solid[a][k - 1].z) < solid[a][k].r * 1.5)
  }
  // 5. never where people fight, start or walk in
  for (const c2 of solid.flat()) {
    const d = Math.hypot(c2.x, c2.z) - c2.r
    if (def.dressing === 'canyon') assert.ok(d > FIELD + 1, 'the stacks stand past the end of the field')
    else assert.ok(d > DUEL.ring + 3)
    if (def.arena && def.dressing === 'columns') {
      for (const g of arenaGates(def.arena)) {
        const along = c2.x * g.ox + c2.z * g.oz
        const off = Math.abs(c2.x * g.oz - c2.z * g.ox)
        if (along > 0) assert.ok(off - c2.r > ARENA.lane, 'the lanes are open')
      }
    }
    if (def.dressing === 'shrine') for (const t of toriiPosts()) assert.ok(Math.hypot(c2.x - t.x, c2.z - t.z) - c2.r - t.r > PROP_GAP, 'the torii stand clear')
  }
}
// 6. the torii: two pillars each, a wide way between them; the outcrops: outside the rope
assert.equal(toriiPosts().length, TRIAL.torii.length * 2)
assert.ok(Math.hypot(toriiPosts()[0].x - toriiPosts()[1].x, toriiPosts()[0].z - toriiPosts()[1].z) > 4)
for (const r of meadowSolids()) assert.ok(Math.hypot(r.x, r.z) - r.r > TRIAL.rope.r + 4)
useMap(was)
console.log('arena-set.test.ts ok')
