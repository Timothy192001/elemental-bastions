import assert from 'node:assert/strict'
import { WHEEL, newPadWheel, stepPadWheel, wheelAngle, wheelPick, wheelSpot, type PadWheelIn, type WheelItem } from './move-wheel.ts'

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

// the controller (Tim 13 Dec): hold D-pad left, point a stick, let go = pick; a tap leaves it open
{
  const items = mk(5, 4)
  const idle: PadWheelIn = { hold: false, pressed: false, sx: 0, sy: 0, step: 0, confirm: false, cancel: false }
  const kinds = (e: { kind: string }[]) => e.map((x) => x.kind).join(',')
  // hold, point at item 3, let go: picked
  let s = newPadWheel()
  assert.equal(kinds(stepPadWheel(s, { ...idle, hold: true, pressed: true }, 0.016, items)), 'open')
  const at = wheelSpot(3, items, 1)
  assert.equal(kinds(stepPadWheel(s, { ...idle, hold: true, sx: at.x, sy: at.y }, 0.016, items)), 'hot')
  const ev = stepPadWheel(s, { ...idle, sx: at.x, sy: at.y }, 0.016, items)
  assert.deepEqual(ev[ev.length - 1], { kind: 'pick', i: 3 })
  assert.equal(s.open, false)
  // a small push points at nothing; a quick tap leaves it open
  s = newPadWheel()
  stepPadWheel(s, { ...idle, hold: true, pressed: true }, 0.016, items)
  assert.equal(kinds(stepPadWheel(s, { ...idle, sx: 0.2 }, 0.05, items)), 'tap')
  assert.ok(s.open && s.tap)
  // step round the ring: LB / RB
  stepPadWheel(s, { ...idle, step: 1 }, 0.016, items)
  assert.equal(s.hot, 0)
  stepPadWheel(s, { ...idle, step: -1 }, 0.016, items)
  assert.equal(s.hot, items.length - 1, 'wraps')
  stepPadWheel(s, { ...idle, step: 1 }, 0.016, items)
  assert.equal(s.hot, 0)
  // A picks the highlighted one
  const ev2 = stepPadWheel(s, { ...idle, confirm: true }, 0.016, items)
  assert.deepEqual(ev2[ev2.length - 1], { kind: 'pick', i: 0 })
  // held long with nothing pointed at: closes on letting go
  s = newPadWheel()
  stepPadWheel(s, { ...idle, hold: true, pressed: true }, 0.016, items)
  stepPadWheel(s, { ...idle, hold: true }, WHEEL.tapOpen + 0.1, items)
  assert.equal(kinds(stepPadWheel(s, idle, 0.016, items)), 'close')
  // tap-open: B or D-pad left again closes; A with nothing highlighted does nothing
  s = newPadWheel()
  stepPadWheel(s, { ...idle, hold: true, pressed: true }, 0.016, items)
  stepPadWheel(s, idle, 0.016, items)
  assert.equal(kinds(stepPadWheel(s, { ...idle, confirm: true }, 0.016, items)), '')
  assert.equal(kinds(stepPadWheel(s, { ...idle, hold: true, pressed: true }, 0.016, items)), 'close')
  // nothing to show: never opens
  s = newPadWheel()
  assert.equal(kinds(stepPadWheel(s, { ...idle, hold: true, pressed: true }, 0.016, [])), '')
}
console.log('move-wheel ok')
