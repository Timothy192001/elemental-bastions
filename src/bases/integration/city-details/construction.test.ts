import assert from 'node:assert/strict'
import { Box3, Mesh } from 'three'
import { zoneOf } from '../../layout/index.ts'
import { outpostWaypoints } from './plan.ts'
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
    const materials = new Set()
    world.scene.traverse((mesh) => {
      if (!(mesh instanceof Mesh) || mesh.name !== 'architectural-fittings') return
      assert.ok(mesh.geometry.index)
      materials.add(mesh.material)
      const { position, normal, uv, aHang, aGlow } = mesh.geometry.attributes
      for (const a of [position, normal, uv, aHang, aGlow]) assert.ok(a.array.every(Number.isFinite))
      assert.ok(aHang.array.some((v: number, i: number) => i % 4 === 3 && v > 0), 'wind anchors')
      assert.ok(aGlow.array.some((v: number) => v > 0), 'emissive fittings')
    })
    assert.equal(materials.size, 1, 'yard and both districts share the prop atlas')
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
      let height = 0
      for (const level of [1, 2, 3] as const) {
        world.place(i, { kind, level }, spawn)
        assert.equal(world.settlement.buildings.at(i)?.level, level)
        assert.ok(!clear(x, z), kind + ' blocks the walker')
        if (kind === 'tower' || kind === 'lodge' || kind === 'forge') {
          const plot = world.scene.getObjectByName(`outpost-plot-${i}`)!
          const top = new Box3().setFromObject(plot).max.y
          assert.ok(top > height, kind + ' gains height each tier')
          height = top
          if (level === 3) assert.ok(plot.getObjectByName('architectural-fittings'))
        }
      }
    }
    assert.equal(changes, 3 * plots.length)
    const saved = JSON.stringify(world.settlement.buildings)
    assert.deepEqual(readSettlement(saved), world.settlement.buildings)
    for (let i = -8; i <= 8; i++) {
      for (const z of [-5, 5]) assert.ok(clear(i, z), faction + ' walk around market ' + i + ',' + z)
      for (const x of [-1, 0, 1]) assert.ok(clear(x, i), 'central aisle')
      if (Math.abs(i) <= 5) for (const x of [-7.5, 7.5]) assert.ok(clear(x, i), 'market ends')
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
      const yard = zoneOf(world.plan.layout, 'training-ground').centre
      for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) {
        assert.ok(clear(yard.x + dx, yard.z + dz), 'open training sand')
      }
      const hearth = world.plan.places.fires.find((p) => p.kind === 'hearth')!
      const barrel = world.plan.props.find((p) => p.kind === 'barrel' && p.variant === 1 && Math.abs(p.x - hearth.x) < 2)!
      assert.ok(barrel && !clear(barrel.x, barrel.z), 'water barrel at the smithy')
      const routes = view === 'city' ? world.plan.waypoints : outpostWaypoints(world.plan)
      for (const w of routes) {
        // The smith and merchants stand inside their own workstation footprints.
        if (w.role !== 'smith' && w.role !== 'merchant') assert.ok(clear(w.x, w.z), view + ' ' + w.id)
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
