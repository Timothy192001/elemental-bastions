import assert from 'node:assert/strict'
import { MAP_DEFS } from './map-defs.ts'
import { MENU_MODES, mapForMode, menuBack, menuModeName } from './menu-flow.ts'
import { MODES, modeOnMap } from './modes.ts'

const maps = MAP_DEFS.map((m) => m.id)
// every mode has a card, once
assert.deepEqual(MENU_MODES.map((m) => m.id).sort(), Object.keys(MODES).sort())
for (const m of MENU_MODES) assert.ok(m.line.length > 10 && m.line.length < 70, `${m.id} line fits a phone card`)
assert.equal(menuModeName('stand'), MODES.stand.name)

// each mode opens on a map that offers it, whatever was played last
for (const { id } of MENU_MODES) {
  for (const last of [undefined, ...maps, 'no-such-map']) {
    const map = mapForMode(id, last, maps)
    assert.ok(maps.includes(map), `${id} after ${last}: ${map}`)
    assert.ok(modeOnMap(id, map), `${id} cannot be played on ${map}`)
  }
}
// maps made for a mode win; otherwise the last map stays
assert.equal(mapForMode('stand', 'bastions', maps), 'ruined-plain')
assert.equal(mapForMode('assault', 'bastions', maps), 'hollow-citadel')
assert.equal(mapForMode('siege', 'ruined-plain', maps), 'bastions')
assert.equal(mapForMode('conquest', 'bastions', maps), 'bastions')

assert.equal(menuBack('setup'), 'bastion')
assert.equal(menuBack('bastion'), 'mode')
assert.equal(menuBack('mode'), null)
console.log('menu-flow ok')
