import assert from 'node:assert/strict'
import { ACCESSORIES, DESIGN_ELS, GAUNTLETS, OUTFITS, armsOf, designKey, getDesign, isPlain, normalizeDesign, normalizeDesigns, plainDesign, setDesign, toggleExtra } from './character-design.ts'

let passed = 0
function test(name: string, fn: () => void): void {
  fn()
  passed++
  console.log(`ok ${name}`)
}

test('whatever is in storage, a design comes out sound', () => {
  for (const raw of [null, 3, 'x', [], {}, { outfit: 'toga', gauntlets: 7, extras: 'mask' }]) assert.deepEqual(normalizeDesign(raw), plainDesign())
  assert.deepEqual(normalizeDesign({ outfit: 'samurai', gauntlets: 'wraps', extras: ['sash', 'crown', 'mask', 'sash'] }), { outfit: 'samurai', gauntlets: 'wraps', extras: ['mask', 'sash'] })
  const all = normalizeDesigns({ fire: { outfit: 'battlegear' }, earth: 5 })
  assert.deepEqual(DESIGN_ELS.map((el) => all[el].outfit), ['robes', 'robes', 'battlegear', 'robes'])
})

test('a design survives being stored', () => {
  for (const o of OUTFITS) for (const g of GAUNTLETS) for (const a of ACCESSORIES) {
    const d = normalizeDesign({ outfit: o.id, gauntlets: g.id, extras: [a.id] })
    assert.deepEqual(normalizeDesign(JSON.parse(JSON.stringify(d))), d)
  }
})

test('the arms go with the outfit until you choose', () => {
  assert.equal(armsOf(plainDesign()), 'own')
  assert.equal(armsOf(normalizeDesign({ outfit: 'battlegear' })), 'bracers')
  assert.equal(armsOf(normalizeDesign({ outfit: 'samurai' })), 'kote')
  assert.equal(armsOf(normalizeDesign({ outfit: 'samurai', gauntlets: 'none' })), 'none')
})

test('accessories go on and off, whatever the order, and the plain look is the plain look', () => {
  let d = plainDesign()
  assert.ok(isPlain(d))
  d = toggleExtra(toggleExtra(d, 'sash'), 'mask')
  assert.deepEqual(d.extras, ['mask', 'sash'])
  assert.equal(designKey(d), designKey(toggleExtra(toggleExtra(plainDesign(), 'mask'), 'sash')))
  assert.ok(!isPlain(d))
  assert.ok(isPlain(toggleExtra(toggleExtra(d, 'sash'), 'mask')))
})

test('each element keeps its own', () => {
  setDesign('water', normalizeDesign({ outfit: 'samurai', extras: ['cloak'] }))
  assert.equal(getDesign('water').outfit, 'samurai')
  assert.ok(isPlain(getDesign('fire')))
})

console.log(`character-design: ${passed} passed`)
