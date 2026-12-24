// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/factions/picker/picker.test.ts
import assert from 'node:assert/strict'
import {
  FACTIONS, FACTION_INFO, FILL_TIME, PickSession, STATS, barAt, keyAct, lowerIn, resolveStats, strongIn,
} from './factions.ts'
import { FACTION_IDS } from '../../core/index.ts'
import { FACTION_STATS, STAT_IDS, STAT_TOTAL, statTotal } from '../stats/index.ts'
import { createFactionPicker, emblemSvg } from './index.ts'

// the table, in the order the bars are drawn
const row = (f: (typeof FACTIONS)[number]) => STATS.map(({ key }) => FACTION_STATS[f][key])
assert.deepEqual(row('stone'), [85, 95, 45, 70, 60, 65])
assert.deepEqual(row('gale'), [55, 45, 95, 50, 95, 80])
assert.deepEqual(row('tide'), [45, 70, 65, 95, 85, 60])
assert.deepEqual(row('flame'), [95, 65, 70, 60, 45, 85])
for (const f of FACTIONS) assert.equal(statTotal(FACTION_STATS[f]), STAT_TOTAL, f)

// a card for every faction and a bar for every stat; with nothing passed in, the picker shows the live table
assert.deepEqual([...FACTIONS].sort(), [...FACTION_IDS].sort())
assert.deepEqual(STATS.map((x) => x.key), STAT_IDS)
assert.deepEqual(resolveStats(), FACTION_STATS)

// strong and lower
const lists = (f: (typeof FACTIONS)[number]) => [strongIn(FACTION_STATS[f]), lowerIn(FACTION_STATS[f])]
assert.deepEqual(lists('stone'), [['Defense', 'Power'], ['Agility', 'Recovery / Strategy']])
assert.deepEqual(lists('tide'), [['Health', 'Recovery / Strategy'], ['Power', 'Endurance']])
assert.deepEqual(lists('flame'), [['Power', 'Endurance'], ['Recovery / Strategy', 'Health']])
assert.deepEqual(lists('gale'), [['Agility', 'Recovery / Strategy', 'Endurance'], ['Defense', 'Health', 'Power']])

// a host's numbers go over the defaults, and never change them
const t = resolveStats({ stone: { power: 130, agility: -4, health: Number.NaN, endurance: 71.6 } })
assert.deepEqual(t.stone, { power: 100, defense: 95, agility: 0, health: 70, recovery: 60, endurance: 72 })
assert.deepEqual(t.tide, { ...FACTION_STATS.tide })
assert.equal(FACTION_STATS.stone.power, 85)

// bars: start where they were, end on the number, never past it
for (let i = 0; i < STATS.length; i++) {
  assert.equal(barAt(20, 95, 0, i), 20)
  assert.equal(barAt(20, 95, FILL_TIME + 0.001, i), 95)
  let last = 20
  for (let s = 0; s <= 1; s += 0.02) {
    const v = barAt(20, 95, s, i)
    assert.ok(v >= last && v <= 95)
    last = v
  }
}

// keys
assert.deepEqual(keyAct('ArrowRight', 'gale', false), { select: 'stone' })
assert.deepEqual(keyAct('ArrowLeft', 'stone', false), { select: 'gale' })
assert.deepEqual(keyAct('3', 'stone', false), { select: 'flame' })
assert.equal(keyAct('Enter', 'stone', false), 'confirm')
assert.equal(keyAct('Escape', 'stone', false), null)
assert.equal(keyAct('Escape', 'stone', true), 'cancel')
assert.equal(keyAct('w', 'stone', true), null)

// one choice a visit
const s = new PickSession('stone')
s.selected = 'tide'
assert.equal(s.confirm(), 'tide')
assert.equal(s.confirm(), null)

for (const f of FACTIONS) {
  assert.ok(FACTION_INFO[f].lore.length <= 50)
  assert.match(FACTION_INFO[f].color, /^#[0-9a-f]{6}$/)
  assert.match(emblemSvg(f), /^<svg /)
}
assert.equal(new Set(FACTIONS.map((f) => FACTION_INFO[f].color)).size, 4)
assert.equal(typeof createFactionPicker, 'function')
console.log('picker.test.ts ok')
