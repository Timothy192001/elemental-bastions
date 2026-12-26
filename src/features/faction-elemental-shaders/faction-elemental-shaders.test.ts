// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/faction-elemental-shaders/faction-elemental-shaders.test.ts
// The rims' shapes, the shaders' lines, all four real cities in both views, the match field's swap and its way back, and
// the garbage a frame leaves. The picture itself is lab/check.cjs. (Run by tests/faction-elemental-shaders.vitest.ts.)
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { LIQUIDS } from '../../bases/city-expansion/city-water-reflections/index.ts'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { plots, spawn } from '../../bases/integration/city-details/construction.ts'
import { distanceToPolygon, polygonsOverlap } from '../../bases/layout/index.ts'
import { WALKER, buildShapes, pushOut } from '../../bases/walker/index.ts'
import { accentMaterial, accentShader } from './accents.ts'
import { CityLiquids, kerbGeometry, surfacesOf } from './city.ts'
import { FieldLiquids, fieldKind, stretchesOf } from './field.ts'
import { footOf, type Piece } from './kerbs.ts'
import { ACCENTS, FILLS, KERB, TROUGH, qualityFor } from './looks.ts'
import { KEEP, OPEN } from './place.ts'
import plugin from './register.ts'

// ---- quality: phones and Low always get the short shaders
assert.equal(qualityFor(true, 'high'), 'low')
assert.equal(qualityFor(false, 'low'), 'low')
assert.equal(qualityFor(false, 'medium'), 'medium')
assert.equal(qualityFor(false, 'high'), 'high')

// ---- each faction's own liquids: water and ice for Tide, melt for Flame, and what heaves never breaks the ice over it
assert.equal(LIQUIDS[FILLS.tide.trough].family, 'water')
assert.equal(LIQUIDS[FILLS.tide.sheet!.liquid].family, 'ice')
assert.equal(LIQUIDS[FILLS.flame.trough].family, 'lava')
assert.equal(LIQUIDS[FILLS.flame.basin].family, 'lava')
for (const f of FACTION_IDS) {
  const { trough, basin, sheet } = FILLS[f]
  for (const l of [trough, basin, sheet?.liquid]) if (l) assert.equal(LIQUIDS[l].faction, f)
  if (sheet) assert.ok(sheet.rise > LIQUIDS[basin].swell, f)
  assert.ok(KERB.level + (sheet?.rise ?? 0) < KERB.height && KERB.level - LIQUIDS[trough].swell > KERB.bed, f)
}

// ---- the rims: whole, facing outward, no triangle without area, few enough for a phone
const PIECES: Piece[] = [{ kind: 'trough', x: 3, z: -4, yaw: 0.6 }, { kind: 'basin', x: -5, z: 2, yaw: 0 }]
for (const p of PIECES) {
  const g = kerbGeometry([p])
  const { position, normal, aBrim } = g.attributes
  assert.ok([position, normal, aBrim].every((a) => (a.array as Float32Array).every(Number.isFinite)))
  assert.ok(aBrim.count === position.count && (aBrim.array as Float32Array).every((v) => v >= 0 && v <= 1))
  const [a, b, c, n] = Array.from({ length: 4 }, () => new THREE.Vector3())
  const { index } = g
  for (let i = 0; i < index!.count; i += 3) {
    const [i0, i1, i2] = [index!.getX(i), index!.getX(i + 1), index!.getX(i + 2)]
    a.fromBufferAttribute(position as THREE.BufferAttribute, i0)
    b.fromBufferAttribute(position as THREE.BufferAttribute, i1).sub(a)
    c.fromBufferAttribute(position as THREE.BufferAttribute, i2).sub(a)
    b.cross(c)
    assert.ok(b.length() > 1e-6, `${p.kind}: a triangle without area`)
    n.fromBufferAttribute(normal as THREE.BufferAttribute, i0)
    assert.ok(Math.abs(n.length() - 1) < 1e-4)
    assert.ok(b.normalize().dot(n) > 0.9, `${p.kind}: triangle ${i / 3} faces the other way`)
  }
  assert.ok(index!.count / 3 < 700)
  g.computeBoundingBox()
  assert.ok(g.boundingBox!.min.y >= 0 && Math.abs(g.boundingBox!.max.y - KERB.height) < 1e-6)
}

// ---- the kerbs' shaders fit three's own, each under a name of its own
{
  const keys = new Set<string>()
  for (const f of FACTION_IDS) for (const low of [true, false]) {
    const m = accentMaterial(ACCENTS[f], low, { value: 0 })
    keys.add(m.customProgramCacheKey())
    assert.equal('FE_LOW' in m.defines!, low)
    const { vertexShader, fragmentShader } = THREE.ShaderLib.standard
    const s = { vertexShader, fragmentShader, uniforms: {} }
    m.onBeforeCompile(s as never, null as never)
    for (const u of ['uFeTime', 'uFeDark', 'uFeLight', 'uFeThird']) assert.ok(u in s.uniforms, u)
    assert.ok(s.fragmentShader.includes('roughnessFactor = feRough') && s.vertexShader.includes('vFeBrim = aBrim'))
    const depth = [...s.fragmentShader].reduce((n, ch) => n + (ch === '{' ? 1 : ch === '}' ? -1 : 0), 0)
    assert.equal(depth, 0, f)
  }
  assert.equal(keys.size, 8)
  assert.throws(() => accentShader({ vertexShader: '', fragmentShader: '' }, 'ice'))
  // (glass that lets one see through has to be sorted and drawn over; this ice only looks it)
  assert.equal(accentMaterial(ACCENTS.tide, true, { value: 0 }).transparent, false)
}

// ---- the real cities, as they are built without the page
for (const faction of FACTION_IDS) {
  const world = new CityWorld({ faction, seed: 1, quality: 'low', time: 'goldenHour' })
  assert.ok(await world.build(async () => undefined))
  const own = [world.colliders, world.switchView, world.dispose]
  const before = world.scene.children.length
  const bare = { outpost: buildShapes(world.colliders()), city: buildShapes([]) }
  let ended = 0
  let told = 0
  world.onColliders = () => void told++
  const liquids = new CityLiquids(world, { quality: 'low', calm: false }, () => void ended++)
  for (const view of ['outpost', 'city'] as const) {
    if (view === 'city') {
      world.switchView('city', { x: 0, z: 28 })
      const mine = new Set(liquids.now()!.solids)
      bare.city = buildShapes(world.colliders().filter((c) => !mine.has(c)))
    }
    const yard = liquids.now()!
    const where = `${faction} ${view}`
    // (the Giant City's yard is full: what finds no room there is left out)
    assert.ok(view === 'outpost' ? yard.pieces.length === 4 : yard.pieces.length >= 3, `${where}: ${yard.pieces.length}`)
    assert.equal(liquids.now(), yard, 'made once')
    const solids = bare[view].map((s) => s.pts.map(([x, z]) => ({ x, z })))
    const all = buildShapes(world.colliders())
    for (const p of yard.pieces) {
      const foot = footOf(p)
      assert.ok(!solids.some((a) => polygonsOverlap(a, foot)), `${where}: a ${p.kind} in something solid`)
      if (view === 'outpost') {
        assert.ok(!foot.some((q) => q.x > OPEN.minX && q.x < OPEN.maxX && q.z > OPEN.minZ && q.z < OPEN.maxZ), `${where}: in the open middle`)
        for (const o of plots) assert.ok(distanceToPolygon(foot, o.x, o.z) >= KEEP.plot, `${where}: on a plot`)
      }
      // the rim stops a walker, and there is room to go round it
      assert.ok(!pushOut(all, p.x, p.z, WALKER.radius).free || Math.hypot(pushOut(all, p.x, p.z, WALKER.radius).x - p.x, pushOut(all, p.x, p.z, WALKER.radius).z - p.z) > 0.5, `${where}: walked through`)
      for (const q of footOf(p, KERB.width + WALKER.radius + 0.1)) {
        const at = pushOut(all, q.x, q.z, WALKER.radius)
        assert.ok(at.free && Math.hypot(at.x - q.x, at.z - q.z) < 1e-6, `${where}: no way round a ${p.kind}`)
      }
    }
    assert.ok(pushOut(all, spawn.x, spawn.z, WALKER.radius).free)
    let calls = 0
    let triangles = 0
    yard.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      calls++
      triangles += o.geometry.index.count / 3
    })
    assert.ok(calls <= 3, `${where}: ${calls} draw calls`)
    assert.ok(triangles < 5000, `${where}: ${triangles} triangles`)
  }
  const groups = (): THREE.Object3D[] => world.scene.children.filter((o) => o.name === 'faction-liquids')
  assert.equal(groups().filter((o) => o.visible).length, 1, 'one view at a time')
  let lights = 0
  for (const g of groups()) g.traverse((o) => void (o instanceof THREE.Light && lights++))
  assert.equal(lights, 0, 'a light would compile every material again')
  world.switchView('defend', { x: 0, z: 0 })
  assert.ok(liquids.now() === null && groups().every((o) => !o.visible), 'the yard that is defended is clear')
  liquids.update(1 / 60)
  told = 0
  // away from a city that goes on: all as it was
  liquids.dispose()
  liquids.dispose()
  assert.deepEqual([ended, told, groups().length], [1, 1, 0])
  assert.deepEqual([world.colliders, world.switchView, world.dispose], own)
  assert.ok(world.scene.children.length >= before)
  // and gone with a city that goes
  const again = new CityLiquids(world, { quality: 'low', calm: true }, () => void ended++)
  world.dispose()
  assert.ok(again.over && ended === 2)
}

// ---- what lies in them stays inside its rim
for (const f of FACTION_IDS) for (const s of surfacesOf(f, PIECES)) {
  assert.ok(s.y! > KERB.bed && s.y! < KERB.height)
  if (s.shape === 'channel') assert.ok(s.width === TROUGH.width && s.banks === 'all')
}

// ---- the match field: boxes merged as `bases.ts` merges them
{
  const box = (w: number, d: number, yaw: number, x: number, z: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, 0.04, d).rotateY(yaw).translate(x, 0.05, z)
  const canals = mergeGeometries([box(20, 2.4, 0.7, 10, 4), box(2.4, 12, 0.7, -9, 3)])
  for (const g of [canals, canals.toNonIndexed()]) {
    const [a, b] = stretchesOf(g)!
    assert.ok(Math.abs(a.width - 2.4) < 1e-3 && Math.abs(a.length - 20) < 1e-3 && Math.abs(a.x - 10) < 1e-3 && Math.abs(a.y - 0.07) < 1e-6)
    // (along its long side, either way)
    assert.ok(Math.abs(Math.sin(a.yaw - (0.7 + Math.PI / 2))) < 1e-3 && Math.abs(Math.sin(b.yaw - 0.7)) < 1e-3)
  }
  assert.equal(stretchesOf(new THREE.CylinderGeometry(1, 1, 1, 7)), null)

  const water = new THREE.Mesh(canals, new THREE.MeshStandardMaterial({ color: 0x2f86b8, vertexColors: true }))
  const lava = new THREE.Mesh(box(0.5, 20, 0, 0, 0), new THREE.MeshBasicMaterial({ color: 0xff6a1a, vertexColors: true }))
  const stone = new THREE.Mesh(box(1, 1, 0, 0, 0), new THREE.MeshStandardMaterial({ color: 0x888888, vertexColors: true }))
  assert.deepEqual([water, lava, stone].map(fieldKind), ['canal', 'gutter', null])
  const was = [water, lava, stone].map((m) => [m.geometry, m.material])
  const scene = new THREE.Scene()
  let asked = 0
  const field = new FieldLiquids(scene, { quality: () => (asked++, 'low'), calm: false })
  // (a city comes as an empty group, and is filled after)
  const root = new THREE.Group()
  scene.add(root)
  root.add(water, lava, stone)
  scene.add(new THREE.Object3D())
  assert.deepEqual([water, lava, stone].map((m) => (m.material as THREE.Material).name), ['eb-liquid-coast', 'eb-liquid-forge', ''])
  assert.ok(water.geometry.hasAttribute('aFlow') && asked === 1)
  water.geometry.computeBoundingBox()
  canals.computeBoundingBox()
  assert.ok(Math.abs(water.geometry.boundingBox!.max.x - canals.boundingBox!.max.x) < 0.05, 'it lies where the old one lay')
  field.update(1 / 60)
  // a map that goes is freed with what was its own
  scene.remove(root)
  assert.deepEqual([water, lava, stone].map((m) => [m.geometry, m.material]), was)
  assert.equal(field.worn.length, 0)
  scene.add(root)
  assert.equal(field.worn.length, 2, 'and the next map is met again')

  // a frame leaves next to nothing (limit for the whole tick: 6,000 bytes)
  const { gc, process } = globalThis as unknown as { gc?: () => void; process: { memoryUsage(): { heapUsed: number } } }
  if (gc) {
    for (let i = 0; i < 20000; i++) field.update(1 / 60)
    gc()
    const from = process.memoryUsage().heapUsed
    for (let i = 0; i < 4000; i++) field.update(1 / 60)
    const each = (process.memoryUsage().heapUsed - from) / 4000
    console.log(`${Math.round(each)} bytes a frame`)
    assert.ok(each < 200, `${each} bytes a frame`)
  }
  field.dispose()
  assert.deepEqual([water, lava, stone].map((m) => [m.geometry, m.material]), was)
  scene.add(new THREE.Object3D())
  assert.equal(field.worn.length, 0)
}

// ---- the plugin puts the city's builder back
{
  const { build } = CityWorld.prototype
  const off = plugin.mount!({ scene: new THREE.Scene(), hook: () => ({ tier: 'low' }) } as never) as () => void
  assert.notEqual(CityWorld.prototype.build, build)
  off()
  assert.equal(CityWorld.prototype.build, build)
  assert.ok(plugin.city === null && plugin.field === null)
}
console.log('faction elemental shaders: ok')
