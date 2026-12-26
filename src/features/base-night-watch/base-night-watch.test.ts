// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/base-night-watch/base-night-watch.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { TIME_LOOKS, TIMES_OF_DAY } from '../../bases/city-details/lighting-atmosphere/presets.ts'
import { BONE, BONES, JOINT, RigSolver } from '../../bases/city-details/living-citizens/rig.ts'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { CityWalk } from '../../bases/hero/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { CITY_SEED, planCityDetails } from '../../bases/integration/city-details/plan.ts'
import { buildShapes, pushOut } from '../../bases/walker/index.ts'
import type { MotionInput } from '../../game/motion-types.ts'
import { fighter, TestHero } from '../hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../types.ts'
import plugin from './register.ts'
import type { Stride } from './stride.ts'
import { BEAT, Sentry, WALK, along, beatOf, distanceToWay, duskOf, onDuty, swing, waver, wayOf } from './rules.ts'

// ---- the hour: out from twilight to the end of the night, whichever way the day goes
{
  const lamps = (t: (typeof TIMES_OF_DAY)[number]): number => TIME_LOOKS[t].lamps
  for (const was of [false, true]) assert.deepEqual(TIMES_OF_DAY.filter((t) => onDuty(lamps(t), was)), ['twilight', 'night'])
  assert.equal(duskOf(lamps('midday')), 0)
  assert.equal(duskOf(lamps('goldenHour')), 0, 'nothing is warmed before dusk')
  assert.equal(duskOf(lamps('twilight')), 1)
}

// ---- the beats, in every faction's yard as its plan has it
for (const f of FACTION_IDS) {
  const { layout } = planCityDetails(f, CITY_SEED)
  const { inner } = layout.walls
  for (const side of [1, -1] as const) {
    const open = beatOf(inner, side, [], [])!
    assert.ok(open.length > BEAT.most - 2 && open.length <= BEAT.most)
    const box = { kind: 'box', minX: side * 34.5 - 2, maxX: side * 34.5 + 2, minZ: 24, maxZ: 28, height: 3 } as const
    const shapes = buildShapes([box])
    const way = beatOf(inner, side, shapes, [])!
    const p = { x: 0, z: 0, yaw: 0 }
    for (let s = 0; s <= way.length; s += 0.2) {
      along(way, s, p)
      assert.ok(p.x * side > BEAT.gate - 0.1 && Math.abs(p.x) < inner.maxX - 1 && Math.abs(p.z) < inner.maxZ - 1, `${f}: inside the walls, off the gate road`)
      const o = pushOut(shapes, p.x, p.z, 0.45)
      assert.ok(Math.hypot(o.x - p.x, o.z - p.z) < 1e-6, `${f}: round what is built in the way`)
    }
    assert.equal(beatOf(inner, side, buildShapes([{ kind: 'box', minX: -50, maxX: 50, minZ: -50, maxZ: 50, height: 3 }]), []), null)
  }
}

// ---- the walk: smooth, to both ends, never through the player
{
  const way = beatOf({ minX: -37, maxX: 37, minZ: -40, maxZ: 40 }, 1, [], [])!
  for (const dt of [1 / 30, 1 / 60]) {
    const s = new Sentry(way)
    let ends = 0
    let was = { x: s.x, z: s.z, yaw: s.yaw, speed: s.speed, heading: s.heading as number }
    for (let t = 0; t < 180; t += dt) {
      s.step(dt, null)
      const moved = Math.hypot(s.x - was.x, s.z - was.z)
      assert.ok(moved <= WALK.pace * dt * 1.01, 'no jump')
      assert.ok(Math.abs(Math.atan2(Math.sin(s.yaw - was.yaw), Math.cos(s.yaw - was.yaw))) <= WALK.turn * dt + 1e-9)
      assert.ok(Math.abs(s.speed - was.speed) <= WALK.gain * 3 * dt + 1e-9)
      if (moved > 1e-4) assert.ok(((s.x - was.x) * Math.sin(s.yaw) + (s.z - was.z) * Math.cos(s.yaw)) / moved > 0.7, 'they look where they go')
      if (s.heading !== was.heading) ends++
      was = { x: s.x, z: s.z, yaw: s.yaw, speed: s.speed, heading: s.heading }
    }
    assert.ok(ends >= 2, `${ends} ends in three minutes`)
  }
  const s = new Sentry(way)
  s.stand(20)
  for (let i = 0; i < 90; i++) s.step(1 / 30, null)
  const player = { x: s.x + Math.sin(s.yaw) * 2.6, z: s.z + Math.cos(s.yaw) * 2.6 }
  for (let i = 0; i < 300; i++) s.step(1 / 30, player)
  assert.ok(s.speed === 0 && Math.hypot(s.x - player.x, s.z - player.z) > 1, 'they stop before the player')
  for (let i = 0; i < 60; i++) s.step(1 / 30, null)
  assert.ok(s.speed > 0.9, 'and go on')
  const near = { x: s.x, z: s.z }
  s.take(wayOf([{ x: near.x - 9, z: near.z }, { x: near.x, z: near.z + 0.2 }, { x: near.x + 9, z: near.z }]))
  assert.ok(Math.hypot(s.x - near.x, s.z - near.z) < 0.3, 'on a new way they go on from where they are')
}
assert.deepEqual([waver(3, 1, true), swing(5, 1, 3, 0, true)], [1, 0], 'Reduce motion: a still flame, a still lantern')

// ---- in a real base
const original = CityWorld.prototype.build
const { solve } = RigSolver.prototype
const { update: heroWalk } = CityWalk.prototype
const ctx = { mode: 'city', paused: false } as FeatureContext
const off = plugin.mount!(ctx)
{
  const world = new CityWorld({ faction: 'stone', seed: CITY_SEED, quality: 'low', time: 'midday' })
  assert.ok(await world.build(async () => {}))
  const watch = plugin.watch!
  assert.ok(watch)
  assert.equal(world.scene.getObjectByName('base-night-watch'), watch.group)
  // (the city's own step wants a renderer: here only the air goes on, which is all the watch reads)
  const air = world['air']
  const camera = new THREE.PerspectiveCamera(60, 2, 0.1, 300)
  camera.position.set(0, 3, 20)
  camera.lookAt(0, 1, -40)
  const player = { x: 0, z: 15 }
  const step = (dt: number): void => {
    air.update(dt, camera.position)
    watch['step'](dt, player, camera)
  }
  const lights = watch['lights']
  assert.equal(lights.length, watch.info().lights)
  const before = lights.length
  for (let i = 0; i < 30; i++) step(1 / 30)
  assert.deepEqual([watch.info().out.length, watch.group.visible, world.people().length], [0, false, world['active'].citizens!.colliders().length + world['active'].life!.colliders().length], 'nobody by day')

  const colour = (): number[] => lights.filter((l) => l.intensity > 0).map((l) => l.color.b / l.color.r)
  air.setTimeOfDay('night', 2)
  for (let i = 0; i < 400; i++) step(1 / 30)
  const info = watch.info()
  assert.equal(info.out.length, 2, 'two guards')
  assert.ok(info.citizens === 2 && info.draws <= 2 && info.lanterns.every((l) => l > 0.85), JSON.stringify(info))
  assert.ok(info.beats.every((b) => b >= BEAT.least))
  assert.ok(info.out[0].x * info.out[1].x < 0, 'one on each side of the yard')
  const { inner } = world.plan.layout.walls
  const shapes = buildShapes(world.colliders())
  for (let i = 0; i < 1800; i++) {
    step(1 / 30)
    for (const [k, g] of watch.posts.entries()) {
      const { x, z } = g.sentry
      assert.ok(distanceToWay(g.way!, x, z) < 1e-6)
      assert.ok(Math.min(inner.maxX - Math.abs(x), inner.maxZ - Math.abs(z)) <= BEAT.far + 0.01, 'along the walls')
      const o = pushOut(shapes, x, z, 0.4)
      assert.ok(Math.hypot(o.x - x, o.z - z) < 1e-6, 'through nothing')
      // the lantern is in the hand: before them, to their left, at the height of the hip
      const hand = watch['guards'].hand(k, new THREE.Vector3())
      const [dx, dz] = [hand.x - x, hand.z - z]
      const [ahead, left] = [dx * Math.sin(g.sentry.yaw) + dz * Math.cos(g.sentry.yaw), dx * Math.cos(g.sentry.yaw) - dz * Math.sin(g.sentry.yaw)]
      assert.ok(ahead > 0.1 && ahead < 0.55 && left > 0.15 && left < 0.5 && hand.y > 0.95 && hand.y < 1.35, `hand ${ahead} ahead, ${left} left, ${hand.y} high`)
    }
  }
  assert.equal(world.people().length, world['active'].citizens!.colliders().length + world['active'].life!.colliders().length + 2, 'the walker steps round them')

  // the yard's own light is warmer than the city sets it, and does not go on getting warmer
  const warm = colour()
  assert.ok(warm.length > 0)
  for (let i = 0; i < 60; i++) step(1 / 30)
  const later = colour()
  air.update(1e-4, camera.position)
  const plain = colour()
  assert.ok(warm.every((v, i) => v < plain[i] * 0.9), `${warm} against ${plain}`)
  assert.ok(warm.every((v, i) => Math.abs(v - later[i]) < 0.02))
  assert.equal(lights.length, before, 'no light is added')

  // something is built in the way
  const box = { kind: 'box', minX: 34, maxX: 37, minZ: 24, maxZ: 28, height: 3 } as const
  world['still'].push(box)
  watch['stale'] = true
  step(1 / 30)
  const [solid] = buildShapes([box])
  const p = { x: 0, z: 0, yaw: 0 }
  for (const { way } of watch.posts) for (let s = 0; s < way!.length; s += 0.3) {
    along(way!, s, p)
    assert.ok(pushOut([solid], p.x, p.z, 0.45).x === p.x)
  }

  // ---- the recorded walk: no seam, and the foot that is down stays where it is
  {
    const { stride, figures } = watch['guards'] as unknown as { stride: Stride; figures: { outfit: { height: number } }[] }
    assert.ok(stride.time > 0.6 && stride.time < 1.9, `a stride takes ${stride.time} s`)
    const size = BONES.length * 12
    const [a, b] = [new Float32Array(size), new Float32Array(size)]
    const ankle = (m: Float32Array): number[] => [0, 1, 2].map((k) => {
      const o = BONE.footL * 12 + k * 4
      const j = JOINT.footL
      return m[o] * j[0] + m[o + 1] * j[1] + m[o + 2] * j[2] + m[o + 3]
    })
    const tall = figures[0].outfit.height
    const on = WALK.pace * stride.time / 120
    let [least, most] = [Infinity, 0]
    let [slid, down] = [0, 0]
    for (let k = 0; k < 120; k++) {
      stride.play(k / 120, 0.5, 1, 0, a, 0)
      stride.play((k + 1) / 120, 0.5, 1, 0, b, 0)
      const moved = Math.hypot(...a.map((v, i) => v - b[i]))
      ;[least, most] = [Math.min(least, moved), Math.max(most, moved)]
      const [p, q] = [ankle(a), ankle(b)]
      if (p[1] > 0.1 || q[1] > 0.1) continue
      down++
      slid += Math.abs((q[2] - p[2]) * tall + on)
    }
    assert.ok(most < least * 8, `it runs evenly through its seam: ${least}..${most}`)
    assert.ok(down > 30 && slid / down < on * 0.35, `the foot slides ${(slid / down / on).toFixed(2)} of the way`)
    stride.play(0, 0, 0, 7.99, a, 0)
    stride.play(0, 0, 0, 8.01, b, 0)
    assert.ok(Math.hypot(...a.map((v, i) => v - b[i])) < 0.05, 'nor has the stand a seam')
  }

  // ---- what a tick costs: the hero's motion graph, counted as `motion-graph.test.ts` counts it, and the watch beside it
  const node = (globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }).process
  const hero = new TestHero(fighter('fire'), true)
  let input!: MotionInput
  const { body, place } = hero.drive
  body.update = (_, value) => void (input = value)
  hero.frame(1)
  delete (body as Partial<typeof body>).update
  const graph = (i: number): void => {
    input.vz = 1.2 + 0.4 * Math.sin(i / 40)
    place.z += input.vz / 60
    body.graph.update(1 / 60, input, place)
  }
  const cost = (each: (i: number) => void): number => {
    for (let i = 0; i < 6000; i++) each(i)
    const kept: number[] = []
    for (let k = 0; k < 15; k++) {
      const heap = node.memoryUsage().heapUsed
      for (let i = 0; i < 480; i++) each(i)
      kept.push((node.memoryUsage().heapUsed - heap) / 480)
    }
    return kept.sort((x, y) => x - y)[7]
  }
  const alone = cost(graph)
  const both = cost((i) => {
    graph(i)
    watch['step'](1 / 60, player, camera)
  })
  console.log(`motion graph ${alone.toFixed(0)} bytes a tick, with the night watch ${both.toFixed(0)} (limit 6,000)`)
  assert.ok(alone > 0 && both > 0 && both < 6000)

  // ---- they do not come or go before the player's eyes
  air.setTimeOfDay('dawn', 0.5)
  const [first] = watch.posts
  const stare = (): void => {
    camera.position.set(first.sentry.x * 0.7, 2, first.sentry.z * 0.7)
    camera.lookAt(first.sentry.x, 1, first.sentry.z)
  }
  for (let i = 0; i < 90; i++) {
    stare()
    step(1 / 30)
  }
  assert.ok(first.out, 'somebody who is watched stays')
  camera.lookAt(camera.position.x * 2 - first.sentry.x, 1, camera.position.z * 2 - first.sentry.z)
  for (let i = 0; i < 3; i++) step(1 / 30)
  assert.ok(!first.out, 'and is gone behind the player\'s back')

  // ---- not in the Giant City
  air.setTimeOfDay('night', 0)
  for (let i = 0; i < 300; i++) step(1 / 30)
  assert.equal(watch.info().out.length, 2)
  world.switchView('city', player)
  step(1 / 30)
  assert.ok(!watch.group.visible)

  assert.ok(RigSolver.prototype.solve === solve && CityWalk.prototype.update === heroWalk, 'nobody else\'s walk is touched')
  plugin.onModeChange!(ctx, 'menu')
  assert.ok(!plugin.watch && !world.scene.getObjectByName('base-night-watch'))
  for (const door of ['people', 'place', 'update', 'dispose']) assert.ok(!Object.hasOwn(world, door), `${door} is the city's own again`)
  world.dispose()
}
{
  // open at night: on duty from the first frame. A visit has none
  const world = new CityWorld({ faction: 'gale', seed: CITY_SEED, quality: 'low', time: 'night' })
  assert.ok(await world.build(async () => {}))
  const camera = new THREE.PerspectiveCamera(60, 2, 0.1, 300)
  plugin.watch!['step'](1 / 30, { x: 0, z: 15 }, camera)
  assert.equal(plugin.watch!.info().out.length, 2)
  world.dispose()
  assert.ok(world.scene.children.length === 0)
  Object.assign(ctx, { mode: 'visit' })
  plugin.onModeChange!(ctx, 'visit')
  const other = new CityWorld({ faction: 'tide', seed: CITY_SEED, quality: 'low', time: 'night' })
  assert.ok(await other.build(async () => {}))
  assert.equal(plugin.watch, null)
  other.dispose()
}
if (off) off()
assert.equal(CityWorld.prototype.build, original)
console.log('base-night-watch: ok')
