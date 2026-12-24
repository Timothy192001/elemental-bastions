// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/blacksmith/blacksmith.test.ts
import assert from 'node:assert/strict'
import { FACTION_IDS } from '../core/index.ts'
import { FACTION_STATS, MULTIPLIER, STAT_IDS, statMultiplier, statTotal } from '../factions/stats/index.ts'
import { STARTER_RESOURCES } from '../factions/save/index.ts'
import {
  BLUEPRINTS, CAP, DESIGNS, DESIGN_IDS, MAX_TIER, SLOTS, SLOT_IDS, blueprintById, blueprintsFor, createBlacksmith,
  forge, gearStats, itemStats, normalizeItems, quote, rawGearStats, reshapeCost, tierCost, withGear,
  type Bench, type Blueprint, type DesignId, type ForgeOrder, type ForgedItem,
} from './index.ts'

const TIERS = Array.from({ length: MAX_TIER }, (_, i) => i + 1)
const get = (id: string): Blueprint => {
  const b = blueprintById(id)
  if (!b) throw new Error(id)
  return b
}

// The catalog: every faction fills every slot once, each tab has something in it, names are all different.
assert.equal(BLUEPRINTS.length, FACTION_IDS.length * SLOT_IDS.length)
assert.equal(new Set(BLUEPRINTS.map((b) => b.id)).size, BLUEPRINTS.length)
assert.equal(new Set(BLUEPRINTS.map((b) => b.name)).size, BLUEPRINTS.length)
for (const f of FACTION_IDS) {
  assert.deepEqual(blueprintsFor(f).map((b) => b.slot), SLOT_IDS)
  for (const tab of ['hero', 'army', 'gadgets'] as const) assert.equal(blueprintsFor(f, tab).length, 3, `${f} ${tab}`)
}
for (const b of BLUEPRINTS) {
  assert.equal(Object.values(b.weights).reduce((a, v) => a + v, 0), 100, `${b.id} weights`)
}
for (const id of SLOT_IDS) assert.equal(SLOTS[id].points.length, MAX_TIER, `${id} tiers`)

// Tiers: exactly the slot's points whatever the design, so no faction and no design gets more; no bar over the
// item cap; a higher tier gives more in all and never less anywhere.
for (const b of BLUEPRINTS) {
  assert.equal(statTotal(itemStats(b, 0)), 0)
  for (const d of DESIGN_IDS) {
    let last = itemStats(b, 0, d)
    for (const t of TIERS) {
      const s = itemStats(b, t, d)
      assert.equal(statTotal(s), SLOTS[b.slot].points[t - 1], `${b.id} ${d} tier ${t}`)
      assert.ok(statTotal(s) > statTotal(last))
      for (const id of STAT_IDS) {
        assert.ok(s[id] <= CAP.item && s[id] >= last[id], `${b.id} ${d} tier ${t} ${id}`)
      }
      last = s
    }
  }
}
// A leaning design leans.
for (const b of BLUEPRINTS) {
  for (const d of DESIGN_IDS) {
    const to = DESIGNS[d].toward
    const own = itemStats(b, MAX_TIER)
    if (to && own[to] < CAP.item) assert.ok(itemStats(b, MAX_TIER, d)[to] > own[to], `${b.id} ${d}`)
  }
}

// The wearer's cap: a full even set wastes nothing, and is worth the same in every faction; piling everything
// on one bar stops at the cap, inside the range the fight multipliers allow.
const fullSet = (design: DesignId): Record<string, ForgedItem> =>
  Object.fromEntries(BLUEPRINTS.map((b) => [b.id, { tier: MAX_TIER, design }]))
let capped = 0
for (const wearer of ['hero', 'army'] as const) {
  const totals = FACTION_IDS.map((f) => {
    const gear = gearStats(f, wearer, fullSet('even'))
    assert.deepEqual(gear, rawGearStats(f, wearer, fullSet('even')), `${f} ${wearer} wastes points`)
    return statTotal(gear)
  })
  assert.equal(new Set(totals).size, 1, `${wearer} totals ${totals}`)
  for (const f of FACTION_IDS) {
    for (const d of DESIGN_IDS) {
      const raw = rawGearStats(f, wearer, fullSet(d))
      const gear = gearStats(f, wearer, fullSet(d))
      const bars = withGear(FACTION_STATS[f], gear)
      for (const id of STAT_IDS) {
        if (raw[id] > CAP.wearer) capped++
        assert.equal(gear[id], Math.min(raw[id], CAP.wearer))
        assert.equal(bars[id], FACTION_STATS[f][id] + gear[id])
        assert.ok(Math.abs(statMultiplier(bars[id]) - 1) < MULTIPLIER.limit, `${f} ${d} ${id}`)
      }
    }
  }
}
assert.ok(capped > 0, 'the cap is reached by somebody')
// Hero gear does not strengthen the army, nor another faction's gear anybody.
assert.equal(statTotal(gearStats('stone', 'army', { 'stone-hero-weapon': { tier: 5, design: 'even' } })), 0)
assert.equal(statTotal(gearStats('stone', 'hero', { 'tide-hero-weapon': { tier: 5, design: 'even' } })), 0)

// Costs: written out once, the same in every faction, and each tier dearer by about the growth.
assert.deepEqual(TIERS.map((t) => tierCost(get('flame-hero-weapon'), t).gold), [100, 180, 325, 585, 1050])
assert.deepEqual(TIERS.map((t) => tierCost(get('flame-hero-weapon'), t).essence), [10, 20, 30, 60, 105])
for (const b of BLUEPRINTS) {
  for (const t of TIERS) {
    const c = tierCost(b, t)
    assert.deepEqual(c, tierCost(get(`stone-${b.slot}`), t), `${b.id} tier ${t}`)
    if (t > 1) {
      const was = tierCost(b, t - 1)
      assert.ok(c.gold > was.gold * 1.7 && c.gold < was.gold * 1.9, `${b.id} tier ${t} gold`)
      assert.ok(c.essence > was.essence, `${b.id} tier ${t} essence`)
    }
    const r = reshapeCost(b, t)
    assert.ok(r.gold > 0 && r.gold < c.gold && r.essence > 0 && r.essence < c.essence, `${b.id} reshape`)
  }
}

// The forge: a new player can make a first piece; it is paid for once and the old bench is left alone.
const start: Bench = { faction: 'stone', level: 1, resources: { ...STARTER_RESOURCES }, items: {} }
const maul: ForgeOrder = { action: 'raise', blueprint: 'stone-hero-weapon', design: 'edge' }
const one = forge(start, maul)
assert.deepEqual(one.items, { 'stone-hero-weapon': { tier: 1, design: 'edge' } })
assert.deepEqual(one.resources, { gold: 150, essence: 40 })
assert.deepEqual(start, { faction: 'stone', level: 1, resources: { ...STARTER_RESOURCES }, items: {} })

// Every refusal, and a refused order changes nothing.
const refuse = (bench: Bench, order: ForgeOrder, why: string): void => {
  assert.equal(quote(bench, order).refusal, why)
  assert.equal(forge(bench, order), bench, why)
}
const rich: Bench = { ...one, level: 5, resources: { gold: 99999, essence: 99999 } }
refuse(rich, { ...maul, blueprint: 'stone-moon' }, 'unknown')
refuse(rich, { ...maul, design: 'toString' as DesignId }, 'unknown')
refuse(rich, { ...maul, blueprint: 'gale-hero-weapon' }, 'other-faction')
refuse({ ...rich, level: 1 }, maul, 'workshop-level')
refuse({ ...rich, resources: { gold: 179, essence: 20 } }, maul, 'gold')
refuse({ ...rich, resources: { gold: 180, essence: 19 } }, maul, 'essence')
refuse({ ...rich, resources: { gold: NaN, essence: 20 } }, maul, 'gold')
refuse(rich, { ...maul, action: 'reshape' }, 'same-design')
refuse(rich, { ...maul, action: 'reshape', blueprint: 'stone-hero-armor' }, 'not-made')
assert.equal(quote({ ...rich, resources: { gold: 180, essence: 20 } }, maul).refusal, null)

// Up through every tier, then reshaped: same tier, new design, the smaller price.
let bench = rich
for (let t = 2; t <= MAX_TIER; t++) {
  bench = forge(bench, maul)
  assert.equal(bench.items['stone-hero-weapon'].tier, t)
}
refuse(bench, maul, 'top-tier')
const reshaped = forge(bench, { ...maul, action: 'reshape', design: 'ward' })
assert.deepEqual(reshaped.items['stone-hero-weapon'], { tier: MAX_TIER, design: 'ward' })
assert.equal(bench.resources.gold - reshaped.resources.gold, reshapeCost(get('stone-hero-weapon'), MAX_TIER).gold)

// Stored pieces: good ones survive a round trip, bad ones are mended or left out.
assert.deepEqual(normalizeItems(JSON.parse(JSON.stringify(reshaped.items))), reshaped.items)
for (const bad of [null, undefined, 7, 'x', []]) assert.deepEqual(normalizeItems(bad), {})
assert.deepEqual(
  normalizeItems({
    'stone-hero-weapon': { tier: 99, design: 'constructor' },
    'stone-hero-armor': { tier: 2.8, design: 'ward' },
    'tide-army-melee': { tier: 0 },
    'tide-army-armor': { tier: '3' },
    'gale-hero-armor': null,
    moon: { tier: 1 },
  }),
  { 'stone-hero-weapon': { tier: MAX_TIER, design: 'even' }, 'stone-hero-armor': { tier: 2, design: 'ward' } },
)

// The screen can be imported without a page.
assert.equal(typeof createBlacksmith, 'function')

console.log('bases blacksmith: ok')
