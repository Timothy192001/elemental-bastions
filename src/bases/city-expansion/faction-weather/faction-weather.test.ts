// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/faction-weather/faction-weather.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS, type FactionId } from '../../core/index.ts'
import { FactionWeatherSystem, WEATHER_BUDGET, WEATHER_QUALITIES, createFactionWeather, dispose, setWeatherQuality, update, weatherLook, weatherTriangles } from './index.ts'
import { instanceSeeds, windTravel } from './presets.ts'
import { SPRITE_CELL, noisePixels, spritePixels, textureHolders } from './textures.ts'

const SEEDS = [0, 1, 2, 7, 99, 4242, -3, 1.5]
const length = (v: readonly number[]): number => Math.hypot(...v)

// ---- looks: the same seed the same city, another seed another day of the same place
for (const f of FACTION_IDS) {
  assert.deepEqual(weatherLook(f, 7), weatherLook(f, 7), `${f} repeats`)
  assert.notEqual(JSON.stringify(weatherLook(f, 7)), JSON.stringify(weatherLook(f, 8)), `${f} varies`)
  for (const s of SEEDS) {
    const l = weatherLook(f, s)
    assert.ok(Math.abs(length(l.skySun) - 1) < 1e-6 && Math.abs(length(l.light.sunDirection) - 1) < 1e-6)
    assert.ok(l.light.sunDirection[1] > 0.2, `${f} is lit from above`)
    assert.ok(Math.abs(Math.hypot(l.wind.x, l.wind.z) - 1) < 1e-6)
    assert.ok(l.sky.cover > 0 && l.sky.cover < 1)
    // the light comes from the side of the sky that glows
    assert.ok(l.skySun[0] * l.light.sunDirection[0] + l.skySun[2] * l.light.sunDirection[2] > 0)
    assert.equal(l.sky.zenith, weatherLook(f, 1).sky.zenith, `${f} keeps its colours`)
  }
}
assert.deepEqual(weatherLook('tide', NaN), weatherLook('tide', 0), 'a bad seed is seed 0')

// each faction's own weather
const [tide, stone, flame, gale] = (['tide', 'stone', 'flame', 'gale'] as const).map((f) => weatherLook(f, 1))
assert.ok(tide.aurora && tide.particles.sprite === 'flake' && tide.particles.rise < 0 && tide.skySun[1] < 0 && tide.sky.stars > 0)
assert.ok(stone.shafts?.kind === 'beam' && stone.particles.scatter > 0.5 && stone.sky.disc > 0)
assert.ok(flame.shafts?.kind === 'veil' && flame.particles.heat === 1 && flame.particles.rise > 0 && flame.sky.shimmer === 1)
assert.ok(gale.streamers && gale.wind.speed > 4 * Math.max(tide.wind.speed, stone.wind.speed, flame.wind.speed))
assert.ok(gale.sky.cloudSpeed > 2 * Math.max(tide.sky.cloudSpeed, stone.sky.cloudSpeed, flame.sky.cloudSpeed))

// ---- wind only ever blows forward
for (const l of [tide, stone, flame, gale]) {
  let was = windTravel(0, l.wind.gust)
  for (let t = 0.1; t < 60; t += 0.1) {
    const now = windTravel(t, l.wind.gust)
    assert.ok(now > was)
    was = now
  }
}

// ---- budgets: every step up spends more, and a phone's level is small
for (const f of FACTION_IDS) {
  const [low, medium, high] = WEATHER_QUALITIES.map((q) => weatherTriangles(weatherLook(f, 1), q))
  assert.ok(low < medium && medium < high, f)
  assert.ok(low < 1600 && high < 8000, `${f}: ${low} / ${high} triangles`)
}
const thick = WEATHER_QUALITIES.map((q) => WEATHER_BUDGET[q].particles / WEATHER_BUDGET[q].box ** 3)
assert.ok(Math.max(...thick) / Math.min(...thick) < 1.3, 'the air looks as full on a phone')

// ---- instance numbers
const some = instanceSeeds(5, 0, 3000)
assert.deepEqual(some, instanceSeeds(5, 0, 3000))
assert.notEqual(some[0], instanceSeeds(5, 1, 1)[0], 'layers differ')
assert.notEqual(some[0], instanceSeeds(6, 0, 1)[0], 'seeds differ')
assert.ok(some.every((v) => v >= 0 && v < 1))
assert.ok(Math.abs(some.reduce((a, b) => a + b, 0) / some.length - 0.5) < 0.02)

// ---- pictures
const N = 64
const noise = noisePixels(N)
for (let c = 0; c < 4; c++) {
  const v = Array.from({ length: N * N }, (_, i) => noise[i * 4 + c])
  // no spread: 4096 numbers are too many arguments for some engines
  assert.equal(v.reduce((a, b) => Math.min(a, b)), 0)
  assert.equal(v.reduce((a, b) => Math.max(a, b)), 255)
  // it tiles: across the seam it changes no more than anywhere else
  const step = (x: number): number => {
    let sum = 0
    for (let y = 0; y < N; y++) sum += Math.abs(v[y * N + x] - v[y * N + ((x + 1) % N)])
    return sum / N
  }
  const inside = Array.from({ length: N - 1 }, (_, x) => step(x)).reduce((a, b) => Math.max(a, b))
  assert.ok(step(N - 1) <= inside * 1.1, `channel ${c} has no seam`)
}
const sprites = spritePixels()
const width = SPRITE_CELL * 4
for (let s = 0; s < 4; s++) {
  let most = 0
  for (let j = 0; j < SPRITE_CELL; j++) {
    for (let i = 0; i < SPRITE_CELL; i++) {
      const v = sprites[j * width + s * SPRITE_CELL + i]
      most = Math.max(most, v)
      if (i === 0 || j === 0 || i === SPRITE_CELL - 1 || j === SPRITE_CELL - 1) assert.equal(v, 0, `sprite ${s} is clear at its edge`)
    }
  }
  assert.ok(most > 220, `sprite ${s} shows`)
}

// ---- the system
const meshes = (s: FactionWeatherSystem): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[] => s.group.children as never
const count = (s: FactionWeatherSystem, name: string): number =>
  (meshes(s).find((m) => m.name === name)?.geometry as THREE.InstancedBufferGeometry | undefined)?.instanceCount ?? -1

const scene = new THREE.Scene()
for (const f of FACTION_IDS) {
  const s = createFactionWeather({ scene, faction: f, seed: 3, quality: 'low' })
  assert.equal(scene.children[0], s.group)
  assert.ok(s.info().drawCalls <= 3, `${f} costs at most three draw calls`)
  assert.equal(count(s, 'faction-particles'), WEATHER_BUDGET.low.particles)
  const programs = meshes(s).map((m) => m.material.fragmentShader + m.material.version)
  s.setWeatherQuality('high')
  assert.equal(s.quality, 'high')
  assert.equal(count(s, 'faction-particles'), WEATHER_BUDGET.high.particles)
  assert.deepEqual(meshes(s).map((m) => m.material.fragmentShader + m.material.version), programs, 'no shader is compiled again')
  // what info says is what the meshes hold
  const drawn = meshes(s).reduce((n, m) => n + ((m.geometry.index?.count ?? 0) / 3) * ((m.geometry as THREE.InstancedBufferGeometry).instanceCount ?? 1), 0)
  assert.equal(s.info().triangles, drawn, f)
  // every uniform a shader asks for is there
  for (const m of meshes(s)) {
    const text = m.material.vertexShader + m.material.fragmentShader
    for (const [, name] of text.matchAll(/uniform \w+ (\w+);/g)) assert.ok(name in m.material.uniforms, `${m.name} ${name}`)
  }
  s.dispose()
  assert.equal(scene.children.length, 0)
  assert.equal(textureHolders(), 0)
}

// time: long gaps are cut, bad steps ignored, twins stay alike
const a = createFactionWeather({ faction: 'gale', seed: 9 })
const b = new FactionWeatherSystem({ faction: 'gale', seed: 9, sky: false, area: { x: 10, z: 20, radius: 30 }, groundY: 4 })
assert.equal(a.quality, 'medium')
assert.equal(textureHolders(), 2)
for (const dt of [1 / 60, 30, NaN, -1, 0]) update(dt)
assert.ok(Math.abs(a.info().time - (1 / 60 + 0.1)) < 1e-9)
assert.equal(a.info().time, b.info().time)
assert.equal(b.group.children.length, a.group.children.length - 1, 'no sky')
assert.equal(b.info().triangles, a.info().triangles - 2)
a.setIntensity(0)
assert.ok(meshes(a).every((m) => m.visible === (m.name === 'faction-sky')), 'only the sky is left')
a.setIntensity(1)
assert.ok(meshes(a).every((m) => m.visible))

// the page's quality goes to all, and to those that come after
setWeatherQuality('low')
assert.equal(a.quality, 'low')
assert.equal(b.quality, 'low')
setWeatherQuality('ultra' as never)
const c = createFactionWeather({ faction: 'flame', area: { x: 100, z: 0, radius: 50 }, groundY: 2 })
assert.equal(c.quality, 'low')
assert.equal(c.heatSources().length, 4)
assert.ok(c.heatSources().every((h) => h.y === 2 && Math.hypot(h.x - 100, h.z) < 50))
assert.equal(a.heatSources().length, 0)

// teardown: everything it made is freed, once
let freed = 0
for (const s of [a, b, c]) {
  for (const m of meshes(s)) {
    m.geometry.addEventListener('dispose', () => freed++)
    m.material.addEventListener('dispose', () => freed++)
  }
}
const parts = [a, b, c].reduce((n, s) => n + s.group.children.length * 2, 0)
a.dispose()
a.dispose()
assert.equal(textureHolders(), 2)
dispose()
assert.equal(freed, parts)
assert.equal(textureHolders(), 0)
assert.ok(a.disposed && b.disposed && c.disposed)
a.update(1)
a.setWeatherQuality('high')
assert.throws(() => createFactionWeather({ faction: 'sand' as FactionId }))
assert.equal(textureHolders(), 0, 'a refused one holds nothing')

console.log('faction weather: ok')
