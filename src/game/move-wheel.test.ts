import assert from 'node:assert/strict'
import { WHEEL, wheelAngle, wheelPick, wheelSpot, type WheelItem } from './move-wheel.ts'

const mk = (n: number, m: number): WheelItem[] => [
  ...Array.from({ length: n }, (_, i) => ({ key: `a${i}`, button: 'attack' as const, name: `A${i}`, on: i === 0 })),
  ...Array.from({ length: m }, (_, i) => ({ key: `s${i}`, button: 'skill' as const, name: `S${i}`, on: i === 0 })),
]
for (const [n, m] of [[5, 4], [8, 4], [1, 1]] as const) {
  const items = mk(n, m)
  // every item is picked by pushing straight at it, at any distance past the dead zone
  for (let i = 0; i < items.length; i++) {
    for (const r of [WHEEL.dead + 1, 80, 300]) {
      const s = wheelSpot(i, items, r)
      assert.equal(wheelPick(s.x, s.y, items), i, `${n}+${m}: item ${i} at r ${r}`)
    }
    // attack items over the top (y < 0), skill items underneath (y > 0)
    const s = wheelSpot(i, items, 100)
    if (items[i].button === 'attack') assert.ok(s.y < 0, 'attack on top')
    else assert.ok(s.y > 0, 'skill below')
  }
  // the dead zone picks nothing
  assert.equal(wheelPick(3, -4, items), -1)
  // the angles are all different
  const angs = items.map((_, i) => wheelAngle(i, items).toFixed(3))
  assert.equal(new Set(angs).size, items.length)
}
assert.equal(wheelPick(10, 10, []), -1)
console.log('move-wheel ok')
