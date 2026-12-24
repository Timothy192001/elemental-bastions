import assert from 'node:assert/strict'
import { forge } from '../blacksmith/index.ts'
import { FACTION_IDS } from '../core/index.ts'
import { starterBaseLayout } from '../layout/index.ts'
import { TRAINING, cancelTraining, queueTraining, troopCount } from '../training/index.ts'
import { attackReadiness, defenseReadiness, matchPlan } from '../war-gate/index.ts'
import { BUILDING_IDS, benchOf, buildingOf, buildingPoints, campOf, createBaseHub, gateStatusOf, newHubState, settle, type HubState } from './index.ts'

// The walker's names and the layout's lead to the same screens; places without one lead nowhere.
for (const id of BUILDING_IDS) assert.equal(buildingOf(id), id)
assert.equal(buildingOf('training-ground'), 'army')
assert.equal(buildingOf('workshop'), 'blacksmith')
for (const none of ['marketplace', 'spawn-plaza', 'citadel', 'constructor', '']) assert.equal(buildingOf(none), null, none)

// Every base has a prompt for each building.
for (const f of FACTION_IDS) {
  const points = buildingPoints(starterBaseLayout(f, 3))
  assert.deepEqual([...new Set(points.map((p) => p.zoneId))].sort(), [...BUILDING_IDS].sort(), f)
  assert.ok(points.every((p) => p.label.length > 0))
}

// One purse for the camp and the forge.
const start = newHubState({ gold: 250, essence: 50 }, 1000)
const q = queueTraining(campOf(start, 'stone'), 'stone-guard', start.resources)
if (!q.ok) throw new Error(q.reason)
let s: HubState = { ...start, camps: { stone: q.ground }, resources: q.resources }
assert.equal(s.resources.gold, 205)
const first = benchOf(s, 'stone')
assert.equal(first.resources, s.resources)
assert.equal(first.level, 1)
assert.equal(forge(first, { action: 'raise', blueprint: 'no such', design: 'even' }), first)

// Time trains, in one step as in many; what was given is not changed; a clock set back does nothing.
const long = settle(s, 1000 + 18_000)
assert.equal(troopCount(campOf(long, 'stone'), 'stone-guard'), 1)
let many = s
for (let i = 1; i <= 18; i++) many = settle(many, 1000 + i * 1000)
assert.deepEqual(many, long)
assert.equal(troopCount(campOf(s, 'stone'), 'stone-guard'), 0)
assert.equal(campOf(settle(s, 0), 'stone').queue.length, 1)
assert.equal(campOf(settle(s, 0), 'stone').progress, 0)
// (an empty camp gains nothing to spend on a later order)
const idle = settle(start, 900_000)
assert.equal(idle.at, 900_000)
assert.equal(cancelTraining(campOf(s, 'stone'), 1, s.resources)?.resources.gold, 250)

// The War Gate: nobody to send at first, a full squad once the camp is full, and never a promise of trophies.
let g = gateStatusOf(start, 'tide')
assert.equal(attackReadiness(g.attack).level, 'blocked')
assert.equal(g.attack.squadSize, TRAINING.cap)
assert.equal(g.attack.trophiesWin, 0)
assert.equal(matchPlan(g.attack).against, 'ai')
assert.equal(defenseReadiness(g.defense).title, 'No turrets built')
s = { ...start, camps: { tide: { ...campOf(start, 'tide'), troops: { 'tide-guard': 4, 'tide-caller': 8 } } } }
g = gateStatusOf(s, 'tide')
assert.equal(g.attack.squadReady, 12)
assert.equal(attackReadiness(g.attack).title, 'Full squad ready')
assert.equal(attackReadiness(gateStatusOf(s, 'stone').attack).level, 'blocked', "another faction's soldiers do not count")

// No faction, or no such place: nothing opens (and no page is needed to say so).
const shut = createBaseHub({ faction: () => null, read: () => start, write: () => { throw new Error('nothing to write') } })
assert.equal(shut.open('army'), false)
assert.equal(createBaseHub({ faction: () => 'stone', read: () => start, write: () => {} }).open('marketplace'), false)
assert.equal(shut.isOpen, false)
shut.close()
shut.finishArena('win')
shut.destroy()

console.log('bases hub: ok')
