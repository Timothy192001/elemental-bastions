import assert from 'node:assert/strict'
import { Group, InstancedMesh, Matrix4 } from 'three'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { CityWalk } from '../../bases/hero/index.ts'
import { fighter, TestHero } from '../hero-locomotion-polish/testing.ts'
import { corners, duration, pose, schedule, skyline } from './rules.ts'
import { scenery } from './scenery.ts'
import { Cycle, interval, joints } from './motion.ts'
import plugin from './register.ts'
import type { FeatureContext } from '../types.ts'

declare function test(name: string, check: () => void | Promise<void>): void

test('mirrored corners leave the avenue, spawn and plaza open through a full circuit', () => {
  for (const faction of FACTION_IDS) for (let seed = 0; seed < 16; seed++) {
    const layout = starterBaseLayout(faction, seed)
    const c = corners(layout)
    assert.equal(c.stalls.length, 3)
    for (const s of c.stalls) assert.equal(s.x * c.m, 29)
    const p = pose()
    for (let frame = 0; frame < 600; frame++) for (let i = 0; i < 4; i++) {
      schedule(c, i, frame / 30, p)
      assert.ok(Math.abs(p.x) > 14 && Math.abs(p.x) < layout.walls.inner.maxX - 1)
      assert.ok(Math.abs(p.z) < layout.walls.inner.maxZ - 1)
      if (i < 2) for (const stall of c.stalls) assert.ok(Math.abs(p.x - stall.x) > 2)
      else assert.ok(layout.solids.some(s => s.id.startsWith('dummy') &&
        Math.abs(s.area[0].z + s.area[2].z - 2 * p.z) < 0.001 &&
        Math.abs((s.area[0].x + s.area[2].x) / 2 - p.x - c.t * 1.05) < 0.001))
    }
  }
})

test('seeded landmarks clear the outer walls and gate road, with four distinct crowns', () => {
  const crowns = new Set()
  for (const f of FACTION_IDS) {
    const towers = skyline(f, 7)
    assert.deepEqual(towers, skyline(f, 7))
    assert.ok(towers[0].height !== skyline(f, 8)[0].height)
    crowns.add(towers[0].style.crown)
    for (const t of towers) {
      assert.ok(Math.abs(t.x) - t.width / 2 > 12)
      assert.ok(Math.max(Math.abs(t.x), Math.abs(t.z)) - t.width > 80)
      assert.ok(t.style.tiers >= 3 && t.height >= 20)
    }
  }
  assert.equal(crowns.size, 4)
})

test('all elevated scenery stays outside the centre, marks use depth offset', () => {
  const root = new Group()
  const clear = scenery(root, corners(starterBaseLayout('stone', 5)), 'stone', 5)
  assert.ok(root.children.length <= 7)
  const matrix = new Matrix4()
  for (const mesh of root.children) {
    if (!(mesh instanceof InstancedMesh)) throw Error('unbatched detail')
    if (mesh.material.transparent) {
      assert.ok(mesh.material.polygonOffset && !mesh.material.depthWrite)
      continue
    }
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix)
      assert.ok(Math.abs(matrix.elements[12]) > 13)
    }
  }
  clear()
})

test('visitor follows a smooth loop, sentry scans, recruits alternate strikes and recovery', () => {
  const c = corners(starterBaseLayout('gale', 1))
  const p = pose()
  schedule(c, 0, 0, p)
  const start = p.x
  assert.ok(p.speed > 1)
  schedule(c, 0, 20, p)
  assert.equal(p.x, start)
  schedule(c, 1, 1, p)
  assert.ok(p.speed === 0 && p.look > 0)
  for (const [time, step] of [[0.1, 0], [0.8, -1], [1, 1], [2, -1]]) {
    schedule(c, 2, time, p)
    assert.equal(p.step, step)
  }
  schedule(c, 3, 0, p)
  assert.equal(p.step, 1)
})

test('four sampled rigs share one library and stay below 6000 bytes per tick', () => {
  const node = (globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }).process
  const c = corners(starterBaseLayout('flame', 7))
  const lib = fighter('fire')
  const cast = [0, 1, 2, 3].map(i => new TestHero(lib, i < 2))
  const p = pose()
  const nodes = cast.map(h => joints(h.holder.children[0]))
  const cycles = cast.slice(0, 3).map(({ holder, drive, state }, i) => {
    const walk = new CityWalk()
    const cycle = new Cycle(nodes[i], i)
    for (let j = -16; j < cycle.count; j++) {
      schedule(c, i, (j + cycle.count) * interval, p)
      holder.position.set(p.x, 0, p.z)
      holder.rotation.y = p.yaw
      holder.updateMatrixWorld(true)
      state.speed = p.speed
      state.lookYaw = p.look
      state.comboDur = duration
      state.comboStep = p.step
      state.comboT = p.elapsed
      drive.follow(holder.matrixWorld.elements, interval)
      drive.update(interval, state)
      walk.update(interval, drive.body, state)
      if (j >= -6) cycle.record(nodes[i], j < 0 ? cycle.count + j + 6 : j)
    }
    cycle.closeLoop()
    return cycle
  })
  cycles.push(cycles[2])
  let time = 0
  function run(n: number) {
    for (let j = 0; j < n; j++) {
      time += 1 / 60
      for (let i = 0; i < cast.length; i++) {
        schedule(c, i, time, p)
        const holder = cast[i].holder
        holder.position.set(p.x, 0, p.z)
        holder.rotation.y = p.yaw
        cycles[i].play(nodes[i], i, time)
      }
    }
  }
  run(1800)
  const samples = []
  for (let i = 0; i < 9; i++) {
    const before = node.memoryUsage().heapUsed
    run(240)
    samples.push((node.memoryUsage().heapUsed - before) / 240)
  }
  const median = samples.sort((a, b) => a - b)[4]
  console.log('Motion graph bytes per tick', median)
  assert.ok(median < 6000)
})

test('headless builds mount in the correct district and release on leave and world disposal', async () => {
  const original = CityWorld.prototype.build
  const ctx = { mode: 'city', paused: false } as FeatureContext
  const off = plugin.mount!(ctx)
  try {
    for (const mode of ['city', 'visit']) {
      Object.assign(ctx, { mode })
      const world = new CityWorld({ faction: 'stone', seed: 4, quality: 'low', time: 'goldenHour' })
      assert.ok(await world.build(async () => {}))
      if (mode === 'visit') world.switchView('city', { x: 0, z: 15 })
      plugin.update!(ctx, 0.05)
      const root = world.scene.getObjectByName('courtyard-watch')
      assert.ok(root && !root.getObjectByName('courtyard-resident-0'))
      assert.equal(root?.parent?.name, mode === 'visit' ? 'city' : 'outpost')
      assert.ok(root?.parent?.visible)
      if (mode === 'city') {
        plugin.onModeChange!(ctx, 'menu')
        assert.equal(root?.parent, null)
      }
      world.dispose()
      assert.equal(root?.parent, null)
    }
  } finally {
    if (off) off()
  }
  assert.equal(CityWorld.prototype.build, original)
})
