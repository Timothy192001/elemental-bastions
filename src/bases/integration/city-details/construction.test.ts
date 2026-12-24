import assert from 'node:assert/strict'
import { FACTION_IDS } from '../../core/index.ts'
import { BaseWalker, WALKER, buildShapes, pushOut } from '../../walker/index.ts'
import { CityWorld } from './city.ts'
import { plots, readSettlement, spawn, structures, type Structure } from './construction.ts'

assert.deepEqual(readSettlement('bad json'), plots.map(() => null))
assert.deepEqual(readSettlement('[{"kind":"constructor","level":1},{"kind":"tower","level":4}]'), plots.map(() => null))
for (const faction of FACTION_IDS) {
  const world = new CityWorld({ faction, seed: 1, quality: 'low', time: 'goldenHour' })
  try {
    assert.ok(await world.build(async () => {}))
    assert.equal(world.view, 'outpost')
    const walker = new BaseWalker({ spawn, points: world.plan.points, colliders: world.colliders(), onPrompt() {}, onInteract() {} })
    let changes = 0
    world.onColliders = () => {
      walker.setColliders(world.colliders())
      changes++
    }
    const clear = (x: number, z: number) => {
      const p = pushOut(buildShapes(world.colliders()), x, z, WALKER.radius)
      return p.free && p.x === x && p.z === z
    }
    const baseline = world.colliders().length
    for (const [i, kind] of (Object.keys(structures) as Structure[]).entries()) {
      const { x, z } = plots[i]
      assert.ok(clear(x, z))
      world.place(i, { kind, level: 1 }, plots[i])
      assert.equal(world.settlement.buildings[i], null, 'never build over the player')
      for (const level of [1, 2, 3] as const) {
        world.place(i, { kind, level }, spawn)
        assert.equal(world.settlement.buildings.at(i)?.level, level)
        assert.ok(!clear(x, z), kind + ' blocks the walker')
      }
    }
    assert.equal(changes, 3 * plots.length)
    const saved = JSON.stringify(world.settlement.buildings)
    assert.deepEqual(readSettlement(saved), world.settlement.buildings)
    for (let i = -8; i <= 8; i++) {
      for (const z of [-5, 5]) assert.ok(clear(i, z), faction + ' walk around market ' + i + ',' + z)
      assert.ok(clear(0, i), 'central aisle')
    }
    for (const view of ['city', 'outpost'] as const) {
      world.switchView(view, walker.state)
      assert.equal(world.view, view)
      assert.equal(walker.state.x, spawn.x)
      assert.equal(walker.state.z, spawn.z)
      assert.equal(walker.orbit.yaw, spawn.yaw)
      for (const { x, z, label } of world.plan.points) {
        assert.equal(world.plan.heightAt(x, z), 0)
        assert.ok(clear(x, z), faction + ' ' + view + ' ' + label)
      }
      if (view === 'city') world.place(0, null, spawn)
      assert.equal(JSON.stringify(world.settlement.buildings), saved)
    }
    for (const [i, p] of plots.entries()) {
      world.place(i, null, spawn)
      assert.ok(clear(p.x, p.z))
    }
    assert.equal(world.colliders().length, baseline)
    // This corner of a merchant house is open ground in the camp.
    Object.assign(walker.state, { x: -34, z: -28.5 })
    world.switchView('city', walker.state)
    assert.ok(clear(walker.state.x, walker.state.z))
    assert.ok(Math.hypot(walker.state.x + 34, walker.state.z + 28.5) < 8)
    Object.assign(walker.state, { x: 3.6, z: 1.75 })
    world.switchView('outpost', walker.state)
    assert.ok(clear(walker.state.x, walker.state.z))
    console.log(faction + ' construction and view checks passed')
  } finally {
    world.dispose()
  }
}
