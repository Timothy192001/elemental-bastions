import { execFileSync } from 'node:child_process'
import { afterEach, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { FACTION_IDS } from '../src/bases/core/index.ts'
import { BOSS_ATTACKS, SIEGE_BOSSES, SiegeBoss, SiegeBossFight, SiegeBossModel } from '../src/bases/city-expansion/faction-siege-bosses/index.ts'
import { Champion } from '../src/features/siege-champion-bosses/champion.ts'
import { ChampionBody } from '../src/features/siege-champions/body.ts'
import { CHAMPIONS } from '../src/features/siege-champions/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { install } from '../src/features/astra-siege-champion-bosses/layer.ts'
import { NAMES } from '../src/features/astra-siege-champion-bosses/names.ts'
import plugin from '../src/features/astra-siege-champion-bosses/register.ts'

let stop: (() => void) | undefined
afterEach(() => { stop?.(); stop = undefined })

it('shares names across the existing bars and removes the layer on unmount', async () => {
  const before = SiegeBossModel.prototype.pose
  const titles = FACTION_IDS.map(id => [SIEGE_BOSSES[id].name, CHAMPIONS[id].name])
  const ctx = { hook: () => null } as unknown as FeatureContext
  stop = plugin.mount!(ctx) as () => void
  plugin.onModeChange!(ctx, 'siege')
  await vi.dynamicImportSettled()
  expect(FACTION_IDS.map(id => NAMES[id])).toEqual(['Stone Colossus', 'Flame Warlord', 'Gale Tempest Warden', 'Tide Leviathan Guard'])
  for (const id of FACTION_IDS) {
    expect(SIEGE_BOSSES[id].name).toBe(NAMES[id])
    expect(CHAMPIONS[id].name).toBe(NAMES[id])
  }
  const boss = new SiegeBoss({ scene: new THREE.Group(), faction: 'gale', x: 0, z: 0, detail: 'low' })
  boss.update(0.05)
  expect(boss.model.root.getObjectByName('champion-inlay')).toBeDefined()
  stop()
  stop = undefined
  expect(FACTION_IDS.map(id => [SIEGE_BOSSES[id].name, CHAMPIONS[id].name])).toEqual(titles)
  expect(SiegeBossModel.prototype.pose).toBe(before)
  expect(boss.model.root.getObjectByName('champion-inlay')).toBeUndefined()
  expect(boss.model.root.scale.toArray()).toEqual([1, 1, 1])
  boss.dispose()
})

it.each(FACTION_IDS)('%s shares the rig and warns from the first wind-up frame until each heavy impact', faction => {
  const element = vi.fn()
  stop = install({ element })
  const setup = { faction, x: 0, z: 0 }
  const boss = new SiegeBoss({ ...setup, scene: new THREE.Group(), detail: 'low' })
  const root = boss.model.root
  const plate = root.getObjectByName(NAMES[faction]) as THREE.SkinnedMesh
  const crest = root.getObjectByName('champion-inlay') as THREE.SkinnedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  const shards = root.getObjectByName('champion-shards') as THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  const source = root.getObjectByName('siege-boss-plate') as THREE.SkinnedMesh
  expect(plate.skeleton).toBe(source.skeleton)
  expect(plate.material).toBe(source.material)
  expect(crest.skeleton).toBe(source.skeleton)
  expect(shards.material.color.getHex()).toBe(SIEGE_BOSSES[faction].glow)
  expect(plate.geometry.attributes.position.count + crest.geometry.attributes.position.count).toBeLessThan(3 * 1600)
  expect(element).not.toHaveBeenCalled()
  boss.update(0.05)
  expect(shards.visible).toBe(true)
  expect(root.scale.x).toBeGreaterThan(1)
  expect(root.scale.y).toBeGreaterThan(1)
  for (let i = 0; i < 55; i++) boss.update(0.05)
  expect(shards.visible).toBe(false)
  expect(element).toHaveBeenCalledTimes(1)

  // Isolate each move but let the real fight choose, time, mark and land it.
  for (const attack of BOSS_ATTACKS[faction]) {
    const fight = new SiegeBossFight(setup)
    Object.assign(fight, { attacks: [attack], state: 'walk', enraged: attack.phase === 2 })
    Object.assign(boss, { fight })
    const targets = [{ id: 1, kind: 'hero' as const, x: 0, z: fight.radius + attack.reach[0] + 1, r: 0.4 }]
    const dt = 1 / 30
    const events = boss.update(dt, targets)
    const warning = events.find(e => e.type === 'telegraph')
    expect(warning?.attack.id).toBe(attack.id)
    const first = fight.clock
    let last = 1
    let impact = false
    for (let i = 0; i < 90; i++) {
      expect(fight.state).toBe('windup')
      expect(shards.visible).toBe(true)
      expect(crest.material.color.r).toBeGreaterThan(last)
      last = crest.material.color.r
      if (boss.update(dt, targets).some(e => e.type === 'impact' && e.first)) {
        impact = true
        break
      }
    }
    expect(impact).toBe(true)
    expect(fight.clock - first).toBeGreaterThanOrEqual(warning!.windup - 1e-6)
    expect(fight.clock - first).toBeGreaterThan(1)
    expect(last).toBeGreaterThan(3)
    expect(shards.visible).toBe(false)
    expect(crest.material.color.r).toBe(1)
  }
  boss.hurt(1e6)
  boss.update(0.05)
  expect(shards.visible).toBe(true)
  for (let i = 0; i < 106; i++) boss.update(0.05)
  expect(element).toHaveBeenCalledTimes(2)
  expect(shards.visible || plate.visible || crest.visible).toBe(false)
  boss.dispose()
  expect(shards.parent).toBeNull()
}, 20000)

it('cancels the warning on a stance break and reuses one suit across city ranks', () => {
  const element = vi.fn()
  stop = install({ element })
  const setup = { faction: 'stone' as const, x: 0, z: 0 }
  const boss = new Champion(new THREE.Group(), 'low', setup)
  const pool = boss.model.root.getObjectByName('champion-shards') as THREE.InstancedMesh
  const targets = [{ id: 1, kind: 'hero' as const, x: 0, z: 3, r: 0.4 }]
  for (const rank of [1, 2] as const) {
    boss.enter(rank, setup)
    for (let i = 0; i < 80 && boss.fight.state !== 'windup'; i++) boss.update(0.05, targets)
    expect(boss.fight.state).toBe('windup')
    expect(pool.visible).toBe(true)
    expect(boss.model.root.getObjectByName(pool.name)).toBe(pool)
    boss.hurt(boss.fight.maxHp * 0.2)
    expect(boss.update(0.05, targets).some(e => e.type === 'cancelled')).toBe(true)
    expect(pool.visible).toBe(false)
    boss.hurt(1e6)
    for (let i = 0; i < 106; i++) boss.update(0.05, targets)
  }
  expect(element).toHaveBeenCalledTimes(4)
  boss.dispose()
})

it('waits for the War Gate champion to land before sounding the arrival', () => {
  const element = vi.fn()
  stop = install({ element })
  const boss = new ChampionBody(new THREE.Group(), 'tide')
  boss.begin({ faction: 'tide', x: 0, z: 0 })
  const shards = boss.model.root.getObjectByName('champion-shards')!
  for (let i = 0; i < 12; i++) boss.update(0.05)
  expect(boss.fight.y).toBeGreaterThan(0)
  expect(shards.visible).toBe(false)
  expect(element).not.toHaveBeenCalled()
  for (let i = 0; i < 5; i++) boss.update(0.05)
  expect(boss.fight.y).toBe(0)
  expect(shards.visible).toBe(true)
  expect(element).toHaveBeenCalledTimes(1)
  expect(element).toHaveBeenCalledWith('wave', expect.any(Number))
  boss.dispose()
})

it('stays strictly under 6000 bytes on charge and 3000 on hold for every faction', () => {
  execFileSync(process.execPath, [
    '--expose-gc', '--experimental-transform-types', '--disable-warning=ExperimentalWarning',
    'src/features/astra-siege-champion-bosses/budget.test.ts',
  ], { stdio: 'inherit' })
}, 60000)
