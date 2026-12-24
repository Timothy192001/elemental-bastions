import assert from 'node:assert/strict'
import { FACTION_IDS, type FactionId, type StatBlock } from '../../core/index.ts'
import { STAT_IDS } from '../../factions/stats/index.ts'
import {
  EMPTY_LOADOUT, GEAR_LIMIT, GEAR_TIERS, LOADOUT_PLACES, MAX_TIER, RECIPES, SLOTS, SLOT_IDS,
  canEquip, combineEffects, craft, craftCost, equip, gearEffect, gearMultipliers, loadoutEffects,
  normalizeGear, normalizeLoadout, quoteCraft, recipeById, recipesFor, tierOf,
  type CraftState, type GearTier, type Loadout, type OwnedGear,
} from './index.ts'

const recipe = (id: string) => {
  const r = recipeById(id)
  if (!r) throw new Error(`no recipe ${id}`)
  return r
}
const flat = (v: number): StatBlock => ({ power: v, defense: v, agility: v, health: v, recovery: v, endurance: v })
const total = (s: StatBlock) => STAT_IDS.reduce((n, k) => n + s[k], 0)
const allAt = (faction: FactionId, tier: GearTier): OwnedGear =>
  Object.fromEntries(recipesFor(faction).map((r) => [r.id, tier]))
const state = (over: Partial<CraftState> = {}): CraftState => ({
  faction: 'stone', forgeTier: 5, resources: { gold: 1e5, essence: 1e5 }, gear: {}, ...over,
})

// The recipes: every faction the same slots, all three kinds, no name or id twice.
assert.equal(RECIPES.length, FACTION_IDS.length * SLOT_IDS.length)
assert.equal(new Set(RECIPES.map((r) => r.id)).size, RECIPES.length)
assert.equal(new Set(RECIPES.map((r) => r.name)).size, RECIPES.length)
for (const f of FACTION_IDS) {
  assert.deepEqual(recipesFor(f).map((r) => r.slot), SLOT_IDS)
  assert.equal(recipesFor(f, 'weapon').length, 2)
  assert.equal(recipesFor(f, 'gadget').length, 3)
  assert.equal(recipesFor(f, 'armor').length, 2)
}

// Each piece: three different stats, better every tier, and the same worth and price in every faction.
for (const r of RECIPES) {
  assert.equal(new Set([r.main, r.second, r.drawback]).size, 3, `${r.id} has three stats`)
  const twin = recipe(`stone-${r.slot}`)
  for (const t of GEAR_TIERS) {
    const e = gearEffect(r, t)
    assert.ok(e[r.main] > 0 && e[r.second] > 0 && e[r.drawback] < 0, `${r.id} gives and takes`)
    assert.ok(STAT_IDS.every((s) => Math.abs(e[s]) <= GEAR_LIMIT))
    assert.equal(total(e), total(gearEffect(twin, t)))
    assert.deepEqual(craftCost(r, t), craftCost(twin, t))
    if (t === 1) continue
    const below = (t - 1) as GearTier
    assert.ok(total(e) > total(gearEffect(r, below)))
    const [a, b] = [craftCost(r, t), craftCost(r, below)]
    assert.ok(a.gold > b.gold && a.essence > b.essence, `${r.id} tier ${t} costs more`)
  }
}
assert.deepEqual(gearEffect(recipe('stone-hero-weapon'), 5), { ...flat(0), power: 10, endurance: 5, agility: -5 })
assert.deepEqual(gearEffect(recipe('stone-hero-weapon'), 0), flat(0))
assert.deepEqual(gearEffect(recipe('stone-hero-weapon'), NaN), flat(0))
assert.deepEqual(GEAR_TIERS.map((t) => craftCost(recipe('stone-hero-weapon'), t).gold), [100, 180, 325, 585, 1050])
assert.deepEqual(craftCost(recipe('gale-army-armor'), 1), { gold: 140, essence: 10 })

// Making a piece, then raising it: paid exactly, one tier at a time, the old state untouched.
{
  const id = 'stone-hero-weapon'
  const before = Object.freeze(state({ resources: Object.freeze({ gold: 300, essence: 30 }), gear: Object.freeze({}) }))
  const made = craft(before, id)
  assert.equal(tierOf(made.gear, id), 1)
  assert.deepEqual(made.resources, { gold: 200, essence: 20 })
  assert.deepEqual(before.gear, {})
  const raised = craft(made, id)
  assert.equal(tierOf(raised.gear, id), 2)
  assert.deepEqual(raised.resources, { gold: 20, essence: 0 })
  assert.deepEqual(quoteCraft(raised, id), {
    ok: false, block: { reason: 'resources', missing: { gold: 305, essence: 30 } },
  })
  assert.equal(craft(raised, id), raised, 'refused: the very same state')
  // Whatever else the state and its purse hold stays.
  const big = craft({ ...before, trophies: 7, resources: { gold: 100, essence: 10, shards: 3 } }, id)
  assert.equal(big.trophies, 7)
  assert.deepEqual(big.resources, { gold: 0, essence: 0, shards: 3 })
}

// Everything that stands in the way.
{
  const id = 'stone-army-armor'
  const why = (s: CraftState, what: string) => {
    const q = quoteCraft(s, what)
    assert.equal(craft(s, what), s)
    return q.ok ? null : q.block
  }
  assert.deepEqual(why(state(), 'nothing'), { reason: 'unknown' })
  assert.deepEqual(why(state(), '__proto__'), { reason: 'unknown' })
  assert.deepEqual(why(state(), 'tide-army-armor'), { reason: 'other-faction' })
  assert.deepEqual(why(state({ gear: { [id]: 5 } }), id), { reason: 'max-tier' })
  assert.deepEqual(why(state({ gear: { [id]: 2 }, forgeTier: 2 }), id), { reason: 'forge-tier', needs: 3 })
  assert.deepEqual(why(state({ forgeTier: NaN }), id), { reason: 'forge-tier', needs: 1 })
  assert.deepEqual(why(state({ resources: { gold: NaN, essence: 1e5 } }), id), {
    reason: 'resources', missing: { gold: 140, essence: 0 },
  })
  // A forge above tier 5 still stops at tier 5.
  let s = state({ forgeTier: 6 })
  for (let i = 0; i < 9; i++) s = craft(s, id)
  assert.equal(tierOf(s.gear, id), MAX_TIER)
}

// Loadouts: only made pieces of one's own faction, in their own place; gadgets swap and never double.
{
  const owner = state({ gear: { ...allAt('stone', 1), 'tide-hero-weapon': 3 } })
  const put = (l: Loadout, p: (typeof LOADOUT_PLACES)[number], id: string | null) => equip(l, owner, p, id)
  assert.equal(put(EMPTY_LOADOUT, 'weapon', 'tide-hero-weapon'), EMPTY_LOADOUT)
  assert.equal(put(EMPTY_LOADOUT, 'armor', 'stone-hero-weapon'), EMPTY_LOADOUT)
  assert.equal(equip(EMPTY_LOADOUT, state(), 'weapon', 'stone-hero-weapon'), EMPTY_LOADOUT, 'not made yet')
  assert.ok(canEquip(owner, 'gadget2', 'stone-gadget-field'))
  let l = put(EMPTY_LOADOUT, 'gadget1', 'stone-gadget-strike')
  l = put(l, 'gadget2', 'stone-gadget-ward')
  l = put(l, 'gadget1', 'stone-gadget-ward')
  assert.deepEqual([l.gadget1, l.gadget2], ['stone-gadget-ward', 'stone-gadget-strike'])
  l = put(l, 'gadget1', null)
  assert.deepEqual([l.gadget1, l.gadget2], [null, 'stone-gadget-strike'])
  l = put(l, 'gadget1', 'stone-gadget-strike')
  assert.deepEqual([l.gadget1, l.gadget2], ['stone-gadget-strike', null], 'moved, not copied')
}

// Each piece works for its own wearer, and a loadout nobody should have gives nothing extra.
{
  const owner = state({ gear: allAt('stone', 5) })
  const l: Loadout = {
    weapon: 'stone-hero-weapon', gadget1: 'stone-gadget-strike', gadget2: 'stone-gadget-field', armor: 'stone-army-armor',
  }
  const e = loadoutEffects(l, owner)
  assert.deepEqual(e.hero, { ...flat(0), power: 15 })
  assert.deepEqual(e.army, { power: 0, defense: 10, agility: -10, health: 5, recovery: 5, endurance: 5 })
  const doubled = { ...l, gadget2: l.gadget1 }
  assert.deepEqual(loadoutEffects(doubled, owner), loadoutEffects({ ...l, gadget2: null }, owner))
  assert.deepEqual(loadoutEffects(l, state()), { hero: flat(0), army: flat(0) })
}

// The 15% limit: for any pile of effects, both ways, and for percents that never went through the pile.
assert.deepEqual(combineEffects([flat(12), flat(12)]), flat(15))
assert.deepEqual(combineEffects([flat(-12), flat(-12)]), flat(-15))
assert.deepEqual(combineEffects([]), flat(0))
assert.deepEqual(gearMultipliers(flat(0)), {
  damage: 1, damageTaken: 1, moveSpeed: 1, maxHp: 1, recoveryRate: 1, cooldown: 1, abilityEndurance: 1,
})
assert.deepEqual(gearMultipliers(flat(900)), {
  damage: 1.15, damageTaken: 0.85, moveSpeed: 1.15, maxHp: 1.15, recoveryRate: 1.15, cooldown: 0.85, abilityEndurance: 1.15,
})
assert.deepEqual(gearMultipliers(flat(-900)), {
  damage: 0.85, damageTaken: 1.15, moveSpeed: 0.85, maxHp: 0.85, recoveryRate: 0.85, cooldown: 1.15, abilityEndurance: 0.85,
})

// Skill still wins: trading blows with no footwork, the best top-tier loadout of any faction is worth less than a
// quarter more than no gear at all, for hero and army, and no faction's best is more than 3% ahead of another's.
{
  const best = { hero: [] as number[], army: [] as number[] }
  for (const f of FACTION_IDS) {
    const owner = state({ faction: f, gear: allAt(f, 5) })
    const top = { hero: 0, army: 0 }
    const gadgets = recipesFor(f, 'gadget')
    for (const w of recipesFor(f, 'weapon')) for (const a of recipesFor(f, 'armor'))
      for (const g1 of gadgets) for (const g2 of gadgets) {
        const e = loadoutEffects({ weapon: w.id, gadget1: g1.id, gadget2: g2.id, armor: a.id }, owner)
        for (const who of ['hero', 'army'] as const) {
          const m = gearMultipliers(e[who])
          assert.ok(Object.values(m).every((v) => v >= 0.85 && v <= 1.15))
          top[who] = Math.max(top[who], (m.damage * m.maxHp) / m.damageTaken)
        }
      }
    best.hero.push(top.hero)
    best.army.push(top.army)
  }
  for (const list of [best.hero, best.army]) {
    assert.ok(Math.max(...list) < 1.25, `best worth ${list}`)
    assert.ok(Math.max(...list) / Math.min(...list) < 1.03, `factions apart ${list}`)
  }
}

// Stored values made safe.
assert.deepEqual(normalizeGear(null), {})
assert.deepEqual(normalizeGear('x'), {})
assert.deepEqual(
  normalizeGear({ 'stone-hero-weapon': 9, 'tide-gadget-ward': 2.7, 'gale-army-armor': 0, 'flame-army-armor': '3', junk: 4 }),
  { 'stone-hero-weapon': 5, 'tide-gadget-ward': 2 },
)
{
  const owner = state({ gear: { 'stone-hero-weapon': 1, 'stone-gadget-ward': 1 } })
  assert.deepEqual(normalizeLoadout(undefined, owner), EMPTY_LOADOUT)
  assert.deepEqual(
    normalizeLoadout(
      { weapon: 'stone-hero-weapon', gadget1: 'stone-gadget-ward', gadget2: 'stone-gadget-ward', armor: 'stone-army-armor', hat: 1 },
      owner,
    ),
    { weapon: 'stone-hero-weapon', gadget1: 'stone-gadget-ward', gadget2: null, armor: null },
  )
  const l = normalizeLoadout(JSON.parse(JSON.stringify({ ...EMPTY_LOADOUT, weapon: 'stone-hero-weapon' })), owner)
  assert.equal(l.weapon, 'stone-hero-weapon')
}
assert.equal(SLOTS['gadget-field'].wearer, 'army')

console.log('blacksmith crafting: ok')
