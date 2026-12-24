// Stage 4's pure parts: the loadout two players swap, and the wire between the page's siege client and the server.
import assert from 'node:assert/strict'
import { addTroops, buildSiegeSquads, newRoster } from '../../army/roster/index.ts'
import { NET } from '../../../net/protocol.ts'
import { LOADOUT, WATCH, loadoutOf, readLoadout, rivalBase } from './loadout.ts'
import { swapSim } from './swap-sim.ts'
import { toClient, toServer } from './wire.ts'

const count = (squads: readonly (readonly { count: number }[])[]): number => squads.flat().reduce((n, s) => n + s.count, 0)
const rival = { name: 'Aki', faction: 'gale', trophies: 420 } as const

// a real army arrives as it was sent
let r = newRoster(200)
r = addTroops(r, { role: 'vanguard', tier: 2, count: 31 }).roster
r = addTroops(r, { role: 'ranged', tier: 1, count: 40 }).roster
r = addTroops(r, { role: 'breacher', tier: 3, count: 29 }).roster
r = addTroops(r, { role: 'shieldbearer', tier: 1, count: 20 }).roster
const mine = loadoutOf(buildSiegeSquads(r), { walls: 4, turrets: 3 }, 'sally')
assert.deepEqual(readLoadout(JSON.parse(JSON.stringify(mine))), mine)
const base = rivalBase(rival, 'ROOM', mine)
assert.equal(count(base.garrison.map((s) => s.troops)), 120)
assert.deepEqual([base.name, base.faction, base.trophies, base.wallLevel, base.turretLevel, base.stance], ['Aki', 'gale', 420, 4, 3, 'forward-sally'])
const who = { role: 'attack', ...rival, loadout: mine } as const
assert.ok(JSON.stringify(toServer({ t: 'hello', v: 1, token: 'x'.repeat(24) }, who)).length < NET.maxMessage, 'the biggest army fits into one message')

// a base without soldiers still has its watch, and nothing that is not an army becomes one
const empty = readLoadout(null)
assert.deepEqual(empty, { walls: 1, turrets: 1, stance: 'lockdown', squads: [] })
assert.deepEqual(rivalBase(rival, 'R', empty).garrison.map((s) => s.troops), WATCH.map((s) => [...s]))
for (const bad of [7, 'x', [], { squads: 'all' }, { squads: [null, 3, {}, [null, -1, 1.5, 41, 999, 1e9, 10, 'a', NaN]] }, { walls: '9', turrets: Infinity }]) {
  assert.deepEqual(readLoadout(bad), empty, JSON.stringify(bad))
}
const greedy = readLoadout({ walls: 99, turrets: -4, squads: Array.from({ length: 500 }, () => Array.from({ length: 50 }, () => 39)) })
assert.deepEqual([greedy.walls, greedy.turrets, greedy.squads.length], [10, 1, LOADOUT.squads])
for (const s of rivalBase(rival, 'R', greedy).garrison) assert.equal(count([s.troops]), LOADOUT.squadSize)

// the server gives each side the other's loadout, checked, and never its own
const sim = swapSim({ seed: 1, sides: { attack: { ...rival, loadout: mine }, defend: { ...rival, loadout: { walls: 77, squads: 3 } } } })
assert.deepEqual(sim.snapshot('defend'), { rival: mine })
assert.deepEqual(sim.snapshot('attack'), { rival: { ...empty, walls: 10 } })
assert.equal(sim.outcome(), null)

// the words of both sides
assert.deepEqual(toServer({ t: 'cmd', s: 3, c: { command: 'scatter' } }, who), { t: 'command', s: 3, c: { command: 'scatter' } })
assert.equal(toServer({ t: 'input', f: [] }, who), null)
assert.deepEqual(toClient({ t: 'ai', role: 'attack', why: 'no-show' }), { t: 'refused', why: 'ai' })
assert.deepEqual(toClient({ t: 'ack', s: 2, why: null }), { t: 'cmd', s: 2, ok: true, why: undefined })
assert.equal(toClient({ t: 'welcome', v: 1, role: 'defend', token: 'a', room: 'R', resumed: false, ack: 5 })?.t, 'welcome')
assert.equal(toClient({ t: 'new' } as never), null)

console.log('stage4: ok')
