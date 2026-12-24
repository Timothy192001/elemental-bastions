import assert from 'node:assert/strict'
import { STARTER_RESOURCES } from '../../factions/save/index.ts'
import {
  BUILDING_IDS, BUILDING_NAMES, MAX_LEVEL, MIN_LEVEL, UPGRADE_GROWTH, applyUpgrade, canUpgrade, getBuildingStats,
  getPrerequisites, getUpgradeCost, starterLevels, upgradeBlock, type BuildingId, type UpgradeState,
} from './index.ts'

const RICH = { gold: 1e9, essence: 1e9 }
const at = (levels: Partial<Record<BuildingId, number>>, resources = RICH): UpgradeState => ({
  levels: { ...starterLevels(), ...levels },
  resources: { ...resources },
})
const allAt = (level: number, resources = RICH): UpgradeState =>
  at(Object.fromEntries(BUILDING_IDS.map((b) => [b, level])), resources)
const cost = (b: BuildingId, level: number) => {
  const c = getUpgradeCost(b, level)
  if (!c) throw new Error(`${b} ${level} has no cost`)
  return c
}

assert.equal(BUILDING_IDS.length, 5)
assert.equal(new Set(BUILDING_IDS.map((b) => BUILDING_NAMES[b])).size, 5)

// Every structure, every level.
for (const b of BUILDING_IDS) {
  assert.equal(getUpgradeCost(b, MIN_LEVEL), null, `${b}: level 1 is not bought`)
  for (const bad of [0, -1, 2.5, NaN, Infinity, MAX_LEVEL + 1]) assert.equal(getUpgradeCost(b, bad), null, `${b}: no level ${bad}`)

  for (let level = MIN_LEVEL + 1; level <= MAX_LEVEL; level++) {
    const c = cost(b, level)
    assert.ok(Number.isInteger(c.gold) && Number.isInteger(c.essence) && c.gold > 0 && c.essence > 0, `${b} ${level} whole prices`)

    // Smooth: each step grows by about the same factor, rounding aside.
    if (level > MIN_LEVEL + 1) {
      const before = cost(b, level - 1)
      for (const k of ['gold', 'essence'] as const) {
        const r = c[k] / before[k]
        assert.ok(Math.abs(r - UPGRADE_GROWTH) < 0.06, `${b} ${level} ${k} grows x${r}`)
      }
    }

    // No stat ever falls, and every level gives something.
    const was = Object.values(getBuildingStats(b, level - 1)) as number[]
    const now = Object.values(getBuildingStats(b, level)) as number[]
    assert.ok(now.every((v, i) => Number.isFinite(v) && v >= was[i]), `${b} ${level} is no worse`)
    assert.ok(now.some((v, i) => v > was[i]), `${b} ${level} is better`)

    // It always fits in the smallest vault it can be bought with, so nobody is ever stuck.
    const vault = b === 'citadel-vault' ? level - 1
      : getPrerequisites(b, level).find((r) => r.building === 'citadel-vault')?.level ?? MIN_LEVEL
    const caps = getBuildingStats('citadel-vault', vault)
    assert.ok(c.gold <= caps.goldCap && c.essence <= caps.essenceCap, `${b} ${level} fits a level ${vault} vault`)

    // Bought from the level below, it costs exactly its price and touches nothing else.
    const from = allAt(level - 1, c)
    const frozen = JSON.stringify(from)
    assert.ok(canUpgrade(from, b), `${b} ${level} can be bought with the exact price`)
    const to = applyUpgrade(from, b)
    assert.equal(JSON.stringify(from), frozen, 'the old state is left alone')
    assert.deepEqual(to, { levels: { ...from.levels, [b]: level }, resources: { gold: 0, essence: 0 } })

    // One coin or one essence short, it is not.
    for (const k of ['gold', 'essence'] as const) {
      const short = allAt(level - 1, { ...c, [k]: c[k] - 1 })
      assert.deepEqual(upgradeBlock(short, b), { reason: 'resources', missing: { gold: 0, essence: 0, [k]: 1 } })
      assert.equal(applyUpgrade(short, b), short)
    }

    // Each prerequisite, one level short, is what stops it.
    for (const need of getPrerequisites(b, level)) {
      const lacking = allAt(level - 1)
      const state = { ...lacking, levels: { ...lacking.levels, [need.building]: need.level - 1 } }
      assert.deepEqual(upgradeBlock(state, b), { reason: 'prerequisite', ...need }, `${b} ${level} needs ${need.building}`)
      assert.equal(canUpgrade(state, b), false)
      assert.equal(applyUpgrade(state, b), state)
    }
  }

  // The top level is the end.
  const top = allAt(MAX_LEVEL)
  assert.deepEqual(upgradeBlock(top, b), { reason: 'max-level' })
  assert.equal(canUpgrade(top, b), false)
  assert.equal(applyUpgrade(top, b), top)

  // Levels out of range are held inside it.
  assert.deepEqual(getBuildingStats(b, 99), getBuildingStats(b, MAX_LEVEL))
  for (const bad of [0, -3, NaN]) assert.deepEqual(getBuildingStats(b, bad), getBuildingStats(b, MIN_LEVEL))
  assert.deepEqual(getBuildingStats(b, 4.9), getBuildingStats(b, 4))

  // A new player can afford any one first upgrade.
  assert.ok(canUpgrade(at({}, STARTER_RESOURCES), b), `${b} 2 is affordable at the start`)
}

// The two ends of each table.
assert.deepEqual(getBuildingStats('outer-walls', 1), { hp: 2000, breachResistance: 0.05 })
assert.deepEqual(getBuildingStats('outer-walls', 10), { hp: 8871, breachResistance: 0.5 })
assert.deepEqual(getBuildingStats('elemental-turrets', 1), { fireRate: 0.5, range: 22, damage: 20 })
assert.deepEqual(getBuildingStats('elemental-turrets', 10), { fireRate: 0.95, range: 35.5, damage: 70 })
assert.deepEqual(getBuildingStats('training-ground', 1), { troopCapacity: 20, trainSpeed: 1 })
assert.deepEqual(getBuildingStats('training-ground', 10), { troopCapacity: 110, trainSpeed: 2.35 })
assert.deepEqual(getBuildingStats('citadel-vault', 1), { goldCap: 1000, essenceCap: 200 })
assert.deepEqual(
  Array.from({ length: MAX_LEVEL }, (_, i) => getBuildingStats('blacksmith', i + 1).gearTier),
  [1, 2, 2, 3, 3, 4, 4, 5, 5, 6],
  'a new gear tier at every even level',
)

// Prerequisites by name.
assert.deepEqual(getPrerequisites('elemental-turrets', 2), [], 'the first upgrades are open')
assert.deepEqual(getPrerequisites('elemental-turrets', 5), [
  { building: 'citadel-vault', level: 4 }, { building: 'outer-walls', level: 4 },
])
assert.deepEqual(getPrerequisites('training-ground', 5), [
  { building: 'citadel-vault', level: 4 }, { building: 'blacksmith', level: 3 },
])

// The rest of a bigger state is carried along.
{
  const save = { ...at({}), faction: 'tide', base: { level: 3 } }
  const next = applyUpgrade(save, 'blacksmith')
  assert.equal(next.faction, 'tide')
  assert.equal(next.base, save.base)
  assert.equal(next.levels.blacksmith, 2)
}

// Played from a new save with the vault only ever filled to its cap, everything reaches level 10.
{
  let s: UpgradeState = at({}, STARTER_RESOURCES)
  let bought = 0
  for (;;) {
    const b = BUILDING_IDS.find((id) => canUpgrade(s, id))
    if (!b) break
    s = applyUpgrade(s, b)
    bought++
    const caps = getBuildingStats('citadel-vault', s.levels['citadel-vault'])
    s = { ...s, resources: { gold: caps.goldCap, essence: caps.essenceCap } }
  }
  assert.equal(bought, BUILDING_IDS.length * (MAX_LEVEL - MIN_LEVEL))
  assert.deepEqual(s.levels, allAt(MAX_LEVEL).levels)
}

console.log('bases upgrades: ok')
