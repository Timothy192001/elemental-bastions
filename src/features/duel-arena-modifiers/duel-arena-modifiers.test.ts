// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/duel-arena-modifiers/duel-arena-modifiers.test.ts
import assert from 'node:assert/strict'
import { makeRng } from '../../bases/core/index.ts'
import { COUNT } from '../../game/combo-count.ts'
import { MOVE, makeMoveState, stepMove, type MoveIntent } from '../../game/move.ts'
import { surfaceAt } from '../../game/terrain.ts'
import { readProgression } from '../../progression/store.ts'
import { onGround, sheetGeometry } from './ground.ts'
import { motesGeometry } from './motes.ts'
import {
  GUST, MODIFIERS, MOLTEN, MoltenFloor, PURSE, burnOf, burns, heat, lace, multiplier, payout, tidy, times, toggled, warning, windPush,
  type ModifierId,
} from './rules.ts'
import { KEY, choose, normalize, pay, pursesLeft, read } from './store.ts'

const ALL = MODIFIERS.map((m) => m.id)
const move = MOVE as unknown as Record<string, unknown>
const DT = 1 / 60

// ---- choosing
assert.deepEqual(tidy(['heavy-gravity', 'x', 'high-wind', 'high-wind']), ['high-wind', 'heavy-gravity'])
assert.deepEqual(tidy('high-wind'), [])
assert.deepEqual(toggled(toggled([], 'frost-slick'), 'high-wind'), ['high-wind', 'frost-slick'])
assert.deepEqual(toggled(['high-wind'], 'high-wind'), [])

// ---- coins
assert.equal(multiplier([]), 1)
assert.equal(multiplier(ALL), 2.25)
assert.equal(times(multiplier(['high-wind'])), '×1.25')
assert.deepEqual(payout([], true, 5, 100), { stake: 0, k: 1, coins: 0 }, 'a plain duel pays nothing here')
assert.equal(payout(['molten-floor'], true, 3, 0).coins, Math.round(10 * 1.5))
assert.equal(payout(['molten-floor'], true, 3, 60).coins, 15 + 30, 'what the match paid is multiplied too, and not paid twice')
assert.ok(payout(ALL, false, 5, 0).coins < payout(ALL, true, 1, 0).coins, 'losing on purpose is worth less than the shortest win')

// ---- the feet: each modifier does what it says, and every number comes back
const before = JSON.stringify(MOVE)
const still: MoveIntent = { wantX: 0, wantZ: 0, jump: false, dodge: false, faceX: 0, faceZ: 1 }
function feel(on: ModifierId[]) {
  const back = lace(on, move)
  const s = makeMoveState()
  let start = 0
  while (s.vz < 6.5 && start < 5) { stepMove(s, { ...still, wantZ: 7 }, DT); start += DT }
  let slide = 0
  for (let t = 0; t < 4; t += DT) { stepMove(s, still, DT); slide += s.vz * DT }
  const jump = (presses: number) => {
    const j = makeMoveState()
    let top = 0
    let flip = 0
    stepMove(j, { ...still, jump: true }, DT)
    let left = presses - 1
    for (let t = 0; t < 4; t += DT) {
      // (the next press as low as it gets: just before the feet would be down)
      const press: boolean = left > 0 && !j.grounded && j.vy < 0 && j.y < 0.35
      if (press) left--
      stepMove(j, { ...still, jump: press }, DT)
      top = Math.max(top, j.y)
      if (j.flipped) flip = t
      if (j.landed) return { top, air: t, sinceFlip: t - flip }
    }
    throw new Error('never came down')
  }
  const out = { start, slide, one: jump(1), three: jump(3) }
  back()
  return out
}
const plain = feel([])
const ice = feel(['frost-slick'])
const heavy = feel(['heavy-gravity'])
assert.ok(ice.start > plain.start * 1.4 && ice.start < 1.2, `ice: slower off the mark, not stuck (${plain.start} -> ${ice.start})`)
assert.ok(ice.slide > plain.slide * 1.8 && ice.slide < 5, `ice: slides on (${plain.slide} -> ${ice.slide})`)
assert.ok(heavy.one.top < plain.one.top * 0.8, `heavy: a lower jump (${plain.one.top} -> ${heavy.one.top})`)
assert.ok(heavy.one.air < plain.one.air)
assert.ok(heavy.three.sinceFlip >= Math.min(MOVE.flipTime, plain.three.sinceFlip) - 0.03, `heavy: the lowest flip is still round before the ground (${plain.three.sinceFlip} -> ${heavy.three.sinceFlip})`)
assert.equal(JSON.stringify(MOVE), before, 'every number is back')
const back = lace(ALL, move)
assert.notEqual(JSON.stringify(MOVE), before)
back()
back()
assert.equal(JSON.stringify(MOVE), before, 'all four at once, put back twice')
assert.throws(() => lace(['high-wind'], {}), 'a number that move.ts no longer has is found out')

// ---- wind
assert.equal(windPush(1, false, 0), 0, 'planted feet hold')
assert.ok(windPush(1, false, 6) > 0 && windPush(1, false, 6) < 1.5)
assert.ok(windPush(1, true, 0) > windPush(1, false, 6) * 2, 'most of it in the air')
assert.ok(windPush(0, true, 0) > 0 && windPush(9, true, 0) === GUST.air)

// ---- the molten floor
const dt = 0.05
const spots = { a: { x: 3, z: 11 }, b: { x: -3, z: 11 } }
const floor = new MoltenFloor(makeRng(5), (x) => x < 6)
const twin = new MoltenFloor(makeRng(5), (x) => x < 6)
let hot = 0
for (let t = 0; t < 120; t += dt) {
  floor.step(dt, spots.a, spots.b)
  twin.step(dt, spots.a, spots.b)
  const shown = floor.pools.filter((p) => p.t >= 0)
  for (const p of shown) {
    assert.ok(Math.hypot(p.x, p.z) + p.r <= MOLTEN.within + 1e-9 && p.x < 6)
    assert.ok(!burns(p.t) || p.t >= MOLTEN.warn, 'never burns unannounced')
    for (const q of shown) assert.ok(p === q || Math.hypot(p.x - q.x, p.z - q.z) >= p.r + q.r + MOLTEN.gap - 1e-9)
  }
  if (floor.under(spots.a.x, spots.a.z, 0)) {
    hot++
    assert.ok(!floor.under(spots.a.x, spots.a.z, 1), 'a jump clears it')
  }
}
assert.ok(floor.opened > 15 && hot > 20, `${floor.opened} opened, ${hot} ticks on it`)
assert.deepEqual(floor.pools, twin.pools, 'the same seed, the same floor')
floor.quiet()
assert.ok(floor.pools.every((p) => p.t < 0) && !floor.under(3, 11, 0))
assert.equal(warning(-1) + heat(-1), 0)
assert.ok(warning(MOLTEN.warn * 0.9) > 0.8 && heat(MOLTEN.warn * 0.9) === 0 && heat(MOLTEN.warn + 1) === 1)
assert.equal(heat(MOLTEN.warn + MOLTEN.hot + MOLTEN.cool), 0)
// time to step off after the warning, and nobody dies of the floor
assert.ok(MOLTEN.warn > 1.2 && (MOLTEN.r[1] + MOLTEN.beside) / 7 < MOLTEN.warn)
let hp = 100
for (let i = 0; i < 500; i++) hp -= burnOf(hp, 100, false)
assert.ok(Math.abs(hp - 100 * MOLTEN.spare) < 1e-6)
assert.ok(MOLTEN.foeTick > COUNT.window, 'the foe\'s burns never make a combo by themselves')
assert.ok(Math.abs(burnOf(100, 100, false, MOLTEN.foeTick) / MOLTEN.foeTick - burnOf(100, 100, false) / MOLTEN.tick) < 1e-9, 'and hurt as much in the end')
assert.ok(burnOf(100, 100, true) < burnOf(100, 100, false))

// ---- what is drawn
assert.ok(!onGround(['high-wind']) && onGround(['high-wind', 'frost-slick']))
const g = sheetGeometry()
const pos = g.getAttribute('position')
const idx = g.getIndex()!
for (let i = 0; i < idx.count; i += 3) {
  const [a, b, c] = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)]
  const mid = (get: (n: number) => number) => (get(a) + get(b) + get(c)) / 3
  const x = mid((n) => pos.getX(n)), z = mid((n) => pos.getZ(n)), y = mid((n) => pos.getY(n))
  assert.ok(Math.abs(y - surfaceAt(x, z) - 0.04) < 1e-3, 'the sheet lies on the drawn ground')
  const up = (pos.getZ(b) - pos.getZ(a)) * (pos.getX(c) - pos.getX(a)) - (pos.getX(b) - pos.getX(a)) * (pos.getZ(c) - pos.getZ(a))
  assert.ok(up > 0, 'and faces up')
}
assert.ok(idx.count / 3 < 1500)
for (const on of [...ALL.map((id) => [id]), ALL]) {
  const m = motesGeometry(on, 90, makeRng(3))
  for (const [name, a] of Object.entries(m.attributes)) for (const v of a.array as Float32Array) assert.ok(Number.isFinite(v), name)
  const size = m.getAttribute('aSize')
  for (let i = 0; i < 90; i++) assert.ok(size.getX(i) > 0, 'every mote is one')
}

// ---- what is kept
const kept = new Map<string, string>()
Object.assign(globalThis, { localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) } })
assert.deepEqual(normalize({ on: ['nope'], day: 4, paid: -3 }), { on: [], day: '', paid: 0 })
choose(['frost-slick', 'high-wind'])
assert.deepEqual(read().on, ['high-wind', 'frost-slick'])
const had = readProgression().coins
for (let i = 0; i < PURSE.perDay; i++) assert.equal(pay(read().on, true, 1, 0, 'mon')!.coins, 8)
assert.equal(readProgression().coins, had + 8 * PURSE.perDay)
assert.equal(pay(read().on, true, 1, 0, 'mon'), null, 'ten a day')
assert.equal(pursesLeft('mon'), 0)
assert.equal(pursesLeft('tue'), PURSE.perDay)
assert.ok(pay(read().on, true, 1, 0, 'tue') && pursesLeft('tue') === PURSE.perDay - 1)
assert.deepEqual(read().on, ['high-wind', 'frost-slick'], 'paying forgets no choice')
kept.set(KEY, '{broken')
assert.ok(Array.isArray(read().on))

console.log('duel-arena-modifiers: ok')
