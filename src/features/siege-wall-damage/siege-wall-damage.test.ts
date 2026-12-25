// Unit and smoke tests for progressive siege wall damage, impact debris/dust pools,
// fire embers (<40% HP), and Defend between-wave repair visuals.
import assert from 'node:assert/strict'
import {
  DAMAGE_TIERS,
  SIEGE_WALL_DAMAGE,
  SiegeWallDamageSim,
  emberIntensity,
  impactSeverity,
  tierIndex,
  tierOf,
  type WallPartLike,
} from './rules.ts'
import plugin, { createSiegeWallDamage } from './register.ts'

function makeWall(id: string, kind: 'wall' | 'gate', maxHp = 2000): WallPartLike {
  return {
    id,
    kind,
    box: { minX: -5, maxX: 5, minZ: 38, maxZ: 41 },
    outX: 0,
    outZ: 1,
    hp: maxHp,
    maxHp,
    burnLeft: 0,
  }
}

// 1. Progressive damage tier thresholds (75%, 50%, 25%, breached)
assert.equal(tierOf(1.0), 'intact')
assert.equal(tierOf(0.76), 'intact')
assert.equal(tierOf(0.75), 'chipped')
assert.equal(tierOf(0.51), 'chipped')
assert.equal(tierOf(0.5), 'cracked')
assert.equal(tierOf(0.26), 'cracked')
assert.equal(tierOf(0.25), 'critical')
assert.equal(tierOf(0.01), 'critical')
assert.equal(tierOf(0), 'breached')
assert.equal(tierOf(-50), 'breached')
assert.deepEqual(
  DAMAGE_TIERS.map((t) => tierIndex(t)),
  [0, 1, 2, 3, 4],
)

// 2. Impact severity classification
assert.equal(impactSeverity(0.005), 'light')
assert.equal(impactSeverity(0.04), 'medium')
assert.equal(impactSeverity(0.1), 'heavy')

// 3. Fire ember threshold (<40% HP or burning)
assert.equal(emberIntensity(0.8, 0), 0)
assert.equal(emberIntensity(0.4, 0), 0)
assert.ok(emberIntensity(0.39, 0) > 0, 'embers ignite under 40% HP')
assert.ok(emberIntensity(0.15, 0) > emberIntensity(0.35, 0), 'embers intensify as HP falls')
assert.ok(emberIntensity(0, 0) > 0.5, 'breached wall still smolders')
assert.ok(emberIntensity(0.9, 3) > 0.5, 'active burn triggers embers even at high HP')

// 4. Pooled stone debris & dust bursts on wall/gate impact + breach transition
{
  const parts = [makeWall('front-1', 'wall', 2000), makeWall('war-gate', 'gate', 3000)]
  const sim = new SiegeWallDamageSim(parts, { wallHeight: 7, seed: 42 })

  // Intact step spawns nothing
  sim.step(parts, 0.05, false)
  assert.equal(sim.debris.activeCount, 0)
  assert.equal(sim.dust.activeCount, 0)
  assert.equal(sim.impactsTriggered, 0)

  // Hit wall down to 70% (chipped) and gate down to 45% (cracked)
  parts[0].hp = 1400
  parts[1].hp = 1350
  sim.step(parts, 0.05, false)

  assert.equal(sim.tier[0], tierIndex('chipped'))
  assert.equal(sim.tier[1], tierIndex('cracked'))
  assert.equal(sim.impactsTriggered, 2)
  assert.ok(sim.debris.activeCount > 0, 'stone debris pool populated on impact')
  assert.ok(sim.dust.activeCount > 0, 'dust plume pool populated on impact')
  assert.ok(sim.debris.activeCount <= SIEGE_WALL_DAMAGE.debrisPool, 'debris pool stays bounded')
  assert.ok(sim.dust.activeCount <= SIEGE_WALL_DAMAGE.dustPool, 'dust pool stays bounded')

  // Drop wall below 40% HP -> embers and smoke spawn over time
  parts[0].hp = 500
  for (let i = 0; i < 20; i++) sim.step(parts, 0.05, false)
  assert.equal(sim.tier[0], tierIndex('critical'))
  assert.ok(sim.emberLevel[0] > 0.5, 'critical wall has strong ember level')
  assert.ok(sim.embers.activeCount > 0, 'fire embers spawn on heavily damaged walls')

  // Breach the gate
  parts[1].hp = 0
  sim.step(parts, 0.05, false)
  assert.equal(sim.tier[1], tierIndex('breached'))
  assert.equal(sim.breachesTriggered, 1)

  // Let particles age out cleanly
  parts[0].hp = 2000
  parts[1].hp = 3000
  for (let i = 0; i < 120; i++) sim.step(parts, 0.05, false)
  assert.equal(sim.debris.activeCount, 0, 'debris expires cleanly')
  assert.equal(sim.embers.activeCount, 0, 'embers stop once wall is restored')
}

// 5. Defend between-wave repair lull triggers timber bracing & hammer sparks
{
  const parts = [makeWall('front-1', 'wall', 2000)]
  parts[0].hp = 1100
  const sim = new SiegeWallDamageSim(parts, { wallHeight: 7, seed: 77 })

  for (let i = 0; i < 25; i++) {
    parts[0].hp = Math.min(2000, parts[0].hp + 15)
    sim.step(parts, 0.05, true)
  }

  assert.ok(sim.braceAlpha[0] > 0.5, 'timber bracing appears during Defend repair lull')
  assert.ok(sim.repairSparksTriggered > 0, 'repair hammer sparks trigger when walls recover')
  assert.ok(sim.sparks.activeCount <= SIEGE_WALL_DAMAGE.sparkPool, 'spark pool stays bounded')
}

// 6. Pool capacity stays strictly bounded under heavy bombardment
{
  const parts = [makeWall('front-1', 'wall', 100000)]
  const sim = new SiegeWallDamageSim(parts, { wallHeight: 7, seed: 99 })
  for (let i = 0; i < 100; i++) {
    parts[0].hp -= 900
    sim.step(parts, 0.016, false)
  }
  assert.ok(sim.debris.activeCount <= SIEGE_WALL_DAMAGE.debrisPool)
  assert.ok(sim.dust.activeCount <= SIEGE_WALL_DAMAGE.dustPool)
  assert.ok(sim.embers.activeCount <= SIEGE_WALL_DAMAGE.emberPool)
  assert.ok(sim.sparks.activeCount <= SIEGE_WALL_DAMAGE.sparkPool)
}

// 7. Plugin registration contract
{
  assert.equal(plugin.id, 'siege-wall-damage')
  assert.ok(plugin.label.trim().length > 0)
  assert.equal(typeof plugin.mount, 'function')
  assert.equal(typeof plugin.update, 'function')
  assert.equal(typeof plugin.onModeChange, 'function')

  const custom = createSiegeWallDamage(async () => ({
    openCityRaidVisuals: () => { throw new Error('not called in menu') },
    openSiegeMatchVisuals: () => { throw new Error('not called in menu') },
  }))
  const cleanup = custom.mount?.({} as never)
  assert.equal(typeof cleanup, 'function')
  if (typeof cleanup === 'function') cleanup()
}


// 8. Three.js visuals smoke test (instanced meshes, updates across tiers/repair, clean disposal)
{
  const THREE = await import('three')
  const { SiegeWallDamageVisuals } = await import('./visuals.ts')
  const parent = new THREE.Group()
  const parts = [
    { ...makeWall('front-1', 'wall', 2000), frozenLeft: 0, state: 'intact' as const },
    { ...makeWall('war-gate', 'gate', 3000), frozenLeft: 0, state: 'intact' as const },
  ]
  let repairLull = false
  const vis = new SiegeWallDamageVisuals({
    parent,
    parts,
    wallHeight: 7,
    seed: 123,
    groundAt: () => 0,
    isRepairLull: () => repairLull,
  })
  assert.equal(parent.children.length, 1)
  vis.update(0.05, false)

  // Apply heavy damage and breach
  parts[0].hp = 400
  parts[1].hp = 0
  for (let i = 0; i < 15; i++) vis.update(0.05, false)
  assert.ok(vis.sim.impactsTriggered >= 2)
  assert.equal(vis.sim.breachesTriggered, 1)

  // Switch to Defend repair lull and recover wall HP
  repairLull = true
  for (let i = 0; i < 15; i++) {
    parts[0].hp = Math.min(2000, parts[0].hp + 20)
    vis.update(0.05, false)
  }
  assert.ok(vis.sim.braceAlpha[0] > 0.3)

  vis.dispose()
  assert.equal(parent.children.length, 0, 'group cleanly removed from parent on dispose')
}

console.log('siege-wall-damage: all tests passed')
