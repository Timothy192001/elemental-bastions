// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/city-skyline-vistas/city-skyline-vistas.test.ts
import assert from 'node:assert/strict'
// @ts-expect-error Node's own modules are not typed here
import { readdirSync, readFileSync } from 'node:fs'
import * as THREE from 'three'
import { FACTION_IDS, toElement, type FactionId } from '../../bases/core/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
// @ts-expect-error a plain script
import { BANNED } from '../../../docs/elemental-bases/ip-audit/safe.mjs'
import { FACTION_SKIES } from '../../game/faction-sky.ts'
import { setSky, skyMaterial, skyUniforms } from '../../game/sky-dome.ts'
import type { FeatureContext } from '../types.ts'
import { CONES, INLETS, SADDLE, TOWERS, VISTAS } from './looks.ts'
import { BANDS, MESH, between, crestAt, layVeils, layVista, saddle, stepped } from './ranges.ts'
import plugin, { arenaFaction } from './register.ts'
import { Stand, plainHills } from './stand.ts'
import { Vista, skyOf } from './vista.ts'

const TURN = Math.PI * 2
const around = (n = 720): number[] => Array.from({ length: n }, (_, i) => (i / n) * TURN)

// ---- the shapes

assert.ok(Math.abs(between(0.1, TURN - 0.1) + 0.2) < 1e-9)
assert.equal(stepped(0, 4, 0.9), 0)
assert.equal(stepped(1, 4, 0.9), 1)

for (const f of FACTION_IDS) {
  const { ranges } = VISTAS[f]
  for (const r of ranges) {
    for (const a of around()) {
      const h = crestAt(f, r, a)
      assert.ok(h > 0 && h < 0.45, `${f} ${r.kind}: ${h} at ${a}`)
      assert.ok(Math.abs(h - crestAt(f, r, a + TURN)) < 1e-6, 'it closes on itself')
    }
    assert.ok(r.haze[0] < r.haze[1], 'the air is thicker low down')
  }
  // farther is paler: that is what makes it far
  assert.ok(ranges[0].haze[0] > ranges[1].haze[0] && ranges[1].haze[0] > ranges[2].haze[0], f)
  // its own sun stands clear of the mountains
  const sky = FACTION_SKIES[f]
  const sun = (sky.sunAzimuth * Math.PI) / 180
  assert.ok(Math.abs(saddle(f, sun) - SADDLE.keep) < 1e-9)
  for (const r of ranges) assert.ok(crestAt(f, r, sun) < Math.tan((sky.sunElevation * Math.PI) / 180), `${f}: ${r.kind} stands before the sun`)
}

// each has what it is known by
const [, cones] = VISTAS.flame.ranges
for (const c of CONES) {
  const middle = crestAt('flame', cones, c.angle)
  const rim = Math.max(...[-0.11, 0.11].map((d) => crestAt('flame', cones, c.angle + d * c.wide)))
  assert.ok(rim > middle, 'an open crater')
  assert.ok(rim > crestAt('flame', cones, c.angle + c.wide * 0.6) * 1.8, 'a mountain by itself')
}
const [, fjord] = VISTAS.tide.ranges
for (const { angle, half } of INLETS) {
  assert.ok(crestAt('tide', fjord, angle) < 0.03, 'open water')
  assert.ok(Math.max(crestAt('tide', fjord, angle - half * 1.6), crestAt('tide', fjord, angle + half * 1.6)) > 0.06, 'between walls')
}
{
  // tables: long level stretches, then a drop
  const [, mesa] = VISTAS.stone.ranges
  const steps = around(2000).map((a) => Math.abs(crestAt('stone', mesa, a) - crestAt('stone', mesa, a + TURN / 2000)))
  assert.ok(steps.filter((d) => d < 0.0008).length > 1000 && Math.max(...steps) > 0.004)
}

// ---- the meshes

for (const f of FACTION_IDS) {
  const v = layVista(f)
  const points = v.position.length / 3
  assert.equal(v.color.length, points * 4)
  assert.equal(v.extra.length, points * 2)
  assert.ok(v.position.every(Number.isFinite))
  assert.ok(v.index.every((i) => i < points))
  assert.ok(v.index.length / 3 < 42_000, `${f}: ${v.index.length / 3} triangles`)
  assert.deepEqual(layVista(f).position, v.position, 'the same every time')
  // the air is all there is at the horizon, and clears toward the crests
  const at = (row: number): number => v.color[row * MESH.columns * 4 + 3]
  assert.equal(at(0), 0)
  assert.equal(at(1), 0)
  assert.ok(at(MESH.rows.length) > at(2))
  let hot = 0
  const bands = new Set<number>()
  for (let i = 0; i < points; i++) {
    if (v.extra[i * 2]) hot++
    bands.add(v.extra[i * 2 + 1])
  }
  assert.ok(f === 'flame' ? hot > 20 && hot < points * 0.05 : hot === 0, `${f}: ${hot} molten`)
  assert.equal(bands.has(BANDS.beds), f === 'stone')
  assert.equal(bands.has(BANDS.shelves), f === 'gale')
  const veils = layVeils(f)
  assert.deepEqual(layVeils(f), veils)
  assert.equal(veils.filter((x) => x.plume).length, f === 'flame' ? CONES.filter((c) => c.smoke).length : 0)
}
assert.equal(layVista('stone').position.length / 3 - 3 * MESH.columns * (MESH.rows.length + 1), TOWERS.length * 5 * 4, 'every tower stands')
assert.ok(layVeils('gale').filter((v) => !v.plume).length > layVeils('stone').length, 'Gale has the most cloud')

// ---- in a scene

const FREED = new Set<unknown>()
const mark = <T extends THREE.EventDispatcher<{ dispose: object }>>(o: T): T => {
  o.addEventListener('dispose', () => FREED.add(o))
  return o
}
/** What the vista holds on the graphics card. */
const holds = (v: Vista): unknown[] => v.group.children.flatMap((o) => {
  const m = o as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  return [mark(m.geometry), mark(m.material), ...(m instanceof THREE.InstancedMesh ? [mark(m)] : [])]
})

function field(): { scene: THREE.Scene; far: THREE.Mesh[]; near: THREE.Mesh } {
  const scene = new THREE.Scene()
  scene.fog = new THREE.Fog(0x112233, 10, 100)
  const u = skyUniforms()
  setSky(u, 'stone', FACTION_SKIES.stone)
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(360), skyMaterial(u)))
  const ring = (r: number): THREE.Mesh => {
    const mat = new THREE.MeshBasicMaterial()
    mat.customProgramCacheKey = () => 'eb-far-surface'
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), mat)
    scene.add(m)
    return m
  }
  return { scene, far: [ring(620), ring(460)], near: ring(330) }
}

{
  assert.equal(Stand.in(new THREE.Scene(), 'tide'), null, 'nothing to stand before')
  const { scene, far, near } = field()
  const before = scene.children.length
  assert.deepEqual(new Set(plainHills(scene)), new Set(far))
  const stand = Stand.in(scene, 'tide')!
  const { vista } = stand
  const drawn: THREE.Mesh[] = []
  vista.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) drawn.push(o as THREE.Mesh) })
  assert.ok(drawn.length <= 3, 'at most three draw calls')
  assert.ok(drawn.every((m) => !Array.isArray(m.material) && !m.castShadow && !m.receiveShadow && !(m.material as THREE.Material).depthWrite))
  assert.ok(near.visible && far.every((m) => !m.visible), 'the plain far hills make room')
  // it lives by the sky's own numbers
  const sky = skyOf(scene)!
  for (const m of drawn) {
    const { uniforms } = m.material as THREE.ShaderMaterial
    assert.equal(uniforms.uHorizon, sky.uHorizon)
    assert.equal(uniforms.uTime, sky.uTime)
    assert.equal(uniforms.uFog.value, scene.fog!.color)
  }
  assert.equal(new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, 0.1, 1).normalize()).intersectObject(vista.group).length, 0, 'nobody aims at it')
  // another faction: another land, the same shaders
  const materials = drawn.map((m) => m.material)
  const old = mark(drawn[0].geometry)
  vista.show('gale')
  assert.ok(FREED.has(old))
  assert.deepEqual(drawn.map((m) => m.material), materials)
  assert.equal((drawn[1] as THREE.InstancedMesh).count, layVeils('gale').length)
  const held = holds(vista)
  assert.equal(held.length, 5)
  stand.dispose()
  assert.ok(held.every((o) => FREED.has(o)), 'nothing left on the card')
  assert.equal(scene.children.length, before)
  assert.ok(far.every((m) => m.visible), 'the plain hills are back')
}

// ---- the plugin

assert.equal(plugin.id, 'city-skyline-vistas')
for (const f of FACTION_IDS) assert.equal(arenaFaction(`base-siege-${f}`, 'gale'), f, 'a siege is fought in the defender\'s land')
assert.equal(arenaFaction('bastions', 'flame'), 'flame')

{
  const { scene, far } = field()
  const { build } = CityWorld.prototype
  const now = { phase: 'menu', mode: 'menu', element: toElement('flame'), map: 'bastions', asked: 0 }
  const ctx = {
    scene,
    get phase() { return now.phase }, get mode() { return now.mode }, get element() { return now.element },
    hook: () => { now.asked++; return { map: now.map } },
  } as unknown as FeatureContext
  const leave = plugin.mount!(ctx) as () => void
  const shown = (s: THREE.Scene): THREE.Object3D[] => s.children.filter((o) => o.name === 'skyline-vistas')
  const land = (): THREE.BufferGeometry => (shown(scene)[0].children[0] as THREE.Mesh).geometry
  const first = land()
  for (let i = 0; i < 5; i++) plugin.update!(ctx, 0.016)
  assert.equal(now.asked, 1, 'asks only when something has changed')
  assert.equal(land(), first)
  // a siege of Tide's base, on a field built anew
  for (const m of far) m.visible = true
  Object.assign(now, { phase: 'intro', mode: 'siege', map: 'base-siege-tide' })
  plugin.update!(ctx, 0.016)
  assert.notEqual(land(), first)
  assert.deepEqual((land().getAttribute('position') as THREE.BufferAttribute).array, layVista('tide').position)
  assert.ok(far.every((m) => !m.visible))

  // the real city
  const make = async (faction: FactionId): Promise<CityWorld> => {
    const world = new CityWorld({ faction, seed: 1, quality: 'low', time: 'goldenHour' })
    assert.ok(await world.build(async () => {}))
    return world
  }
  const city = await make('stone')
  assert.equal(shown(city.scene).length, 1)
  const hills: THREE.Mesh[] = []
  city.scene.traverse((o) => { if (((o as THREE.Mesh).material as THREE.Material | undefined)?.name === 'city-hills') hills.push(o as THREE.Mesh) })
  assert.deepEqual(hills.map((m) => m.visible), [true, false, false])
  const materials = shown(city.scene)[0].children.map((o) => mark((o as THREE.Mesh).material as THREE.Material))
  city.dispose()
  assert.ok(materials.every((m) => FREED.has(m)), 'gone with its city')

  const open = await make('gale')
  leave()
  assert.equal(shown(open.scene).length, 0)
  assert.equal(shown(scene).length, 0)
  assert.ok(far.every((m) => m.visible))
  assert.equal(CityWorld.prototype.build, build)
  open.dispose()
  plugin.update!(ctx, 0.016)
}

// ---- our own words only

const here = new URL('.', import.meta.url)
for (const file of readdirSync(here, { recursive: true }) as string[]) {
  if (!/\.(ts|md|cjs)$/.test(file) || file.endsWith('.test.ts')) continue
  readFileSync(new URL(file, here), 'utf8').split('\n').forEach((line: string, i: number) => assert.ok(!BANNED.test(line), `${file}:${i + 1}: ${line}`))
}

console.log('city-skyline-vistas: ok')
