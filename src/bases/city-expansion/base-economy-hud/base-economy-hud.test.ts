// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/base-economy-hud/base-economy-hud.test.ts
import assert from 'node:assert/strict'
import {
  CITY_TIERS, RESOURCE_IDS, TIER_NAMES, causeWords, changeOf, cityTier, deltaText, isNothing, pillView, queueChange, spokenChange, tidyHoldings,
  type Holdings, type Waiting,
} from './index.ts'

const start: Holdings = { gold: 1200, stone: 300, timber: 80, elementalShards: 12 }

// Holdings are made showable; one that is not kept stays away.
assert.deepEqual(tidyHoldings({ gold: -5, stone: 12.9, timber: NaN, elementalShards: null }), { gold: 0, stone: 12, timber: 0, elementalShards: null })

// Only what moved, with its sign.
assert.deepEqual(changeOf(start, start), {})
assert.deepEqual(changeOf(start, { ...start, gold: 1450, timber: 70 }), { gold: 250, timber: -10 })
// A resource that starts or stops being kept is no gain and no loss.
assert.deepEqual(changeOf({ ...start, stone: null }, start), {})
assert.deepEqual(changeOf(start, { ...start, stone: null }), {})
assert.ok(isNothing({}) && isNothing({ gold: 0 }) && !isNothing({ gold: -1 }))

// The words.
assert.equal(deltaText(250), '+250')
assert.equal(deltaText(-1200), '−1,200')
assert.equal(deltaText(12_399), '+12.3K')
assert.equal(causeWords({ kind: 'siege-defense' }), 'Siege defended')
assert.equal(causeWords({ kind: 'upgrade', label: 'Blacksmith Lv 3' }), 'Blacksmith Lv 3')
assert.equal(causeWords({ kind: 'upgrade', label: '  ' }), 'Building upgraded')
assert.equal(spokenChange({ kind: 'caravan' }, { gold: -12_399, timber: 40 }), 'Caravan trade: minus 12,399 Gold, plus 40 Timber')

// Pills.
assert.deepEqual(pillView('gold', 500, 1000), { value: '500', fill: 0.5, full: false, spoken: 'Gold: 500 of 1,000' })
assert.deepEqual(pillView('gold', 5000, 1000), { value: '5,000', fill: 1, full: true, spoken: 'Gold: 5,000 of 1,000, store full' })
for (const cap of [undefined, 0, NaN, -4, Infinity]) assert.equal(pillView('stone', 7, cap).fill, null)
for (const id of RESOURCE_IDS) assert.ok(pillView(id, Number.MAX_SAFE_INTEGER).value.length <= 5)

// Tiers.
assert.equal(TIER_NAMES[1], 'Outpost')
assert.equal(TIER_NAMES[5], 'Grand Bastion')
assert.equal(new Set(CITY_TIERS.map((t) => TIER_NAMES[t])).size, 5)
assert.deepEqual([0, 1, 2.9, 5, 9, NaN].map(cityTier), [1, 1, 2, 5, 5, 1])

// Waiting: the same cause adds up, another stands apart, what evens out goes; the list given is left alone.
let list: Waiting[] = queueChange([], { kind: 'market' }, { gold: 40 })
const one = list
list = queueChange(list, { kind: 'market' }, { gold: 60, stone: -5 })
list = queueChange(list, { kind: 'upgrade', label: 'Outer Walls' }, { gold: -150 })
list = queueChange(list, { kind: 'upgrade', label: 'Blacksmith' }, { gold: -160 })
assert.deepEqual(list.map((w) => w.change), [{ gold: 100, stone: -5 }, { gold: -150 }, { gold: -160 }])
assert.deepEqual(one[0].change, { gold: 40 })
assert.deepEqual(queueChange(one, { kind: 'market' }, { gold: -40 }), [])
assert.deepEqual(queueChange([], { kind: 'market' }, {}), [])

console.log('bases economy hud: ok')
