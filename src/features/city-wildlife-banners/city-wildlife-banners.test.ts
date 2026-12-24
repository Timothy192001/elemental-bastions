import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { outpostWaypoints, planCityDetails } from '../../bases/integration/city-details/plan.ts'
import { planFlora } from '../../bases/city-details/flora-foliage/index.ts'
import { distanceToSegment, starterBaseLayout } from '../../bases/layout/index.ts'
import { baseSettings } from '../../bases/city-expansion/graphics-settings-menu/index.ts'
import type { FeatureContext } from '../types.ts'
import { planFlights } from './birds.ts'
import { clothAt, clothOut, paintCloth, PICTURE } from './cloth.ts'
import { emblemShapes, shapesField } from './emblem.ts'
import { BIRDS, BUDGET, CLOTH, DRIFT, driftCount, type LifeQuality } from './looks.ts'
import { bareArches, plazaBanners, VIEWS, WALL_CLOTH, wallBanners, type ViewId } from './places.ts'
import plugin from './register.ts'
import { cityParts, CitySeeker } from './seek.ts'

const near = (a: number, b: number, what: string, by = 1e-6): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not ${b}`)
const views = Object.keys(VIEWS) as ViewId[]
const qualities: LifeQuality[] = ['low', 'medium', 'high']

// ---- colours are the tokens' own, and each faction has its own drift
for (const f of FACTION_IDS) {
  assert.equal(CLOTH[f].field, FACTION_TOKENS[f].details.banner)
  const tokens = JSON.stringify(FACTION_TOKENS[f])
  for (const c of [...Object.values(CLOTH[f]), DRIFT[f].color, DRIFT[f].other, BIRDS[f].color]) assert.ok(tokens.includes(c), `${f} ${c}`)
}
assert.deepEqual(FACTION_IDS.map((f) => [f, DRIFT[f].shape]).sort(), [['flame', 'ember'], ['gale', 'petal'], ['stone', 'dust'], ['tide', 'snow']])
assert.ok(DRIFT.flame.go[1] > 0 && DRIFT.tide.go[1] < 0, 'embers climb, snow falls')

// ---- how many particles
assert.equal(driftCount('high', 1, false), BUDGET.high.drift)
assert.equal(driftCount('low', 0.35, false), Math.round(BUDGET.low.drift * 0.35))
assert.ok(driftCount('medium', 1, true) < BUDGET.medium.drift / 2)
assert.equal(driftCount('high', 0, false), 0)
assert.equal(driftCount('high', 7, false), BUDGET.high.drift)

// ---- where the banners hang: before the walls, on all four sides, never two in one arch, and clear of the gate
for (const f of FACTION_IDS) for (const seed of [1, 5]) {
  const layout = starterBaseLayout(f, seed)
  const { inner, gateOpening } = layout.walls
  for (const view of views) {
    const all = bareArches(layout, view)
    for (const h of all) {
      const inside = [h.x - inner.minX, inner.maxX - h.x, h.z - inner.minZ, inner.maxZ - h.z]
      near(Math.min(...inside), WALL_CLOTH.out, `${f} ${view} on the wall`)
      // its face looks into the yard
      assert.ok(Math.sin(h.yaw) * h.x + Math.cos(h.yaw) * h.z < 0)
      assert.ok(h.y + 0.1 < VIEWS[view].height && h.y - VIEWS[view].height * WALL_CLOTH.drop > 1)
      if (h.z > 39) assert.ok(Math.abs(h.x) > gateOpening.maxX + 1)
    }
    all.forEach((a, i) => all.slice(i + 1).forEach((b) => assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > WALL_CLOTH.width + 1)))
    for (const q of qualities) {
      const some = wallBanners(layout, view, BUDGET[q].wall)
      assert.ok(some.length <= BUDGET[q].wall && new Set(some).size === some.length)
      const side = (h: { x: number; z: number }): string => (Math.abs(h.x) > 36 ? `x${Math.sign(h.x)}` : `z${Math.sign(h.z)}`)
      assert.equal(new Set(some.map(side)).size, 4, `${f} ${view} ${q}: all four walls`)
    }
  }
}
// none behind the Giant City's ivy, and still enough of them on every wall
for (const f of FACTION_IDS) for (const q of qualities) {
  const { layout, site } = planCityDetails(f)
  const { ivy } = planFlora({ faction: f, seed: 1 }, site, q)
  const some = wallBanners(layout, 'city', BUDGET[q].wall, ivy)
  assert.ok(ivy.length > 5 && some.length >= 10, `${f} ${q}: ${some.length}`)
  for (const h of some) for (const i of ivy) assert.ok(Math.hypot(h.x - i.x, h.z - i.z) > i.wide / 2)
}
// the standards of the plaza: out of the streets and of everybody's way
for (const f of FACTION_IDS) {
  const plan = planCityDetails(f)
  const people = outpostWaypoints(plan)
  const by = new Map(people.map((w) => [w.id, w]))
  for (const p of plazaBanners()) {
    for (const s of plan.layout.paths) assert.ok(distanceToSegment(s.start, s.end, p.x, p.z) > s.width / 2 + 0.4, `${f}: in ${s.id}`)
    for (const w of people) {
      assert.ok(Math.hypot(w.x - p.x, w.z - p.z) > 1, `${f}: ${w.id}`)
      for (const l of w.links ?? []) {
        const to = by.get(l)
        if (to) assert.ok(distanceToSegment(w, to, p.x, p.z) > 1, `${f}: ${w.id} to ${l}`)
      }
    }
  }
}

// ---- the cloth: still at its bar, never in the wall, moving at its hem
for (let i = 0; i < 4000; i++) {
  const [u, d, t, phase] = [(i * 0.37) % 1, (i * 0.61) % 1, i * 0.173, i * 1.9]
  assert.equal(clothOut(u, 0, t, phase, 0.4, 0.5), 0)
  const out = clothOut(u, d, t, phase, 0.4, 0.5)
  assert.ok(out >= -1e-9 && out <= 0.4, String(out))
}
{
  const hem = Array.from({ length: 60 }, (_, i) => clothOut(0.5, 1, i / 10, 0, 0.4, 0.5))
  assert.ok(Math.max(...hem) - Math.min(...hem) > 0.15, 'it waves')
  // gently: under a metre a second
  hem.forEach((v, i) => assert.ok(!i || Math.abs(v - hem[i - 1]) < 0.1))
}
for (const f of FACTION_IDS) {
  const emblem = shapesField(emblemShapes(f))
  let thread = 0
  for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) {
    const c = clothAt(f, emblem, (x + 0.5) / 40, (y + 0.5) / 40)
    assert.ok(c.trim >= 0 && c.trim <= 1 && c.thread >= 0 && c.thread <= 1)
    if (c.thread > 0.5) thread++
  }
  assert.ok(thread > 80 && thread < 800, `${f}: an emblem that can be read (${thread})`)
  const map = paintCloth(f)
  assert.equal(map.image.data.length, PICTURE.width * PICTURE.height * 4)
  map.dispose()
}

// ---- birds: over the towers, a flock together all the way round, the same for the same city
for (const f of FACTION_IDS) {
  const flights = planFlights(f, 1, 20)
  assert.deepEqual(flights, planFlights(f, 1, 20))
  const { flocks } = BIRDS[f]
  flights.forEach((b, i) => {
    assert.ok(b.y > 22 && b.y < 60 && b.radius > 20)
    assert.equal(b.turn, flights[i % flocks].turn)
  })
}

// ---- the plugin on a stand-in for the city, drawn by a stand-in for three.js
interface Seen { compiled: number }
const camera = new THREE.PerspectiveCamera()
function makeCity() {
  const scene = new THREE.Scene()
  scene.fog = new THREE.FogExp2(0x334455, 0.01)
  const air = new THREE.Group()
  const sun = new THREE.DirectionalLight(0xffffff, 3)
  const sky = new THREE.HemisphereLight(0xffffff, 0x000000, 1)
  sun.name = 'city-sun'
  sky.name = 'city-sky'
  air.add(sun, sky)
  const outpost = new THREE.Group()
  const city = new THREE.Group()
  outpost.name = 'outpost'
  city.name = 'city'
  const seen: Seen = { compiled: 0 }
  const renderer = { compileAsync: async () => void seen.compiled++ } as unknown as THREE.WebGLRenderer
  const draw = (): void => {
    scene.updateMatrixWorld()
    scene.traverseVisible((o) => {
      if (o instanceof THREE.Mesh) o.onBeforeRender(renderer, scene, camera, o.geometry, o.material as THREE.Material, null as never)
    })
  }
  scene.add(air)
  return { scene, outpost, city, sun, seen, draw }
}
const page = { mode: 'menu', faction: 'stone' as (typeof FACTION_IDS)[number], quality: 'medium' as LifeQuality }
const ctx = {
  get mode() { return page.mode },
  hook: (name: string) => name === 'cityInfo' ? { faction: page.faction, quality: page.quality } : name === 'visitInfo' ? { tour: { base: { faction: page.faction, seed: 5 } } } : null,
} as unknown as FeatureContext
const clean = (): boolean => !Object.hasOwn(THREE.Scene.prototype, 'updateMatrixWorld')
const settle = (): Promise<void> => new Promise((done) => setTimeout(done, 20))

const cleanup = plugin.mount!(ctx) as () => void
// (the settings come in a download of their own)
await import('../../bases/city-expansion/graphics-settings-menu/index.ts')
await settle()
plugin.update!(ctx, 0.016)
assert.ok(!plugin.seeking && !plugin.life && clean(), 'nothing outside a city')

for (const f of FACTION_IDS) for (const mode of ['city', 'visit']) for (const quality of qualities) {
  Object.assign(page, { mode, faction: f, quality })
  plugin.onModeChange!(ctx, mode)
  plugin.update!(ctx, 0.016)
  assert.ok(plugin.seeking)
  const c = makeCity()
  c.draw()
  plugin.update!(ctx, 0.016)
  assert.ok(!plugin.life, 'not before the city stands')
  c.scene.add(c.outpost, c.city)
  assert.ok(cityParts(c.scene))
  c.draw()
  plugin.update!(ctx, 0.016)
  const life = plugin.life!
  assert.ok(life && !plugin.seeking && clean(), 'found, and three.js let go of')
  // shown when its shaders are there, not before
  assert.ok(life.birds.visible && !life.drift.visible && life.banners.every((b) => !b.visible))
  c.draw()
  plugin.update!(ctx, 0.016)
  await settle()
  assert.ok(life.ready && life.drift.visible && c.seen.compiled === life.banners.length + 1)
  // small enough for a phone
  const { triangles, banners, birds } = life.info()
  assert.ok(triangles < (life.info().quality === 'low' ? 4000 : 16000), `${f} ${quality}: ${triangles}`)
  assert.equal(birds, BUDGET[life.info().quality].birds)
  assert.equal(banners['banners-plaza'], 4)
  // the light is read as the city is drawn
  const light = life.drift.material.uniforms.uLight.value as THREE.Color
  const was = light.r
  c.sun.intensity = 0
  c.draw()
  assert.ok(light.r < was)
  assert.equal(life.birds.material.uniforms.uLight.value, light)
  assert.equal(life.drift.material.uniforms.uFogK.value, 0.01)

  // the drawer's Particles, live: only the count changes
  const full = life.drift.geometry.instanceCount
  const { version } = life.drift.material
  baseSettings.set({ particles: 'few' })
  assert.equal(life.drift.geometry.instanceCount, driftCount(life.info().quality, 0.35, false))
  baseSettings.set({ particles: 'full' })
  assert.equal(life.drift.geometry.instanceCount, full)
  assert.equal(life.drift.material.version, version)

  // the city goes by itself, or the screen changes: nothing stays
  if (mode === 'city') c.scene.clear()
  else plugin.onModeChange!(ctx, (page.mode = 'menu'))
  plugin.update!(ctx, 0.016)
  assert.ok(!plugin.life && c.outpost.children.length === 0 && c.city.children.length === 0)
  plugin.onModeChange!(ctx, (page.mode = 'menu'))
  assert.ok(clean())
}

// Particles set to few before the city opens
baseSettings.set({ particles: 'few' })
{
  Object.assign(page, { mode: 'city', quality: 'high' })
  plugin.update!(ctx, 0.016)
  const c = makeCity()
  c.scene.add(c.outpost, c.city)
  c.draw()
  plugin.update!(ctx, 0.016)
  assert.equal(plugin.life!.drift.geometry.instanceCount, driftCount('high', 0.35, false))
  // taken down before its shaders are ready
  const { life } = plugin
  c.draw()
  plugin.update!(ctx, 0.016)
  cleanup()
  await settle()
  assert.ok(!plugin.life && !life!.ready && !life!.drift.visible && c.outpost.children.length === 0)
  baseSettings.set({ particles: 'full' })
  plugin.update!(ctx, 0.016)
  assert.ok(!plugin.seeking && clean(), 'switched off stays off')
}

// two that look for the city at once would not lose the class's own method
{
  const s = new CitySeeker()
  s.start()
  s.start()
  s.stop()
  assert.ok(clean() && !s.listening)
}
console.log('city wildlife and banners ok')
