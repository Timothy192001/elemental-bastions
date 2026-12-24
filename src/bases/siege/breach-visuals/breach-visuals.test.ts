// The breach visuals' rules (look.ts, debris.ts). How they look is checked with lab/shots.cjs.
import assert from 'node:assert/strict'
import { makeRng } from '../../core/index.ts'
import { CLING, DebrisPool, FLY, FREE, REST, SINK, WHIRL, throwFor, type Throw } from './debris.ts'
import { BREACH_TIERS, LOOK, crackFor, makeLook, stepLook, styleOf, whirlOf, type BreachPart, type BreachStyle } from './look.ts'

const DT = 1 / 60
const STYLES: BreachStyle[] = ['stone', 'flame', 'tide', 'gale']
type Live = { -readonly [K in keyof BreachPart]: BreachPart[K] }
const part = (over: Partial<Live> = {}): Live => ({ id: 'a', kind: 'wall', box: { minX: -6, maxX: 6, minZ: 40, maxZ: 43 }, outX: 0, outZ: 1, maxHp: 100, hp: 100, state: 'intact', ...over })

// ---- cracks follow the health lost
assert.equal(crackFor(0), 0)
assert.ok(crackFor(0.01) >= LOOK.crackFrom, 'the first scratch shows')
assert.ok(Math.abs(crackFor(0.4) - LOOK.crackMarked) < 1e-9)
assert.equal(crackFor(1), 1)
for (let l = 0; l < 1; l += 0.05) assert.ok(crackFor(l + 0.05) > crackFor(l), 'they only run on')

// ---- a side wall is measured along z
const side = makeLook(part({ box: { minX: 37, maxX: 40, minZ: -40, maxZ: -26.7 }, outX: 1, outZ: 0 }), 3)
assert.ok(Math.abs(side.half - 6.65) < 1e-9 && side.thick === 3)

// ---- fire creeps, dies when it is out, and leaves its soot; the same at any frame rate
{
  const soot = [30, 120].map((hz) => {
    const p = part({ hp: 50, state: 'burning' }), l = makeLook(p, 0)
    for (let i = 0; i < hz; i++) stepLook(l, 1 / hz)
    assert.equal(l.heat, 1)
    const burnt = l.char
    p.state = 'cracked'
    for (let i = 0; i < hz * 2; i++) stepLook(l, 1 / hz)
    assert.equal(l.heat, 0)
    assert.equal(l.char, burnt)
    return burnt
  })
  assert.ok(Math.abs(soot[0] - soot[1]) < 1e-6 && soot[0] < 0.5)
}
// ---- frost closes over and melts away whole
{
  const p = part({ hp: 50, state: 'frozen' }), l = makeLook(p, 0)
  for (let t = 0; t < LOOK.freeze + 0.1; t += DT) stepLook(l, DT)
  assert.equal(l.frost, 1)
  p.state = 'cracked'
  for (let t = 0; t < LOOK.thaw + 0.1; t += DT) stepLook(l, DT)
  assert.equal(l.frost, 0)
}
// ---- which way it falls
assert.equal(styleOf('frozen', 'stone'), 'tide')
assert.equal(styleOf('burning', null), 'flame')
assert.equal(styleOf('burning', 'gale'), 'gale')
assert.equal(styleOf('cracked', null), 'stone')
// ---- the whirl tears a part out and is gone; nobody else's fall leaves one
{
  const l = makeLook(part({ hp: 0, state: 'breached' }), 0)
  l.fell = 0
  l.style = 'gale'
  for (let t = 0; t < 1; t += DT) stepLook(l, DT)
  assert.equal(whirlOf(l), 1)
  for (let t = 0; t < 2.2; t += DT) stepLook(l, DT)
  assert.equal(whirlOf(l), 0)
  l.fell = 0.5
  l.style = 'stone'
  assert.equal(whirlOf(l), 0)
}

// ---- every style's pieces fly, land on the ground and clear off; a heap stays
const out: Throw = { along: 0, up: 0, into: 0, spin: 0, wait: 0, whirl: false }
for (const style of STYLES) {
  const rnd = makeRng(3), pool = new DebrisPool(60, style === 'tide')
  const floor = 2
  const heap = pool.slot()
  pool.mode[heap] = REST
  pool.kept[heap] = 1
  pool.scale[heap] = 0
  for (let k = 0; k < 30; k++) {
    const i = pool.slot(), o = i * 3, u = (k / 29) * 2 - 1
    const t = throwFor(style, u, (k % 5) / 5, rnd, out)
    pool.at.set([u * 3, floor + (k % 5) * 1.4 + 0.1, 0], o)
    pool.v.set([t.along, t.up, t.into], o)
    pool.size.set([1, 1.4, 0.8], o)
    pool.mode[i] = t.whirl ? WHIRL : FLY
    pool.wait[i] = t.wait
    pool.floor[i] = floor
  }
  let top = 0
  for (let t = 0; t < 14; t += DT) {
    pool.step(DT, rnd)
    for (let i = 1; i < pool.used; i++) {
      if (pool.mode[i] === FREE) continue
      top = Math.max(top, pool.at[i * 3 + 1])
      assert.ok(Math.abs(pool.at[i * 3]) < 30 && Math.abs(pool.at[i * 3 + 2]) < 30, `${style}: a piece left the field`)
      if (pool.mode[i] === REST) assert.ok(pool.at[i * 3 + 1] >= floor, `${style}: a piece lies under the ground`)
    }
  }
  assert.ok(style !== 'gale' || top > floor + 8, 'the whirl lifts what it tears out')
  assert.equal(pool.count(FLY) + pool.count(WHIRL) + pool.count(SINK), 0)
  assert.equal(pool.count(REST), 1)
  assert.ok(pool.mode[heap] === REST && pool.scale[heap] === 1, `${style}: the heap stays`)
  assert.equal(pool.moving, 0)
  assert.equal(pool.used, 1)
}

// ---- crystals follow the frost, and break off with nothing else moving (a thawing part, finished off by something else)
{
  const rnd = makeRng(5), pool = new DebrisPool(8, true)
  const i = pool.slot()
  pool.mode[i] = CLING
  pool.part[i] = 4
  pool.size.set([1, 2, 1], i * 3)
  pool.cling(4, 0.5)
  assert.ok(pool.scale[i] > 0.7 && pool.clinging(4))
  pool.step(DT, rnd)
  assert.equal(pool.moving, 0)
  pool.letGo(4, 0, -2, rnd)
  pool.step(DT, rnd)
  assert.equal(pool.mode[i], FLY)
  assert.ok(pool.at[i * 3 + 1] > 0, 'it leaves the ground it stood on')
  for (let t = 0; t < 3; t += DT) pool.step(DT, rnd)
  // flat: its own up lies level
  const [x, , z] = pool.turn.slice(0, 3)
  assert.ok(Math.abs(Math.cos(x) * Math.cos(z)) < 0.05)
}

// ---- a full pool gives up loose pieces, never a heap
{
  const pool = new DebrisPool(4)
  for (let k = 0; k < 4; k++) {
    const i = pool.slot()
    pool.mode[i] = REST
    pool.kept[i] = k < 3 ? 1 : 0
  }
  assert.equal(pool.slot(), 3)
  pool.mode[3] = REST
  pool.kept[3] = 1
  assert.equal(pool.slot(), -1)
}

// ---- a lower quality never spends more, and 25 fallen parts' heaps leave room for loose pieces
for (const t of Object.values(BREACH_TIERS)) assert.ok(t.low <= t.medium && t.medium <= t.high)
assert.ok(25 * 2 * BREACH_TIERS.heap.high + 3 * BREACH_TIERS.loose.high < 440)

console.log('breach visuals ok')
