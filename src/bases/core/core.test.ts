import assert from 'node:assert/strict'
import { ELEMENTS, ORDER } from '../../game/elements.ts'
import {
  FACTION_COLORS,
  FACTION_IDS,
  FACTION_NAMES,
  clamp,
  makeRng,
  toElement,
  toFaction,
} from './index.ts'

// Faction <-> element, both ways, for all four.
assert.equal(FACTION_IDS.length, 4)
assert.equal(new Set(FACTION_IDS).size, 4)
for (const f of FACTION_IDS) assert.equal(toFaction(toElement(f)), f, `${f} comes back`)
for (const e of ORDER) assert.equal(toElement(toFaction(e)), e, `${e} comes back`)
assert.deepEqual(FACTION_IDS.map(toElement), ORDER, 'same order as the game')
assert.equal(toElement('stone'), 'earth')
assert.equal(toElement('tide'), 'water')
assert.equal(toElement('flame'), 'fire')
assert.equal(toElement('gale'), 'air')

// Names and colours.
assert.deepEqual(FACTION_NAMES, { stone: 'Stone', tide: 'Tide', flame: 'Flame', gale: 'Gale' })
for (const f of FACTION_IDS) {
  const e = ELEMENTS[toElement(f)]
  assert.deepEqual(FACTION_COLORS[f], { main: e.armor, dark: e.armorDark, accent: e.accent }, `${f} colours match the game`)
}

// clamp
assert.equal(clamp(-5, 0, 100), 0)
assert.equal(clamp(140, 0, 100), 100)
assert.equal(clamp(42, 0, 100), 42)

// Seeded random numbers: repeatable, different per seed, in range and evenly spread.
const take = (seed: number, n: number): number[] => {
  const r = makeRng(seed)
  return Array.from({ length: n }, () => r())
}
assert.deepEqual(take(7, 20), take(7, 20))
assert.notEqual(take(7, 1)[0], take(8, 1)[0])
const many = take(1, 10000)
assert.ok(many.every((v) => v >= 0 && v < 1))
const mean = many.reduce((a, b) => a + b, 0) / many.length
assert.ok(Math.abs(mean - 0.5) < 0.02, `mean ${mean}`)

console.log('bases core: ok')
