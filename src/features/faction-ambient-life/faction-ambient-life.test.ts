// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/faction-ambient-life/faction-ambient-life.test.ts
import assert from 'node:assert/strict'
// @ts-expect-error Node's own modules are not typed here
import { readdirSync, readFileSync } from 'node:fs'
import * as THREE from 'three'
// @ts-expect-error a plain script
import { BANNED } from '../../../docs/elemental-bases/ip-audit/safe.mjs'
import { composeCityScene } from '../../bases/city-details/district-composer/index.ts'
import { createCityAtmosphere, firePoint } from '../../bases/city-details/lighting-atmosphere/index.ts'
import { buildCityPerimeter, disposeFortressMaterials, perimeterFromLayout } from '../../bases/city-details/walls-gates-towers/index.ts'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { LIFE, wallFlags } from '../../bases/integration/city-details/living-city.ts'
import { outerQuarter, planCityDetails } from '../../bases/integration/city-details/plan.ts'
import type { FeatureContext } from '../types.ts'
import { hawkShape } from './birds.ts'
import { streamerShape } from './gale.ts'
import { AmbientLife, fluesOf, type World } from './life.ts'
import { BUDGET, CALM, driftCount, FAR_SMOKE, KETTLES, MOST_CALLS, STREAMER } from './looks.ts'
import { emberSpecks, findFlues, mixed, moteSpecks, planBirds, smokePlan, spraySpecks, streamerSpots, sunlitYards } from './places.ts'
import plugin from './register.ts'

const QUALITIES = ['low', 'medium', 'high'] as const
const by = <T>(a: T, b: T): number => Number(a) - Number(b)

// the lists: the same every time, and mixed so that any beginning of one is spread over the whole
{
  const list = Array.from({ length: 100 }, (_, i) => i)
  const m = mixed(list, 3)
  assert.deepEqual([...m].sort(by), list)
  assert.deepEqual(mixed(list, 3), m)
  assert.ok(m.slice(0, 35).some((v) => v < 20) && m.slice(0, 35).some((v) => v > 80))
}

// a chimney is found where one side of a roof stands higher, and nowhere else
{
  const plot = { kind: 'house', x: 10, y: 0, z: 50, yaw: Math.PI / 2, width: 8, depth: 7, height: 4 } as const
  // (turned a quarter: its x runs along -z, its z along x)
  const x = 10 - (7 - 1.2 - 0.16) * 0.16
  const z = (k: number): number => 50 - k * (8 - 1.2 - 0.16) * 0.27
  const ridge = [x, 5, z(1), x, 5, z(-1)]
  assert.equal(findFlues(ridge, [plot]).length, 0)
  const [f, ...more] = findFlues([...ridge, x, 6.4, z(-1)], [plot])
  assert.equal(more.length, 0)
  assert.ok(Math.abs(f.x - x) < 1e-6 && Math.abs(f.z - z(-1)) < 1e-6 && Math.abs(f.y - 6.4) < 1e-6)
  assert.equal(findFlues([...ridge, x, 6.4, z(-1)], [{ ...plot, kind: 'court' }]).length, 0)
}

/** As much of a `CityWorld` as the plugin meets, of the same parts. */
function city(faction: FactionId) {
  const plan = planCityDetails(faction, 1)
  const scene = new THREE.Scene()
  const air = createCityAtmosphere(scene, { faction, seed: 1, quality: 'low', places: plan.places })
  const outer = composeCityScene(outerQuarter(faction, 1, 'low'))
  scene.add(outer.group)
  const district = (height: number) => {
    const walls = buildCityPerimeter(perimeterFromLayout(plan.layout, { height, watchtowers: height > 5 ? 3 : 1, stairs: false, textureSize: 64, detail: 'lite' }))
    const root = new THREE.Group()
    scene.add(root)
    return { root, walls }
  }
  const districts = { outpost: district(5), city: district(9) }
  districts.city.root.visible = false
  return { world: { scene, plan, quality: 'medium', air, outer, districts } as unknown as World, scene, plan, air, outer, districts }
}

for (const faction of FACTION_IDS) {
  const { world, scene, plan, outer, districts } = city(faction)
  const { inner } = plan.layout.walls

  // ---- smoke: over real chimneys, and behind the nearest hills
  const flues = fluesOf(outer)
  assert.ok(flues.length >= 2, `${faction}: ${flues.length} chimneys`)
  const houses = outer.plan.districts.flatMap((d) => d.plots).filter((p) => p.solid)
  for (const f of flues) {
    assert.ok(f.y > 3.5 && f.y < 16, `${faction}: a chimney ${f.y} m high`)
    assert.ok(houses.some((p) => Math.hypot(p.x - f.x, p.z - f.z) < Math.max(p.width, p.depth) / 2), `${faction}: on a house`)
  }
  for (const q of QUALITIES) {
    const vents = smokePlan(flues, BUDGET[q].flues, BUDGET[q].far, 1)
    const near = vents.slice(0, -BUDGET[q].far)
    assert.ok(near.length <= BUDGET[q].flues && near.every((v) => flues.some((f) => f.x === v.x && f.y === v.y && f.z === v.z)))
    for (const v of vents.slice(-BUDGET[q].far)) assert.ok(Math.hypot(v.x, v.z - FAR_SMOKE.z) > 155, 'behind the crest')
  }

  // ---- birds: outside the walls, high, slow
  for (const q of QUALITIES) {
    const birds = planBirds(faction, 1, BUDGET[q].birds)
    assert.equal(birds.length, BUDGET[q].birds)
    assert.equal(new Set(birds.map((b) => `${b.x} ${b.z}`)).size, KETTLES.length)
    for (const b of birds) {
      assert.ok(Math.hypot(b.x, b.z) - b.radius * 1.16 > 32, `${faction}: overhead is taken`)
      assert.ok(b.y - 5 > 28 && Math.abs(b.turn) < 0.65)
    }
    assert.deepEqual(planBirds(faction, 1, BUDGET[q].birds), birds)
  }

  // ---- what each gives off, and where
  const embers = emberSpecks(plan.places.fires, plan.places.vents, 200, 1)
  assert.equal(embers.length, 200)
  const mouths = [...plan.places.fires.filter((f) => f.kind === 'brazier').map(firePoint), ...plan.places.vents]
  assert.ok(embers.every((e) => mouths.some((m) => m.x === e.x && m.y === e.y && m.z === e.z)), 'from a fire')
  assert.ok(embers.slice(0, 70).some((e) => e.kind) && embers.slice(0, 70).some((e) => !e.kind), 'fewer still leave none out')
  assert.equal(emberSpecks([], [], 10, 1).length, 0)

  const yards = sunlitYards(plan.layout.zones, 1)
  assert.ok(yards.length >= 8 && yards.every((y) => y.x > inner.minX && y.x < inner.maxX && y.z > inner.minZ && y.z < inner.maxZ))
  assert.equal(moteSpecks(yards, 90, 1).length, 90)

  for (const [view, d] of Object.entries(districts)) {
    const { walkways } = d.walls
    const height = view === 'city' ? 9 : 5
    const specks = spraySpecks(walkways, 200, 1)
    assert.equal(specks.length, 200)
    assert.ok(specks.every((s) => s.y >= height && s.y < height + 2.5), `${faction} ${view}: off the wall tops`)
    const sides = new Set(specks.map((s) => (s.x < inner.minX ? 'w' : s.x > inner.maxX ? 'e' : s.z < inner.minZ ? 'n' : s.z > inner.maxZ ? 's' : 'in')))
    assert.equal(sides.has('in'), false)
    assert.equal(sides.size, 4)
    for (const q of QUALITIES) {
      const spots = streamerSpots(walkways, LIFE[q].every, BUDGET[q].streamers)
      assert.ok(spots.length >= BUDGET[q].streamers * 0.6 && spots.length <= BUDGET[q].streamers, `${faction} ${view} ${q}: ${spots.length} ribbons`)
      const flags = wallFlags(walkways, LIFE[q].every)
      assert.ok(spots.every((s) => s.y > height && flags.every((f) => Math.hypot(f.x - s.x, f.z - s.z) > STREAMER.clear)), 'clear of the flags')
    }
  }

  // ---- the whole, put into a city and out again
  const before = new Set<THREE.Object3D>()
  scene.traverse((o) => before.add(o))
  for (const q of QUALITIES) {
    const life = new AmbientLife(world, q, false)
    let freed = 0
    for (const m of life.meshes) m.geometry.addEventListener('dispose', () => freed++)
    const added: THREE.Object3D[] = []
    scene.traverse((o) => { if (!before.has(o)) added.push(o) })
    assert.equal(added.length, life.meshes.length + 1)
    assert.equal(added.filter((o) => o instanceof THREE.Light).length, 0)
    assert.ok(life.meshes.every((m) => !m.castShadow && !m.receiveShadow))
    for (const m of life.meshes) {
      const g = m.geometry as THREE.InstancedBufferGeometry
      assert.ok(g.instanceCount > 0, `${faction}: ${(m.material as THREE.Material).name} is empty`)
      for (const [name, a] of Object.entries(g.attributes)) assert.ok(Array.from(a.array).every(Number.isFinite), `${faction}: ${name}`)
      // the clock, wind and light are the city's own objects: nothing to write in a frame
      const [mine, theirs] = [m, life.meshes[0]].map((o) => (o.material as THREE.ShaderMaterial).uniforms)
      for (const k of ['uTime', 'uFog', 'uSunCol', 'uWindDir']) assert.equal(mine[k], theirs[k])
    }
    const names = (): string[] => Object.keys(life.info().parts).sort()
    const own = { flame: ['ambient-ember'], tide: ['ambient-spray'], stone: ['ambient-mote'], gale: ['ambient-clouds', 'ambient-streamers'] }[faction]
    assert.deepEqual(names(), ['ambient-birds', 'city-smoke', ...own].sort())
    assert.ok(life.info().calls <= 4 && life.info().calls <= MOST_CALLS)
    assert.ok(life.info().triangles < 4000, `${life.info().triangles} triangles`)
    // the other district draws as many; a defended yard only what is in the sky
    districts.outpost.root.visible = false
    districts.city.root.visible = true
    assert.deepEqual(names(), ['ambient-birds', 'city-smoke', ...own].sort())
    districts.city.root.visible = false
    outer.group.visible = false
    assert.deepEqual(names(), faction === 'gale' ? ['ambient-birds', 'ambient-clouds'] : ['ambient-birds'])
    outer.group.visible = districts.outpost.root.visible = true
    if (q === 'low') life.dispose()
    else scene.remove(life.sky) // as a city does that empties its scene
    assert.ok(life.gone)
    assert.equal(freed, life.meshes.length)
    scene.traverse((o) => assert.ok(before.has(o), `left behind: ${o.name}`))
  }
}

// a phone pays for less, and Reduce motion for less and slower
for (const k of Object.keys(BUDGET.low) as (keyof typeof BUDGET.low)[]) assert.ok(BUDGET.low[k] < BUDGET.medium[k] && BUDGET.medium[k] < BUDGET.high[k], k)
assert.ok(driftCount('high', true) < driftCount('high', false) / 2 && CALM.pace < 1)

for (const g of [hawkShape(), streamerShape()]) {
  const n = g.getAttribute('position').count
  assert.ok(Array.from(g.index?.array ?? []).every((i) => i < n))
}
{
  const p = hawkShape().getAttribute('position')
  for (let i = 0; i < p.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, i + k))
    assert.ok(b.sub(a).cross(c.sub(a)).length() > 1e-4, 'no triangle without area')
  }
}

// ---- the plugin: meets a city as it is finished, leaves one alone that failed, and takes itself off again
{
  const proto = CityWorld.prototype
  const { build } = proto
  let whole = true
  proto.build = async () => whole
  const plain = proto.build
  const off = plugin.mount?.({} as FeatureContext)
  assert.notEqual(proto.build, plain)
  const { world, scene } = city('gale')
  const open = (): Promise<boolean> => proto.build.call(world as CityWorld, async () => undefined)
  whole = false
  await open()
  assert.equal(plugin.life, null, 'a city that was closed while it was built')
  whole = true
  assert.equal(await open(), true)
  const first = plugin.life
  assert.ok(first && first.sky.parent === scene)
  await open()
  assert.ok(first?.gone && plugin.life && plugin.life !== first, 'the last one only')
  scene.clear()
  assert.equal(plugin.life, null, 'gone with its city')
  // a city that is not as it was: it opens all the same
  const warn = console.warn
  let said = 0
  console.warn = () => void said++
  assert.equal(await proto.build.call({ scene, plan: world.plan, quality: 'low' } as unknown as CityWorld, async () => undefined), true)
  console.warn = warn
  assert.equal(said, 1)
  assert.equal(plugin.life, null)
  if (off) off()
  assert.equal(proto.build, plain)
  proto.build = build
}
disposeFortressMaterials()

// ---- original words only
const here = new URL('.', import.meta.url)
for (const f of (readdirSync(here, { recursive: true }) as string[]).filter((n) => /\.(ts|md|cjs)$/.test(n))) {
  for (const line of (readFileSync(new URL(f, here), 'utf8') as string).split('\n')) assert.ok(!BANNED.test(line), `${f}: ${line}`)
}

console.log('faction ambient life: ok')
