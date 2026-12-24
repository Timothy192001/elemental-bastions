import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import { TIMES_OF_DAY, atmosphereLook, sunDirection, type TimeOfDay } from '../../bases/city-details/lighting-atmosphere/presets.ts'
import { createCityAtmosphere } from '../../bases/city-details/lighting-atmosphere/index.ts'
import { FACTION_IDS, type FactionId } from '../../bases/core/types.ts'
import { ForgeSparks } from '../../bases/integration/city-details/living-city.ts'
import { LOAD_SHED, shed } from '../../game/frame-budget.ts'
import type { Plumes } from '../../game/plume-visuals.ts'
import { HourShare, phaseOf, progress, share, tokenLight } from './look.ts'
import { Thinner, capCards, capShed, evenOrder } from './particles.ts'
import { FactionAtmosphere } from './runtime.ts'
import { CityShadows, FieldShadows } from './shadows.ts'

const near = (a: number, b: number, what = '', by = 1e-6): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not ${b}`)

// ---- the looks: the tokens' own numbers, colours decoded once
for (const f of FACTION_IDS) for (const phase of ['day', 'night'] as const) {
  const t = tokenLight(f, phase)
  const { lighting: l, fog } = FACTION_TOKENS[f][phase]
  assert.equal(`#${t.sun.getHexString()}`, l.sun.color)
  assert.equal(`#${t.fog.getHexString()}`, fog.color)
  assert.equal(t.hemiIntensity, l.hemisphere.intensity)
}
// (the sun is not moved by day, for the tokens and the city agree where it stands; if one is changed, this tells)
for (const f of FACTION_IDS) {
  const own = atmosphereLook(f, 'goldenHour')
  sunDirection(own.sunAzimuth, own.sunElevation).forEach((v, i) => near(v, FACTION_TOKENS[f].day.lighting.sun.direction[i], `${f} sun`))
}
assert.deepEqual(TIMES_OF_DAY.map(phaseOf), [null, null, 'day', null, 'night'])

// ---- from hour to hour
assert.equal(progress(2, 4, 3), 0.5)
assert.equal(progress(2, 2, 2), 1)
assert.equal(progress(2, 4, 9), 1)
assert.equal(share(1, 0, 0.5), 0)
assert.equal(share(0, 1, 0.5), 0)
assert.equal(share(0.4, 0, 0), 0.4)
{
  const h = new HourShare()
  h.setHour('tide', 'goldenHour', 0, true)
  h.update(atmosphereLook('tide', 'goldenHour').fogDensity)
  assert.deepEqual([h.day, h.night], [1, 0])
}

// ---- a city drawn by a stand-in for the renderer: three.js calls the scene before and after
interface Canvas { shadowMap: { enabled: boolean; autoUpdate: boolean; needsUpdate: boolean }; toneMappingExposure: number }
const renderer = (shadows = true) => ({ shadowMap: { enabled: shadows, autoUpdate: true, needsUpdate: false }, toneMappingExposure: 1 }) as Canvas & THREE.WebGLRenderer
const camera = new THREE.PerspectiveCamera()

function makeCity(faction: FactionId, time: TimeOfDay) {
  const scene = new THREE.Scene()
  const air = createCityAtmosphere(scene, { faction, time, quality: 'medium', shadows: true })
  const by = <T>(n: string) => air.root.getObjectByName(n) as T
  const sun = by<THREE.DirectionalLight>('city-sun')
  const hemi = by<THREE.HemisphereLight>('city-sky')
  const r = renderer()
  const read = () => ({ sun: sun.intensity, sunC: sun.color.getHex(), hemi: hemi.intensity, sky: hemi.color.getHex(), fog: (scene.fog as THREE.FogExp2).color.getHex(), density: (scene.fog as THREE.FogExp2).density, exposure: r.toneMappingExposure, env: scene.environmentIntensity, shadow: sun.shadow.intensity })
  const city = {
    scene, air, sun, r, time, read,
    set(t: TimeOfDay, seconds: number) {
      city.time = t
      air.setTimeOfDay(t, seconds)
    },
    /** One frame: what the city writes, then what the draw sees and what is left after it. */
    draw(dt = 1 / 30) {
      air.update(dt, camera.position)
      r.toneMappingExposure = air.look.exposure
      scene.environmentIntensity = air.look.envIntensity
      const own = read()
      scene.onBeforeRender(r, scene, camera, null as never, null as never, null as never)
      const seen = read()
      scene.onAfterRender(r, scene, camera, null as never, null as never, null as never)
      assert.deepEqual(read(), own, 'the city finds everything as it left it')
      return { own, seen }
    },
  }
  return city
}

const field = { scene: new THREE.Scene(), renderer: renderer() }
const fieldSun = new THREE.DirectionalLight()
fieldSun.castShadow = true
field.scene.add(fieldSun)
let now: ReturnType<typeof makeCity> | null = null
let faction: FactionId = 'stone'
let pool: Plumes | null = null
let asked = 0
const fa = new FactionAtmosphere(field, {
  owns: (r) => r === now?.r,
  label: () => now!.time,
  hour: () => (asked++, { faction, time: now!.time }),
}, () => pool)

for (faction of FACTION_IDS) {
  now = makeCity(faction, 'goldenHour')
  // not entered yet: nobody listens
  let d = now.draw()
  assert.deepEqual(d.seen, d.own)
  fa.enter(true)
  const { day, night } = FACTION_TOKENS[faction]
  d = now.draw()
  near(d.seen.sun, day.lighting.sun.intensity, 'sun')
  near(d.seen.hemi, day.lighting.hemisphere.intensity, 'sky')
  near(d.seen.exposure, day.lighting.exposure, 'exposure')
  near(d.seen.env, day.lighting.envIntensity, 'env')
  assert.equal(`#${new THREE.Color(d.seen.fog).getHexString()}`, day.fog.color)
  assert.equal(d.seen.density, d.own.density, 'the city keeps its own fog\'s density')

  // into the night, four seconds, without a jump; the city is asked once for the hour, not every frame
  asked = 0
  now.set('night', 4)
  let was = d.seen
  for (let i = 0; i < 125; i++) {
    d = now.draw()
    near(d.seen.sun, was.sun, 'no jump of the sun', 0.45)
    near(d.seen.hemi, was.hemi, 'no jump of the sky', 0.25)
    near(d.seen.exposure, was.exposure, 'no jump of the exposure', 0.05)
    was = d.seen
  }
  assert.equal(asked, 1)
  near(d.seen.sun, night.lighting.sun.intensity, 'moon')
  near(d.seen.hemi, night.lighting.hemisphere.intensity, 'night sky')
  near(d.seen.env, night.lighting.envIntensity, 'night env')
  near(d.seen.exposure, night.lighting.exposure, 'night exposure')

  // changed again half way, then at once: midday is the city's own
  now.set('goldenHour', 4)
  for (let i = 0; i < 40; i++) now.draw()
  now.set('midday', 0)
  d = now.draw()
  assert.deepEqual(d.seen, d.own)
  now.set('night', 0)
  near(now.draw().seen.sun, night.lighting.sun.intensity, 'night at once')

  // another scene drawn with the same renderer (the sky that metal mirrors) is left alone
  const other = new THREE.Scene()
  now.r.toneMappingExposure = 1.23
  other.onBeforeRender(now.r, other, camera, null as never, null as never, null as never)
  assert.equal(now.r.toneMappingExposure, 1.23)

  fa.enter(false)
  d = now.draw()
  assert.deepEqual(d.seen, d.own, 'gone with the city')
  assert.ok(!Object.hasOwn(THREE.Scene.prototype, 'onBeforeRender') && !Object.hasOwn(THREE.Scene.prototype, 'onAfterRender'))
  now.air.dispose()
}

// ---- both switches on a city that stands
{
  faction = 'flame'
  now = makeCity('flame', 'goldenHour')
  const { scene, r } = now
  const mesh = (n: string) => scene.getObjectByName(n) as THREE.Mesh<THREE.InstancedBufferGeometry>
  const motes = mesh('city-motes').geometry
  const full = motes.instanceCount
  fa.enter(true)
  now.draw()
  assert.equal(motes.instanceCount, full)
  const stone = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial())
  scene.add(stone)
  const { version } = stone.material

  fa.wish({ shadows: false, particles: 0.35 })
  assert.equal(now.draw().seen.shadow, 0)
  assert.ok(r.shadowMap.enabled && !r.shadowMap.autoUpdate && !r.shadowMap.needsUpdate, 'no map is drawn')
  assert.ok(fieldSun.shadow.intensity === 0 && !fieldSun.shadow.autoUpdate, 'nor the match field\'s')
  assert.equal(motes.instanceCount, Math.round(full * 0.35))
  // smoke that joins later (another view, the raid) is thinned too
  const later = now.air.smoke([{ x: 0, y: 0, z: 0, scale: 1 }], 20, 3) as THREE.Mesh<THREE.InstancedBufferGeometry>
  scene.add(later)
  now.draw()
  assert.equal(later.geometry.instanceCount, 7)

  fa.wish({ shadows: true, particles: 1 })
  assert.equal(now.draw().seen.shadow, 1)
  assert.ok(r.shadowMap.enabled && r.shadowMap.autoUpdate && r.shadowMap.needsUpdate)
  assert.ok(fieldSun.shadow.intensity === 1 && fieldSun.shadow.autoUpdate && field.renderer.shadowMap.needsUpdate)
  assert.equal(motes.instanceCount, full)
  assert.equal(stone.material.version, version, 'no shader is made anew')

  // taken down in the middle of a visit
  fa.wish({ shadows: false, particles: 0.35 })
  now.draw()
  fa.enter(false)
  assert.ok(r.shadowMap.autoUpdate && motes.instanceCount === full)
  fa.wish({ shadows: true, particles: 1 })
  now.air.dispose()
}

// ---- shadows by themselves
{
  // a city that opens with them off is compiled without, and compiled anew once when they come on
  const r = renderer()
  const s = new CityShadows(r)
  s.set(false, null)
  assert.ok(!r.shadowMap.enabled)
  const scene = new THREE.Scene()
  const m = new THREE.Mesh(new THREE.BoxGeometry(), [new THREE.MeshStandardMaterial(), new THREE.MeshStandardMaterial()])
  scene.add(m)
  s.set(true, scene)
  assert.ok(r.shadowMap.enabled && m.material.every((x) => x.version === 1))
  s.set(false, scene)
  s.set(true, scene)
  assert.ok(m.material.every((x) => x.version === 1), 'only the once')
  // a quality without shadows stays without
  const low = renderer(false)
  const none = new CityShadows(low)
  none.set(false, null)
  none.set(true, scene)
  assert.ok(!low.shadowMap.enabled)
}
{
  // on Low the governor takes the shadow from the sun; the switch holds when a better quality gives it back
  const scene = new THREE.Scene()
  const sun = new THREE.DirectionalLight()
  sun.shadow.intensity = 0.8
  scene.add(sun)
  const f = new FieldShadows(scene, renderer())
  f.set(false)
  f.set(false)
  sun.castShadow = true
  assert.equal(sun.shadow.intensity, 0)
  f.set(true)
  assert.equal(sun.shadow.intensity, 0.8)
}

// ---- particles by themselves
{
  const t = new Thinner()
  let n = 0
  for (let i = 0; i < 1000; i++) if (t.pass(0.35)) n++
  assert.ok(Math.abs(n - 350) <= 2, `${n}`)
  assert.deepEqual([...evenOrder(13)].sort((a, b) => a - b), Array.from({ length: 13 }, (_, i) => i))
  // three chimneys of twenty puffs: a third of all is about a third of each
  const each = [0, 0, 0]
  for (const i of evenOrder(60).slice(0, 21)) each[Math.floor(i / 20)]++
  assert.ok(each.every((v) => v >= 5 && v <= 9), each.join())
}
fa.dispose()
{
  // the frame budget goes on writing; the player's share lies on top
  let mine = 0.5
  const off = capShed(() => mine)
  for (const budget of [1, 0.6]) {
    shed(budget)
    const got = { ...LOAD_SHED }
    mine = 1
    assert.deepEqual([LOAD_SHED.share, LOAD_SHED.cover], [budget, 0.6 + 0.4 * budget])
    mine = 0.5
    near(got.share, budget * 0.5)
    near(got.grow, Math.pow(budget * 0.5, -0.22))
    near(got.cover, 0.6 + 0.4 * budget * 0.5)
  }
  off()
  assert.equal(LOAD_SHED.share, 0.6, 'the budget\'s own again')
  shed(1)
  assert.equal(LOAD_SHED.share, 1)
}
{
  class Cards {
    n = 0
    flame(): void { this.n++ }
    smoke(): void { this.n++ }
    wisp(): void { this.n++ }
    coil(): void { this.n++ }
    burst(): void { for (let i = 0; i < 100; i++) this.flame() }
  }
  const c = new Cards()
  const off = capCards(c as unknown as Plumes, () => 0.35)
  c.burst()
  assert.ok(Math.abs(c.n - 35) <= 1, `${c.n}`)
  off()
  c.n = 0
  c.burst()
  assert.equal(c.n, 100)
  assert.ok(!Object.hasOwn(c, 'flame'))
}
{
  // the forge: a blow keeps its burst, with fewer sparks alive in it; the coals' embers are left
  const { CityParticles } = await import('./particles.ts')
  const sparks = new ForgeSparks(64, { x: 0, y: 1, z: 0 }, 5)
  const scene = new THREE.Scene()
  scene.add(sparks.mesh)
  let k = 0.35
  const p = new CityParticles(scene, () => k)
  p.update()
  const go = sparks.mesh.geometry.getAttribute('aGo')
  const alive = () => Array.from({ length: 16 }, (_, i) => go.getW(16 + i)).filter((w) => w > 0.01).length
  sparks.strike(0, 0, 0)
  const few = alive()
  assert.ok(few >= 4 && few <= 7, `${few}`)
  k = 1
  p.undo()
  for (let i = 0; i < 3; i++) sparks.strike(0, 0, 0)
  assert.equal(alive(), 16)
}

console.log('faction-atmosphere: ok')
