// node --experimental-strip-types --disable-warning=ExperimentalWarning <this file>
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import {
  SIEGE_WEATHER_BUDGET, SPRITES, SiegeIntensityController, WEATHER_PRESETS, asIntensity, createSiegeWeather, gradeAt,
  setSiegeIntensity, setSiegeWeatherQuality, shownAt, siegeWeatherTriangles, type GradeNow, type SiegeWeatherQuality,
} from './index.ts'

const near = (a: number, b: number, by: number, what: string): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} against ${b}`)
const run = (w: { update: (dt: number) => unknown }, seconds: number, dt = 1 / 30): void => {
  for (let i = 0; i < Math.round(seconds / dt); i++) w.update(dt)
}
const QUALITIES: SiegeWeatherQuality[] = ['low', 'medium', 'high']

// ---- presets: every faction has its own weather, and a siege only ever makes more of it
const want = { tide: 'flake,dust', stone: 'dust,grit', flame: 'ember,ash', gale: 'leaf,dust' }
for (const f of FACTION_IDS) {
  const p = WEATHER_PRESETS[f]
  assert.equal(p.faction, f)
  assert.equal(p.motes.map((m) => m.sprite).join(), want[f], `${f}'s particles`)
  for (const m of p.motes) {
    assert.ok(SPRITES.includes(m.sprite))
    assert.ok(m.size[0] > 0 && m.size[1] > m.size[0] && m.band > 0)
  }
  const more = { wind: p.wind, gusts: p.gusts, share: p.moteShare, bank: p.bank.alpha, banks: p.bank.share, streak: p.streak.alpha, streaks: p.streak.share, dark: p.veil.dark, glow: p.veil.glow, cloud: p.veil.cloud, tint: p.grade.fogTint }
  for (const [name, r] of Object.entries(more)) assert.ok(r[1] > r[0], `${f} ${name} grows with the siege`)
  for (const r of [p.grade.sun, p.grade.fill, p.grade.fogNear, p.grade.fogFar]) assert.ok(r[1] < r[0] && r[0] <= 1 && r[1] >= 0.45, `${f}'s light goes down, never out`)
  assert.ok(p.veil.dark[0] <= 0.1 && p.veil.dark[1] <= 0.5, `${f}'s sky darkens slightly`)
}
assert.ok(WEATHER_PRESETS.flame.motes[0].rise[0] > 0 && WEATHER_PRESETS.flame.motes[1].rise[1] < 0, 'embers rise, ash falls')
assert.ok(WEATHER_PRESETS.tide.streak.overWall, "Tide's gusts go over the walls")

// ---- budgets
for (const f of FACTION_IDS) {
  for (const q of QUALITIES) {
    let last = 0
    for (let k = 0; k <= 1.0001; k += 0.1) {
      const n = shownAt(WEATHER_PRESETS[f], q, k)
      const b = SIEGE_WEATHER_BUDGET[q]
      assert.ok(n.motes <= b.motes && n.banks <= b.banks && n.streaks <= b.streaks, `${f} ${q} stays inside its budget`)
      const t = siegeWeatherTriangles(n)
      assert.ok(t >= last)
      last = t
    }
    assert.ok(last <= { low: 1000, medium: 2100, high: 4000 }[q], `${f} ${q}: ${last} triangles`)
  }
}

// ---- the controller
assert.equal(asIntensity(2), 1)
assert.equal(asIntensity(-1), 0)
assert.equal(asIntensity(NaN, 0.4), 0.4)
{
  const c = new SiegeIntensityController(3)
  c.set(1)
  assert.equal(c.level, 0, 'it eases there, it does not jump')
  let last = 0
  for (let i = 0; i < 300; i++) {
    const v = c.update(1 / 60)
    assert.ok(v >= last && v <= 1, 'never back, never past it')
    assert.ok(v - last < 0.02, 'no step to be seen')
    assert.ok(c.gust >= 0 && c.gust <= 1)
    last = v
  }
  assert.ok(last > 0.95, 'the storm is there within five seconds')
  c.set(NaN)
  assert.equal(c.target, 1, 'nonsense is not listened to')
  run(c, 20)
  assert.equal(c.level, 1)
  c.set(0)
  run(c, 40)
  assert.equal(c.level, 0)
  const slow = new SiegeIntensityController(1)
  const fast = new SiegeIntensityController(1)
  slow.set(0.8)
  fast.set(0.8)
  run(slow, 2, 1 / 20)
  run(fast, 2, 1 / 120)
  near(slow.level, fast.level, 1e-6, 'the same at any frame rate')
}

// ---- the whole of it, on a scene with lights of its own
for (const faction of FACTION_IDS) {
  const scene = new THREE.Scene()
  const sun = new THREE.DirectionalLight(0xffffff, 3)
  const fill = new THREE.HemisphereLight(0xffffff, 0x888888, 1)
  const fog = new THREE.Fog(0xd8b98c, 120, 520)
  const w = createSiegeWeather({ scene, faction, quality: 'high', sun, fill, fog })
  assert.equal(scene.children.length, 1)
  assert.ok(w.info().drawCalls <= 4)
  const calm = { ...w.info(), sun: sun.intensity, far: fog.far }
  w.setSiegeIntensity(1)
  run(w, 15)
  const storm = w.info()
  assert.equal(storm.intensity, 1)
  assert.ok(storm.motes > calm.motes && storm.streaks > calm.streaks && storm.triangles > calm.triangles)
  assert.equal(storm.motes, shownAt(w.preset, 'high', 1).motes, 'shownAt tells what is drawn')
  assert.ok(sun.intensity < calm.sun && fog.far < calm.far)
  const g = gradeAt(w.preset, 1, {} as GradeNow)
  near(sun.intensity, 3 * g.sun, 1e-9, 'multiplied once, not every frame')
  // the hour changes in the middle of a siege
  sun.intensity = 2
  fog.color.set(0x203040)
  w.update(1 / 60)
  w.update(1 / 60)
  near(sun.intensity, 2 * g.sun, 1e-9, 'a new hour is the new number to dim')
  // quality only changes counts
  const materials = w.group.children.map((c) => (c as THREE.Mesh).material as THREE.Material)
  const versions = materials.map((m) => m.version)
  w.setQuality('low')
  w.update(1 / 60)
  assert.ok(w.info().motes <= SIEGE_WEATHER_BUDGET.low.motes)
  assert.deepEqual(materials.map((m) => m.version), versions, 'no shader is compiled again')
  // hours of play, and a tab that was away
  w.update(3600)
  for (let i = 0; i < 40000; i++) w.update(0.1)
  for (const m of materials) {
    for (const u of Object.values((m as THREE.ShaderMaterial).uniforms)) {
      const v = u.value as { toArray?: () => number[] } | number | null
      const n = typeof v === 'number' ? [v] : v && !(v instanceof THREE.Texture) && v.toArray ? v.toArray() : []
      for (const x of n) assert.ok(Number.isFinite(x) && Math.abs(x) < 20000, `${faction}: a uniform ran off to ${x}`)
    }
  }
  w.dispose()
  w.dispose()
  assert.equal(scene.children.length, 0)
  near(sun.intensity, 2, 1e-9, 'the sun is given back')
  near(fill.intensity, 1, 1e-9, 'the fill is given back')
  near(fog.near, 120, 1e-9, 'the fog is given back')
  assert.equal(fog.color.getHex(), 0x203040)
}

// ---- the page's own calls reach every city, and those made later
{
  const a = createSiegeWeather({ faction: 'tide' })
  setSiegeIntensity(0.7)
  setSiegeWeatherQuality('low')
  const b = createSiegeWeather({ faction: 'flame', sky: false, area: { x: 5, z: 6, radius: 40 } })
  assert.equal(a.info().target, 0.7)
  assert.equal(b.intensity, 0.7)
  assert.equal(a.quality, 'low')
  assert.equal(b.quality, 'low')
  assert.equal(b.group.children.length, 3, 'no veil of its own')
  a.dispose()
  setSiegeIntensity(0, true)
  assert.equal(b.intensity, 0)
  b.dispose()
}

// ---- less motion
{
  const w = createSiegeWeather({ faction: 'gale', reduceMotion: true })
  w.setSiegeIntensity(1, true)
  run(w, 10)
  assert.equal(w.info().wind, WEATHER_PRESETS.gale.wind[0])
  assert.equal(w.info().streaks, 0)
  w.dispose()
}
assert.throws(() => createSiegeWeather({ faction: 'void' as never }))
console.log('siege-weather.test.ts passed')
