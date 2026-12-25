// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/base-sky-horizon-depth/base-sky-horizon-depth.test.ts
import assert from 'node:assert/strict'
// @ts-expect-error Node's own modules are not typed here
import { readdirSync, readFileSync } from 'node:fs'
import * as THREE from 'three'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
// @ts-expect-error a plain script
import { BANNED } from '../../../docs/elemental-bases/ip-audit/safe.mjs'
import type { FeatureContext } from '../types.ts'
import { Horizon, skyOf } from './horizon.ts'
import plugin from './register.ts'
import { LOOKS, SITE, layClouds, outside, planHorizon, type Detail } from './rules.ts'
import { GLOW, WINDOW, buildBanners, buildWorks } from './shapes.ts'

const DETAILS: readonly Detail[] = ['low', 'medium', 'high']

// ---- where things stand

assert.ok(!outside(0, 0) && !outside(90, 108) && !outside(-90, -80), 'the city itself')
assert.ok(outside(0, 140) && outside(-120, 0))

for (const f of FACTION_IDS) for (const detail of DETAILS) {
  const plan = planHorizon(f, detail)
  assert.deepEqual(planHorizon(f, detail), plan, 'the same land every time')
  const near = (x: number, z: number): number => Math.hypot(x, z - SITE.z)
  for (const t of plan.towers) {
    assert.ok(outside(t.x, t.z, t.r * 1.8), `${f}: a tower in the city at ${t.x}, ${t.z}`)
    // (the camera sees 900 m)
    assert.ok(near(t.x, t.z) < SITE.far)
    assert.ok(t.h > 35 && t.h < 105)
  }
  for (const a of [...plan.aqueducts, ...plan.curtains]) for (let i = 0; i <= 50; i++) {
    const k = i / 50
    assert.ok(outside(a.x0 + (a.x1 - a.x0) * k, a.z0 + (a.z1 - a.z0) * k, 4), `${f}: a wall runs through the city`)
  }
  assert.equal(plan.aqueducts.length, 4)
  // the one behind the Citadel is seen from the yard, but stays under the mountains' crests
  const back = plan.aqueducts[0]
  const seen = back.h / Math.hypot((back.x0 + back.x1) / 2, (back.z0 + back.z1) / 2 - 17)
  assert.ok(seen > 0.17 && seen < 0.29, `${f}: ${seen}`)
  assert.ok(plan.banners.some((b) => b.kind === 'drape') && plan.banners.some((b) => b.kind === 'pennant'))

  // ---- triangles
  const w = buildWorks(f, detail, plan)
  const points = w.position.length / 3
  assert.equal(w.normal.length, points * 3)
  assert.equal(w.tone.length, points * 4)
  assert.ok(w.position.every(Number.isFinite) && w.normal.every(Number.isFinite))
  assert.ok(points / 3 < 24_000, `${f} ${detail}: ${points / 3} triangles`)
  const own = new Set<number>()
  for (let i = 3; i < w.tone.length; i += 4) own.add(w.tone[i])
  assert.ok(own.has(WINDOW), 'windows')
  assert.equal([...own].some((v) => v > GLOW), LOOKS[f].channelGlow > 0)

  const cloth = buildBanners(plan.banners)
  assert.equal(cloth.weave.length / 4, cloth.position.length / 3)
  assert.ok(cloth.index.every((i) => i < cloth.position.length / 3))

  for (const c of layClouds(f, detail)) {
    assert.ok(c.out - 5 > 150 && c.out <= SITE.far && c.low > 20 && c.thick <= 1 && c.drift > 0)
  }
  const out = layClouds(f, detail).map((c) => c.out)
  assert.deepEqual(out, [...out].sort((a, b) => b - a), 'painted far to near')
}
for (const f of FACTION_IDS) {
  assert.ok(buildWorks(f, 'low').position.length < buildWorks(f, 'high').position.length, 'a phone draws less')
  assert.ok(layClouds(f, 'low').length < layClouds(f, 'high').length)
}
assert.equal(new Set(FACTION_IDS.map((f) => LOOKS[f].tower)).size, 4, 'each has towers of its own')

// ---- in the real city

const FREED = new Set<unknown>()
const NAME = 'horizon-depth'
const shown = (w: CityWorld): THREE.Object3D[] => w.scene.children.filter((o) => o.name === NAME)
const held = (o: THREE.Object3D): unknown[] => o.children.flatMap((c) => {
  const m = c as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  for (const x of [m.geometry, m.material]) (x as THREE.EventDispatcher<{ dispose: object }>).addEventListener('dispose', () => FREED.add(x))
  return [m.geometry, m.material]
})

assert.equal(plugin.id, 'base-sky-horizon-depth')
assert.equal(skyOf(new THREE.Scene()), null)
assert.equal(plugin.update, undefined, 'no work in a frame')

{
  const { build } = CityWorld.prototype
  const leave = plugin.mount!({} as FeatureContext) as () => void
  const make = async (faction: (typeof FACTION_IDS)[number]): Promise<CityWorld> => {
    const world = new CityWorld({ faction, seed: 1, quality: 'low', time: 'goldenHour' })
    assert.ok(await world.build(async () => {}))
    return world
  }
  const city = await make('flame')
  const [group] = shown(city)
  assert.equal(shown(city).length, 1)
  const parts = group.children as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[]
  assert.equal(parts.length, 4, 'four draw calls')
  const sky = skyOf(city.scene)!
  for (const m of parts) {
    assert.ok(!m.castShadow && !m.receiveShadow)
    assert.equal(m.material.uniforms.uTime, sky.uTime, 'the sky\'s own clock')
    assert.equal(m.material.uniforms.uHorizon, sky.uHorizon)
    assert.ok(m.material.fog, 'the scene\'s own fog')
    assert.equal(m.material.depthWrite, !m.material.transparent)
  }
  assert.equal(new THREE.Raycaster(new THREE.Vector3(0, 5, 0), new THREE.Vector3(0, 0.12, -1).normalize()).intersectObject(group).length, 0, 'nobody aims at it')
  let lights = 0
  group.traverse((o) => { if (o instanceof THREE.Light) lights++ })
  assert.equal(lights, 0)
  const things = held(group)
  city.dispose()
  assert.ok(things.every((o) => FREED.has(o)), 'gone with its city')

  // taken away while a city is open
  const open = await make('gale')
  const more = held(shown(open)[0])
  leave()
  assert.equal(shown(open).length, 0)
  assert.ok(more.every((o) => FREED.has(o)))
  assert.equal(CityWorld.prototype.build, build)
  // less motion: nothing drifts or beats
  const still = new Horizon(skyOf(open.scene)!, 'gale', 'low', true)
  assert.ok((still.group.children as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[]).every((m) => m.material.uniforms.uCalm.value === 0))
  still.dispose()
  open.dispose()
}

// ---- our own words only

const here = new URL('.', import.meta.url)
for (const file of readdirSync(here, { recursive: true }) as string[]) {
  if (!/\.(ts|md)$/.test(file) || file.endsWith('.test.ts')) continue
  readFileSync(new URL(file, here), 'utf8').split('\n').forEach((line: string, i: number) => assert.ok(!BANNED.test(line), `${file}:${i + 1}: ${line}`))
}

console.log('base-sky-horizon-depth: ok')
