// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/base-tier-upgrades/base-tier-upgrades.test.ts
// All four real bases at each tier: what is added, that nobody's way is shut, what it costs, that it follows the base's
// views, and that everything is freed. The picture itself is lab/check.cjs.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createTheme } from '../../bases/city-details/street-props/index.ts'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { plots } from '../../bases/integration/city-details/construction.ts'
import { distanceToSegment } from '../../bases/layout/index.ts'
import { WALKER, buildShapes, pushOut } from '../../bases/walker/index.ts'
import type { FeatureContext } from '../types.ts'
import { paintGrain, worksShader } from './looks.ts'
import plugin from './register.ts'
import { FOOT, OTHERS, REACH, WALK, arrange, awningOf, tierOf, walkways, type Tier } from './rules.ts'
import { floorGeometry, paletteOf } from './shapes.ts'
import { DRAW_CALLS, TierYard, stallsOf } from './yard.ts'

const rest = async (): Promise<void> => undefined
const TIERS: readonly Tier[] = [1, 2, 3]

// ---- the tiers by the Citadel's level: never back, and a level that cannot be read is a starter's
assert.deepEqual(Array.from({ length: 10 }, (_, i) => tierOf(i + 1)), [1, 1, 1, 2, 2, 2, 2, 3, 3, 3])
for (const junk of [undefined, null, NaN, 'x', -3, {}]) assert.equal(tierOf(junk), 1)

// ---- the picture and the shader
assert.deepEqual(paintGrain(), paintGrain())
{
  const { vertexShader, fragmentShader } = THREE.ShaderLib.standard
  const s = { vertexShader, fragmentShader, uniforms: {} as Record<string, THREE.IUniform> }
  worksShader(s, { uTime: { value: 0 }, uLamps: { value: 0 }, uFogK: { value: 0 } })
  for (const part of ['transformed += aSway', 'vBtFinish = aFinish']) assert.equal(s.vertexShader.split(part).length, 2, part)
  for (const part of ['float roughnessFactor =', 'float metalnessFactor =']) assert.equal(s.fragmentShader.split(part).length, 2, part)
}

// ---- an awning clears everybody's head, and the camera's usual height over it
for (const scale of [1, 1.35]) {
  const a = awningOf(scale)
  assert.ok(a.low - 0.35 > 2.05 && a.high > a.low && a.front > a.back + 1)
}

const triangles = (g: THREE.BufferGeometry): number => (g.index?.count ?? g.attributes.position?.count ?? 0) / 3
const meshes = (y: TierYard): THREE.Mesh[] => y.group.children as THREE.Mesh[]

for (const faction of FACTION_IDS) {
  const world = new CityWorld({ faction, seed: 1, quality: 'low', time: 'goldenHour' })
  assert.ok(await world.build(rest))
  const { layout } = world.plan
  const bare = world.colliders().length
  const own = { colliders: world.colliders, switchView: world.switchView, dispose: world.dispose }
  const shapes = buildShapes(world.colliders())
  let told = 0
  world.onColliders = () => void told++

  // ---- the pure plan
  const stands = TIERS.map((t) => arrange(world.plan, t, shapes))
  assert.equal(stands[0].length, 0)
  assert.equal(walkways(layout, 1, shapes).length, 0)
  assert.deepEqual(stands[1].map((s) => s.kind), Array(4).fill('lantern'), `${faction}: a lantern for each corner`)
  assert.deepEqual(new Set(stands[1].map((s) => `${Math.sign(s.x)} ${Math.sign(s.z)}`)).size, 4)
  assert.deepEqual(stands[2].slice(0, 4), stands[1], 'what stands at tier 2 stays where it is')
  for (const kind of ['brazier', 'banner'] as const) assert.equal(stands[2].filter((s) => s.kind === kind).length, 4, `${faction}: ${kind}s`)
  assert.deepEqual(arrange(world.plan, 3, shapes), stands[2], 'the same each time')
  for (const s of stands[2]) {
    const { r } = FOOT[s.kind]
    const say = `${faction} ${s.kind} ${s.x.toFixed(1)}, ${s.z.toFixed(1)}`
    assert.ok(OTHERS.every((o) => Math.hypot(o.x - s.x, o.z - s.z) >= o.r + r), `${say}: another feature's ground`)
    assert.ok(plots.every((o) => Math.hypot(o.x - s.x, o.z - s.z) >= 3.6 + r), `${say}: a building plot`)
    assert.ok(layout.paths.every((p) => distanceToSegment(p.start, p.end, s.x, s.z) > p.width / 2 + r), `${say}: a street`)
    // one gets round it on every side
    for (let i = 0; i < 16; i++) {
      const [x, z] = [s.x + Math.sin((i * Math.PI) / 8) * (r + WALKER.radius + 0.02), s.z + Math.cos((i * Math.PI) / 8) * (r + WALKER.radius + 0.02)]
      const at = pushOut(shapes, x, z, WALKER.radius)
      assert.ok(at.free && at.x === x && at.z === z, `${say}: shut in`)
    }
  }
  assert.ok(REACH >= 1)
  const [two, three] = [walkways(layout, 2, shapes), walkways(layout, 3, shapes)]
  assert.ok(two.length > 200 && two.every((s) => s.what === 'flag'))
  assert.ok(three.filter((s) => s.what === 'flag').length > two.length && three.some((s) => s.what === 'band') && three.some((s) => s.what === 'line'))
  for (const s of three) assert.ok(layout.paths.some((p) => distanceToSegment(p.start, p.end, s.x, s.z) <= Math.max(WALK.avenue, WALK.street) + WALK.band + 0.5), 'stones lie on the ways')

  // ---- the ground is wound upward and holds only numbers
  {
    const g = floorGeometry(faction, three, 3, paletteOf(createTheme(faction, 1)))!
    const { position } = g.attributes
    assert.ok([...Object.values(g.attributes)].every((a) => (a.array as Float32Array).every(Number.isFinite)))
    const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
    for (let i = 0; i < g.index!.count; i += 3) {
      const [p, q, r] = [a, b, c].map((v, k) => v.fromBufferAttribute(position as THREE.BufferAttribute, g.index!.getX(i + k)).clone())
      assert.ok(q.sub(p).cross(r.sub(p)).y > 0, `${faction}: triangle ${i / 3} faces the ground, or has no area`)
    }
    g.dispose()
  }

  // ---- in the city
  const freed: string[] = []
  let ended = 0
  const yard = new TierYard(world, 1, false, () => void ended++)
  const watch = (): void => meshes(yard).forEach((m) => m.geometry.addEventListener('dispose', () => freed.push(m.name)))
  assert.equal(yard.group.children.length, 3)
  assert.ok(meshes(yard).every((m) => !m.visible), 'tier 1 draws nothing: the yard is open earth')
  assert.equal(world.colliders().length, bare)
  yard.update(0.1)

  assert.equal(stallsOf(world).length, 4, 'the four stalls of the outpost are found')
  yard.setTier(2)
  assert.ok(told > 0, 'the walker hears of it')
  assert.equal(world.colliders().length, bare + 4)
  assert.ok(meshes(yard).every((m) => m.visible))
  const before = meshes(yard).map((m) => triangles(m.geometry))
  watch()
  yard.setTier(3)
  assert.equal(freed.length, 3, 'the shapes of the tier before are freed')
  assert.equal(world.colliders().length, bare + 12)
  meshes(yard).forEach((m, i) => {
    assert.ok(triangles(m.geometry) > before[i], `${m.name} grows`)
    for (const [n, a] of Object.entries(m.geometry.attributes)) assert.ok((a.array as Float32Array).every(Number.isFinite), `${m.name} ${n}`)
  })
  assert.ok(meshes(yard).reduce((n, m) => n + triangles(m.geometry), 0) < 40000, 'light enough for a phone')
  // one call each, and one into the sun's shadow map
  assert.ok(meshes(yard).every((m) => !Array.isArray(m.material)) && meshes(yard).length + 1 === DRAW_CALLS && DRAW_CALLS <= 6)
  let lights = 0
  yard.group.traverse((o) => { if (o instanceof THREE.Light) lights++ })
  assert.equal(lights, 0)

  // ---- its views
  const player = { x: 0, z: 15 }
  world.switchView('city', player)
  assert.ok(meshes(yard).every((m) => !m.visible))
  yard.setTier(2)
  assert.equal(yard.tier, 3, 'laid out on coming back')
  world.switchView('outpost', player)
  assert.equal(yard.tier, 2)
  assert.equal(world.colliders().length, bare + 4)
  yard.setTier(3)
  if (faction === 'tide') {
    const kept = yard.stands.length
    world.switchView('defend', player)
    assert.deepEqual(meshes(yard).map((m) => m.visible), [true, false, false], 'only the stones on the ground while the walls are held')
    assert.ok(kept === 12)
    world.switchView('outpost', player)
  }

  // ---- taken out of a city that goes on, and gone with one that is closed
  watch()
  freed.length = 0
  yard.dispose()
  yard.dispose()
  yard.setTier(2)
  assert.equal(ended, 1)
  assert.equal(freed.length, 3)
  assert.ok(!world.scene.children.includes(yard.group))
  assert.equal(world.colliders().length, bare)
  assert.ok(world.colliders === own.colliders && world.switchView === own.switchView && world.dispose === own.dispose, 'the city has its own doors back')
  const last = new TierYard(world, 3, true, () => void ended++)
  world.dispose()
  assert.equal(ended, 2)
  assert.ok(!last.group.parent)
}

// ---- the plugin: only the player's own base, at the Citadel's level; nothing left behind
{
  const { build } = CityWorld.prototype
  const page: { mode: string; level: unknown } = { mode: 'city', level: 9 }
  const ctx = {
    get mode() { return page.mode },
    hook: () => ({ profile: { levels: { 'citadel-vault': page.level } } }),
  } as unknown as FeatureContext
  const off = plugin.mount!(ctx) as () => void
  const open = async (): Promise<CityWorld> => {
    const w = new CityWorld({ faction: 'gale', seed: 1, quality: 'low', time: 'midday' })
    await w.build(rest)
    return w
  }
  const mine = await open()
  assert.equal(plugin.yard?.tier, 3)
  plugin.update!(ctx, 0.016)
  mine.dispose()
  assert.equal(plugin.yard, null)
  page.mode = 'visit'
  const theirs = await open()
  assert.equal(plugin.yard, null, "somebody else's base is left as it is")
  theirs.dispose()
  page.mode = 'city'
  page.level = 'junk'
  const again = await open()
  assert.equal(plugin.yard?.tier, 1)
  plugin.onModeChange!(ctx, 'duel')
  assert.equal(plugin.yard, null)
  again.dispose()
  off()
  assert.equal(CityWorld.prototype.build, build)
}
console.log('base tier upgrades: ok')
