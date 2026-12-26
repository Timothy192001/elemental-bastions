// Run: node --expose-gc --experimental-strip-types --disable-warning=ExperimentalWarning src/features/faction-war-banners/faction-war-banners.test.ts
// The growth, all four real bases in both views, that nobody's way is shut, what it costs, and that everything is freed.
// The picture itself is lab/check.cjs. Run by tests/faction-war-banners.vitest.ts.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { plots } from '../../bases/integration/city-details/construction.ts'
import { distanceToSegment } from '../../bases/layout/index.ts'
import { WALKER, buildShapes, pushOut } from '../../bases/walker/index.ts'
import { OTHERS } from '../base-tier-upgrades/rules.ts'
import { RANKS } from '../campaign-progression-flow/rules.ts'
import { PROGRESS_KEY } from '../campaign-progression-flow/store.ts'
import type { FeatureContext } from '../types.ts'
import plugin from './register.ts'
import { FOOT, HONOURS, SUNBURST, arrange, growthOf, type Growth } from './rules.ts'
import { TOP, coloursOf, flamesGeometry, standardsGeometry } from './shapes.ts'
import { DRAW_CALLS, WarStandards } from './standards.ts'

const rest = async (): Promise<void> => undefined
const TIERS = [1, 2, 3] as const
const triangles = (g: THREE.BufferGeometry): number => (g.index?.count ?? g.attributes.position?.count ?? 0) / 3
const meshes = (w: WarStandards): THREE.Mesh[] => w.group.children as THREE.Mesh[]

// ---- the growth: the yard's own tiers, the campaign's own ranks; what cannot be read is a beginner's
assert.deepEqual([1, 3, 4, 7, 8, 10].map((l) => growthOf(l, 0).tier), [1, 1, 2, 2, 3, 3])
assert.deepEqual([0, 1, 2, 3, 6, 7, 13, 19, 20, 999].map((n) => growthOf(1, n).honours), [0, 1, 1, 2, 2, 3, 4, 4, 5, 5])
for (const junk of [undefined, null, NaN, 'x', -3, {}]) assert.deepEqual(growthOf(junk, junk), { tier: 1, honours: 0 })
assert.deepEqual(HONOURS.slice(1), RANKS.slice(1).map((r) => r.wins), 'an honour with every rank of the campaign')

// ---- the shapes: every step can be seen, and holds only numbers
const sizes: string[] = []
const one = [{ x: 0, z: 0, yaw: 0.4, scale: 1, from: 1 }] as const
for (const f of FACTION_IDS) {
  const palette = coloursOf(f, 1)
  const tall = (g: Growth): number => {
    const made = standardsGeometry(f, one, g, palette)!
    for (const [n, a] of Object.entries(made.attributes)) assert.ok((a.array as Float32Array).every(Number.isFinite), `${f} ${n}`)
    const sway = made.attributes.aSway
    let far = 0
    for (let i = 0; i < sway.count; i++) far = Math.max(far, Math.hypot(sway.getX(i), sway.getY(i), sway.getZ(i)))
    assert.ok(far > 0.1 && far < 0.4, `${f}: cloth moves, but not wildly (${far.toFixed(2)} m)`)
    made.computeBoundingBox()
    const { max } = made.boundingBox!
    made.dispose()
    return max.y
  }
  const heights = TIERS.map((tier) => tall({ tier, honours: 0 }))
  assert.ok(heights[1] > heights[0] + 0.6 && heights[2] > heights[1] + 0.6, `${f}: taller with each tier: ${heights}`)
  assert.ok(heights.every((h, i) => h > TOP[f][TIERS[i]]) && heights[2] < 8.6)
  const counts = Array.from({ length: SUNBURST + 1 }, (_, honours) => {
    const g = standardsGeometry(f, one, { tier: 2, honours }, palette)!
    const n = triangles(g)
    g.dispose()
    return n
  })
  assert.ok(counts.every((n, i) => !i || n > counts[i - 1]), `${f}: each honour adds something`)
  assert.equal(!!flamesGeometry(f, one, 1), f === 'flame', 'only Flame burns')
  assert.equal(standardsGeometry(f, [], { tier: 1, honours: 0 }, palette), null)
}

for (const faction of FACTION_IDS) {
  const world = new CityWorld({ faction, seed: 1, quality: 'low', time: 'goldenHour' })
  assert.ok(await world.build(rest))
  const { layout } = world.plan
  const own = { colliders: world.colliders, switchView: world.switchView, dispose: world.dispose }
  const player = { x: 0, z: 15 }
  let told = 0
  world.onColliders = () => void told++

  // ---- the pure plan, in both views
  for (const view of ['city', 'outpost'] as const) {
    world.switchView(view, player)
    const shapes = buildShapes(world.colliders())
    const stands = arrange(world.plan, view, shapes)
    assert.deepEqual(arrange(world.plan, view, shapes), stands, 'the same each time')
    assert.equal(stands.filter((s) => s.z > 44).length, 2, `${faction} ${view}: a pair before the War Gate`)
    assert.ok(stands.filter((s) => s.z < 40 && s.from === 1).length >= (view === 'outpost' ? 2 : 1), `${faction} ${view}: in the courtyard from the start`)
    assert.ok(stands.length >= (view === 'outpost' ? 8 : 6), `${faction} ${view}: ${stands.length} in all`)
    for (const s of stands) {
      const r = FOOT[3] * s.scale
      const say = `${faction} ${view} ${s.x.toFixed(1)}, ${s.z.toFixed(1)}`
      assert.ok(OTHERS.every((o) => Math.hypot(o.x - s.x, o.z - s.z) >= o.r + r), `${say}: another feature's ground`)
      assert.ok(view === 'city' || plots.every((o) => Math.hypot(o.x - s.x, o.z - s.z) >= 3.6 + r), `${say}: a building plot`)
      assert.ok(layout.paths.every((p) => distanceToSegment(p.start, p.end, s.x, s.z) > p.width / 2 + r), `${say}: a street`)
      assert.ok(s.z < 40 || Math.abs(s.x) - r > 3.2, `${say}: the gate road`)
      // one gets round it on every side
      for (let i = 0; i < 16; i++) {
        const [x, z] = [s.x + Math.sin((i * Math.PI) / 8) * (r + WALKER.radius + 0.02), s.z + Math.cos((i * Math.PI) / 8) * (r + WALKER.radius + 0.02)]
        const at = pushOut(shapes, x, z, WALKER.radius)
        assert.ok(at.free && at.x === x && at.z === z, `${say}: shut in`)
      }
    }
  }

  // ---- in the city
  const bare = world.colliders().length
  const freed: string[] = []
  let ended = 0
  const it = new WarStandards(world, { growth: { tier: 1, honours: 0 }, calm: false, ended: () => void ended++ })
  const [body, fires] = meshes(it)
  const watch = (): void => meshes(it).forEach((m) => m.geometry.addEventListener('dispose', () => freed.push(m.name)))
  assert.ok(body.visible && fires.visible === (faction === 'flame'))
  assert.ok(told > 0, 'the walker hears of it')
  const first = it.stands
  assert.equal(world.colliders().length, bare + first.length)
  const light = triangles(body.geometry)
  watch()
  it.setGrowth({ tier: 3, honours: 5 })
  assert.equal(freed.length, 2, 'the shapes before are freed')
  assert.ok(first.every((s) => it.stands.includes(s)), 'what stood stays where it is')
  assert.ok(it.stands.length > first.length && triangles(body.geometry) > light)
  assert.equal(world.colliders().length, bare + it.stands.length)
  const all = meshes(it).reduce((n, m) => n + triangles(m.geometry), 0)
  sizes.push(`${faction} ${all}`)
  assert.ok(all < 45000, `${faction}: light enough for a phone (${all})`)
  assert.ok(meshes(it).every((m) => !Array.isArray(m.material)) && meshes(it).length + 1 === DRAW_CALLS)
  it.group.traverse((o) => assert.ok(!(o instanceof THREE.Light), 'no light'))
  const same = body.geometry
  it.setGrowth({ tier: 3, honours: 5 })
  assert.equal(body.geometry, same, 'nothing is built twice')

  // ---- its views: laid out anew in the Giant City, away while the walls are held
  world.switchView('city', player)
  assert.ok(it.group.visible && it.stands.length >= 6)
  if (faction === 'tide') {
    const kept = world.colliders
    world.switchView('defend', player)
    assert.ok(!it.group.visible, 'the yard is cleared for the fight')
    const during = world.colliders().length
    it.dispose()
    assert.equal(world.colliders().length, during, 'nothing solid is left in the fight')
    assert.notEqual(world.colliders, kept)
  } else {
    world.switchView('outpost', player)
    assert.equal(world.colliders().length, bare + it.stands.length)
    it.dispose()
    assert.equal(world.colliders().length, bare)
  }
  it.dispose()
  it.setGrowth({ tier: 2, honours: 1 })
  assert.equal(ended, 1)
  assert.ok(!world.scene.children.includes(it.group))
  assert.ok(world.colliders === own.colliders && world.switchView === own.switchView && world.dispose === own.dispose, 'the city has its own doors back')
  const last = new WarStandards(world, { growth: { tier: 2, honours: 2 }, calm: true, ended: () => void ended++ })

  // ---- a frame makes no objects: at most the few numbers the engine boxes
  const { gc } = globalThis as unknown as { gc?: () => void }
  const memory = (globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }).process
  if (gc) {
    for (let i = 0; i < 20000; i++) last.update(0.016)
    gc()
    const before = memory.memoryUsage().heapUsed
    for (let i = 0; i < 20000; i++) last.update(0.016)
    const each = (memory.memoryUsage().heapUsed - before) / 20000
    assert.ok(each < 64, `${each.toFixed(1)} bytes a frame`)
  }
  world.dispose()
  assert.equal(ended, 2)
  assert.ok(!last.group.parent)
}

// ---- the plugin: only the player's own base, at its own growth; nothing left behind
{
  const saved = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v), removeItem: (k: string) => void saved.delete(k) } })
  const win = (duel: number): void => void saved.set(PROGRESS_KEY, JSON.stringify({ version: 1, wins: { duel, attack: 0, defend: 0 } }))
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
  win(3)
  const mine = await open()
  assert.deepEqual(plugin.standards?.growth, { tier: 3, honours: 2 })
  // a raid is held: the win shows soon after coming back to the yard
  mine.switchView('defend', { x: 0, z: 15 })
  win(7)
  mine.switchView('outpost', { x: 0, z: 15 })
  for (let i = 0; i < 30; i++) plugin.update!(ctx, 0.1)
  assert.deepEqual(plugin.standards?.growth, { tier: 3, honours: 3 })
  mine.dispose()
  assert.equal(plugin.standards, null)
  page.mode = 'visit'
  const theirs = await open()
  assert.equal(plugin.standards, null, "somebody else's base is left as it is")
  theirs.dispose()
  page.mode = 'city'
  page.level = 'junk'
  saved.set(PROGRESS_KEY, '{broken')
  const again = await open()
  assert.deepEqual(plugin.standards?.growth, { tier: 1, honours: 0 })
  plugin.onModeChange!(ctx, 'duel')
  assert.equal(plugin.standards, null)
  again.dispose()
  off()
  assert.equal(CityWorld.prototype.build, build)
}
console.log(`at most: ${sizes.join(", ")} triangles`)
console.log('faction-war-banners: ok')
