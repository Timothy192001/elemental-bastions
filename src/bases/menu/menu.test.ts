import assert from 'node:assert/strict'
import { FACTION_IDS } from '../core/index.ts'
import { newBasesSave, normalizeBasesSave } from '../factions/save/index.ts'
import { HUB_ORDER, hubMode } from '../../hub/modes.ts'
import { GAME_NAME, MANIFEST_SUGGESTION, menuActs, MODE_LINES, routeOf, saveLine, startNew, TAGLINE } from './index.ts'

// a new player: no Continue, and New game leads to the picker, then the base
const none = newBasesSave()
assert.deepEqual(menuActs(none), ['new', 'modes', 'settings'])
assert.deepEqual(routeOf('new', none), { to: 'picker' })
// (a Continue pressed on a save that has gone since)
assert.deepEqual(routeOf('continue', none), { to: 'picker' })
for (const f of FACTION_IDS) {
  const { save, route } = startNew(f)
  assert.deepEqual(route, { to: 'base', faction: f, fresh: true })
  assert.deepEqual(save, newBasesSave(f))
  assert.deepEqual(normalizeBasesSave(save), save)

  // a returning one: Continue comes first and goes straight in; New game asks before a base is lost
  assert.equal(menuActs(save)[0], 'continue')
  assert.deepEqual(routeOf('continue', save), { to: 'base', faction: f, fresh: false })
  assert.deepEqual(routeOf('new', save), { to: 'confirm' })
}
for (const s of [none, newBasesSave('tide')]) {
  assert.deepEqual(routeOf('modes', s), { to: 'modes' })
  assert.deepEqual(routeOf('settings', s), { to: 'settings' })
}

const rich = { ...newBasesSave('stone'), base: { level: 7 }, resources: { gold: 12500, essence: 80 } }
assert.equal(saveLine(rich), 'Stone · Base level 7 · 12,500 gold · 80 essence')

// the name, and no words that are not ours in anything shown here
assert.equal(GAME_NAME, 'Elemental Bases')
assert.equal(MANIFEST_SUGGESTION.name, GAME_NAME)
assert.ok(MANIFEST_SUGGESTION.short_name.length <= 12)
const lines = HUB_ORDER.map((m) => MODE_LINES[m] ?? hubMode(m).line)
for (const text of [TAGLINE, ...Object.values(MANIFEST_SUGGESTION), ...lines]) assert.ok(!/bend|avatar|kingdom|nation|bastion/i.test(text), text)

console.log('menu.test.ts ok')
