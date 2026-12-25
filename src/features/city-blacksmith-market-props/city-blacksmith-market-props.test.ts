// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/city-blacksmith-market-props/city-blacksmith-market-props.test.ts
// The shapes, the shader's lines, and all four real cities in both views: what is put where, that nobody's way is shut, the
// draw calls, and that everything is freed. The picture itself is lab/check.cjs.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createTheme } from '../../bases/city-details/street-props/index.ts'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { spawn } from '../../bases/integration/city-details/construction.ts'
import { outpostWaypoints } from '../../bases/integration/city-details/plan.ts'
import { distanceToSegment, polygonsOverlap } from '../../bases/layout/index.ts'
import { WALKER, buildShapes, pushOut, type Shape } from '../../bases/walker/index.ts'
import type { FeatureContext } from '../types.ts'
import { DRAW_CALLS, POOL, YardGoods, goodsShader } from './goods.ts'
import { paintGrain, SIZE } from './paint.ts'
import { FOOT, KINDS, OTHERS, arrange, footOf, type YardView } from './place.ts'
import plugin from './register.ts'
import { PAIRS, pairGeometry } from './shapes.ts'
import { CityYards } from './yards.ts'

const rest = async (): Promise<void> => undefined
const cityOf = async (faction: (typeof FACTION_IDS)[number], quality: 'low' | 'medium' = 'low'): Promise<CityWorld> => {
  const world = new CityWorld({ faction, seed: 1, quality, time: 'goldenHour' })
  assert.ok(await world.build(rest))
  return world
}

// ---- the picture: the same each time, no seam, something in each channel
{
  const a = paintGrain()
  assert.deepEqual(a, paintGrain())
  for (let c = 0; c < 4; c++) {
    const at = (x: number, y: number): number => a[(y * SIZE + x) * 4 + c]
    let [sum, inner, seam] = [0, 0, 0]
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      sum += at(x, y)
      const step = Math.abs(at(x, y) - at((x + 1) % SIZE, y))
      if (x === SIZE - 1) seam += step / SIZE
      else inner += step / (SIZE * (SIZE - 1))
    }
    assert.ok(sum / SIZE ** 2 > 90 && sum / SIZE ** 2 < 190, `channel ${c}: ${sum / SIZE ** 2}`)
    assert.ok(seam < inner * 2 + 6, `channel ${c}: a seam ${seam} ${inner}`)
  }
}

// ---- the shapes: on the ground, within their foot, no triangle without area, few enough for a phone
assert.deepEqual(PAIRS.flat().sort(), [...KINDS].sort())
for (const f of FACTION_IDS) for (const pair of PAIRS) {
  const g = pairGeometry(pair, createTheme(f, 1).colors)
  const { position, normal, uv, color, aFinish, aPart } = g.attributes
  assert.ok(g.index === null && [normal, uv, color, aFinish, aPart].every((a) => a.count === position.count))
  assert.ok([position, normal, uv, color, aFinish].every((a) => (a.array as Float32Array).every(Number.isFinite)), `${pair}`)
  pair.forEach((kind, i) => {
    const box = new THREE.Box3()
    const p = new THREE.Vector3()
    let n = 0
    for (let k = 0; k < position.count; k++) if (aPart.getX(k) === i) {
      box.expandByPoint(p.fromBufferAttribute(position as THREE.BufferAttribute, k))
      n++
    }
    const [hx, hz, h] = FOOT[kind]
    assert.ok(Math.abs(box.min.y) < 0.02, `${kind} stands on the ground: ${box.min.y}`)
    assert.ok(box.max.x <= hx + 0.02 && box.min.x >= -hx - 0.02 && box.max.z <= hz + 0.02 && box.min.z >= -hz - 0.02, `${kind} in its foot: ${JSON.stringify(box)}`)
    assert.ok(box.max.y <= h + 0.02 && box.max.y > h - 0.12, `${kind} height ${box.max.y}`)
    assert.ok(n / 3 > 150 && n / 3 < 1900, `${kind}: ${n / 3} triangles`)
  })
  const glows = Array.from({ length: aFinish.count }, (_, k) => aFinish.getZ(k)).some((v) => v > 0.5)
  assert.equal(glows, pair[0] === 'coals', 'only the forge glows')
  g.dispose()
}

// ---- the shader: every line finds its place
{
  const { vertexShader, fragmentShader } = THREE.ShaderLib.standard
  const s = { vertexShader, fragmentShader, uniforms: {} as Record<string, THREE.IUniform> }
  goodsShader(s, { uYgTime: { value: 0 } })
  for (const part of ['vYgUv = vec3', 'transformed *= 1.0 - step']) assert.equal(s.vertexShader.split(part).length, 2, part)
  for (const part of ['float roughnessFactor =', 'float metalnessFactor =', 'totalEmissiveRadiance += mix']) assert.equal(s.fragmentShader.split(part).length, 2, part)
  assert.ok(s.uniforms.uYgTime)
}

/** Every spot (40 cm apart) the walker can get to from where the hero arrives. */
function reach(shapes: readonly Shape[], half = 40, step = 0.4): Set<string> {
  const free = (i: number, k: number): boolean => {
    const [x, z] = [i * step, k * step]
    if (Math.abs(x) > half || Math.abs(z) > half) return false
    const at = pushOut(shapes, x, z, WALKER.radius)
    return at.x === x && at.z === z
  }
  const seen = new Set<string>()
  const todo: [number, number][] = [[Math.round(spawn.x / step), Math.round(spawn.z / step)]]
  assert.ok(free(...todo[0]))
  seen.add(todo[0].join())
  while (todo.length) {
    const [i, k] = todo.pop()!
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const id = `${i + a},${k + b}`
      if (seen.has(id) || !free(i + a, k + b)) continue
      seen.add(id)
      todo.push([i + a, k + b])
    }
  }
  return seen
}

// ---- four real cities, both views
for (const faction of FACTION_IDS) {
  const world = await cityOf(faction)
  const { plan } = world
  const { colliders, switchView, dispose } = world
  const bare = { outpost: buildShapes(world.colliders()), city: [] as Shape[] }
  world.switchView('city', { ...spawn })
  bare.city = buildShapes(world.colliders())
  world.switchView('outpost', { ...spawn })
  let ended = 0
  const yards = new CityYards(world, true, () => void ended++)
  for (const view of ['outpost', 'city'] as YardView[]) {
    const what = `${faction} ${view}`
    world.switchView(view, { ...spawn })
    const { goods, solids } = yards.now()
    assert.deepEqual(goods, arrange(plan, view, bare[view]), `${what}: always the same`)
    // every kind is there, and every yard has its own
    for (const k of KINDS) assert.ok(goods.some((g) => g.kind === k), `${what}: ${k}`)
    const has = (yard: string, ...kinds: string[]): boolean => kinds.every((k) => goods.some((g) => g.yard === yard && g.kind === k))
    assert.ok(has('forge', 'coals', 'tools', 'arms', 'barrel'), `${what}: forge`)
    assert.ok(has('market', 'cloth', 'amphorae', 'crates', 'barrel'), `${what}: market`)
    assert.ok(has('training', 'arms', 'shields', 'crates', 'barrel'), `${what}: training`)
    for (const pair of PAIRS) assert.ok(goods.filter((g) => pair.includes(g.kind)).length <= POOL)
    // nothing stands in anything, on a street, at a door, on other features' ground
    const feet = goods.map((g) => footOf(g))
    feet.forEach((a, i) => {
      const { kind } = goods[i]
      for (let j = 0; j < i; j++) assert.ok(!polygonsOverlap(a, feet[j]), `${what}: ${kind} in ${goods[j].kind}`)
      for (const s of bare[view]) assert.ok(!polygonsOverlap(a, s.pts.map(([x, z]) => ({ x, z }))), `${what}: ${kind} in the city's own`)
      for (const w of plan.layout.paths) for (const c of a) assert.ok(distanceToSegment(w.start, w.end, c.x, c.z) >= w.width / 2, `${what}: ${kind} on ${w.id}`)
      for (const o of OTHERS) for (const c of a) assert.ok(Math.hypot(c.x - o.x, c.z - o.z) >= o.r, `${what}: ${kind} at ${o.x},${o.z}`)
    })
    // whoever could be walked to still can be: only the ground right at the goods is taken
    const shapes = buildShapes(world.colliders())
    assert.equal(shapes.length, bare[view].length + goods.length)
    const own = buildShapes(solids)
    const now = reach(shapes)
    for (const id of reach(bare[view])) {
      if (now.has(id)) continue
      const [x, z] = id.split(',').map((n) => Number(n) * 0.4)
      const at = pushOut(own, x, z, WALKER.radius + 0.45)
      assert.ok(at.x !== x || at.z !== z, `${what}: ${x},${z} can no longer be reached`)
    }
    // the townsfolk keep their places and their ways
    const folk = view === 'city' ? plan.waypoints : outpostWaypoints(plan)
    for (const w of folk) {
      for (const id of [undefined, ...(w.links ?? [])]) {
        const to = folk.find((o) => o.id === id) ?? w
        for (let t = 0; t <= 1; t += 0.02) {
          const [x, z] = [w.x + (to.x - w.x) * t, w.z + (to.z - w.z) * t]
          const at = pushOut(own, x, z, 0.5)
          assert.ok(at.x === x && at.z === z, `${what}: in the way of ${w.id}`)
        }
      }
    }
    // the pools hold just these; a phone's city has no shadow to cast
    assert.ok(yards.goods.pools.every((m) => m.parent === yards.goods.group && m.count > 0))
    assert.equal(yards.goods.pools.reduce((n, m) => n + m.count, 0), goods.length)
    assert.equal(yards.goods.group.children.length, DRAW_CALLS - 1)
  }
  world.switchView('defend', { ...spawn })
  assert.ok(!yards.goods.group.visible && !yards.now().solids.length, 'the raid has its ground for itself')
  world.switchView('outpost', { ...spawn })
  assert.ok(yards.goods.group.visible)

  // away in a city that goes on (one), or with the city (the others)
  let told = 0
  world.onColliders = () => void told++
  if (faction === 'gale') {
    yards.dispose()
    assert.equal(told, 1)
    assert.equal(world.colliders().length, bare.outpost.length)
    assert.ok(world.colliders === colliders && world.switchView === switchView && world.dispose === dispose, 'its doors are its own again')
    world.dispose()
  } else {
    world.dispose()
    assert.equal(told, 0)
  }
  assert.equal(ended, 1)
  assert.equal(yards.goods.group.parent, null)
  yards.dispose()
  assert.equal(ended, 1)
}

// ---- with shadows: five draw calls and not one more, the fifth only for the shadow map; and all of it is freed
{
  const freed = new Set<unknown>()
  const goods = new YardGoods('flame', 1, { shadows: true, calm: false })
  const world = await cityOf('flame')
  const shapes = buildShapes(world.colliders())
  goods.set(arrange(world.plan, 'outpost', shapes))
  const meshes = goods.group.children as THREE.InstancedMesh[]
  assert.equal(meshes.length, DRAW_CALLS)
  assert.ok(DRAW_CALLS <= 5 && meshes.every((m) => m.isInstancedMesh))
  const casters = meshes.filter((m) => m.castShadow)
  assert.equal(casters.length, 1)
  const [caster] = casters
  const none = [] as unknown as Parameters<THREE.Object3D['onBeforeShadow']>
  assert.equal(caster.count, 0, 'not in the picture')
  caster.onBeforeShadow(...none)
  assert.equal(caster.count, 1)
  caster.onAfterShadow(...none)
  assert.equal(caster.count, 0)
  assert.ok(caster.boundingSphere!.radius > 5, 'and not culled for being none')
  goods.update(0.5)
  const things: { addEventListener(type: 'dispose', then: () => void): void }[] = meshes.flatMap((m) => [m, m.geometry, m.material as THREE.Material])
  const all = new Set(things)
  for (const t of all) t.addEventListener('dispose', () => void freed.add(t))
  goods.dispose()
  assert.equal(freed.size, all.size)
  world.dispose()
}

// ---- the plugin meets every city, and lets go when the mode ends and when it is taken out
{
  const { build } = CityWorld.prototype
  const ctx = {} as FeatureContext
  const off = plugin.mount!(ctx)!
  assert.notEqual(CityWorld.prototype.build, build)
  const first = await cityOf('stone')
  assert.ok(plugin.yards)
  plugin.update!(ctx, 0.1)
  plugin.onModeChange!(ctx, 'base')
  assert.ok(plugin.yards, 'the base menu lies over the city')
  const solids = first.colliders().length
  plugin.onModeChange!(ctx, 'menu')
  assert.equal(plugin.yards, null)
  assert.ok(first.colliders().length < solids)
  first.dispose()
  const second = await cityOf('tide')
  assert.ok(plugin.yards)
  second.dispose()
  assert.equal(plugin.yards, null)
  const third = await cityOf('gale')
  off()
  assert.equal(plugin.yards, null)
  assert.equal(CityWorld.prototype.build, build)
  third.dispose()
}

console.log('city-blacksmith-market-props: ok')
