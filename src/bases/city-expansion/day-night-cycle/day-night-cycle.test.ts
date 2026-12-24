import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import { distanceToPolygon, distanceToSegment, starterBaseLayout } from '../../layout/index.ts'
import { FITTINGS, buildFitting, shelvesHeld } from './fittings.ts'
import { IGNITE, makeLamp, lampLight, settleLamp, stepLamp, wantsLight } from './ignite.ts'
import { CITY_PHASES, CLOCK, CityDayNightController, LAMP_KINDS, LAMP_RADIUS, PHASE_HOUR, cityLampSpots, createCityDayNight, dispose, phaseAt, setTimeOfDay, update, type CityPhase } from './index.ts'
import { LOOK_COLORS, LOOK_NUMBERS, dayVariation, groundLight, luminance, sampleCycle } from './phases.ts'

const near = (a: number, b: number, by: number): boolean => Math.abs(a - b) <= by
const vary = dayVariation(1)

// ---- the day
for (const p of CITY_PHASES) assert.equal(phaseAt(PHASE_HOUR[p]), p)
assert.equal(phaseAt(-1), 'starlit-night')
assert.equal(phaseAt(36), 'noon')
assert.deepEqual(dayVariation(4), dayVariation(4))
assert.notEqual(dayVariation(4).azimuth, dayVariation(5).azimuth)

for (const f of FACTION_IDS) {
  // Nothing jumps from one minute to the next, midnight included, and nothing is ever not a number.
  let last = sampleCycle(f, 24 - 1 / 60, vary)
  let lastDir = [...last.keyDir]
  for (let m = 0; m < 24 * 60; m++) {
    const l = sampleCycle(f, m / 60, vary)
    for (const n of LOOK_NUMBERS) {
      assert.ok(Number.isFinite(l[n]) && l[n] >= 0, `${f} ${n} at ${m}`)
      assert.ok(near(l[n], last[n], n.startsWith('fog') ? 6 : 0.09), `${f} ${n} jumps at ${m / 60}`)
    }
    for (const c of LOOK_COLORS) for (let k = 0; k < 3; k++) assert.ok(l[c][k] >= 0 && l[c][k] <= 1 && near(l[c][k], last[c][k], 0.03), `${f} ${c} at ${m / 60}`)
    assert.ok(near(l.keyPower, last.keyPower, 0.25), `${f} key light at ${m / 60}`)
    assert.ok(near(Math.hypot(...l.keyDir), 1, 1e-6) && l.keyDir[1] > 0.1)
    // the sun hands over to the moon only while neither shines
    const turned = Math.hypot(l.keyDir[0] - lastDir[0], l.keyDir[2] - lastDir[2])
    if (turned > 0.05) assert.ok(Math.min(l.keyPower, last.keyPower) < 0.02, `${f} shadows swing at ${m / 60}`)
    // it is never too dark to play
    assert.ok(groundLight(l) > 0.035, `${f} too dark at ${m / 60}: ${groundLight(l)}`)
    last = l
    lastDir = [...l.keyDir]
  }
  assert.ok(groundLight(sampleCycle(f, 12, vary)) > 4 * groundLight(sampleCycle(f, 0, vary)), `${f}: day is brighter than night`)
}

const night = (f: (typeof FACTION_IDS)[number]) => sampleCycle(f, 0, vary)
assert.ok(night('tide').aurora === 1 && FACTION_IDS.every((f) => f === 'tide' || night(f).aurora === 0), 'the aurora is Tide’s')
assert.ok(night('flame').ember === 1 && FACTION_IDS.every((f) => f === 'flame' || night(f).ember === 0), 'the ember glow is Flame’s')
assert.ok(FACTION_IDS.every((f) => f === 'gale' || night(f).moonPower * luminance(night(f).moon) < night('gale').moonPower * luminance(night('gale').moon)), 'Gale has the brightest moon')
assert.ok(night('stone').horizon[0] > night('stone').horizon[2] * 2, 'Stone’s night is amber')
// shade by night: blue-green, red, silver-blue
assert.ok(night('tide').shadowTint[2] > night('tide').shadowTint[0] * 2)
assert.ok(night('flame').shadowTint[0] > night('flame').shadowTint[2])
assert.equal(sampleCycle('stone', 12, vary).darkness, 0)
assert.equal(night('stone').darkness, 1)

// ---- one lamp
const lamp = makeLamp('brazier', 0.5, 9)
assert.deepEqual(lamp, makeLamp('brazier', 0.5, 9))
assert.equal(stepLamp(lamp, 0, 12, 0.1), false)
assert.equal(lampLight(lamp, 3), 0)
assert.equal(stepLamp(lamp, 1, 20, 0.05), true, 'it catches')
assert.equal(stepLamp(lamp, 1, 20, 0.05), false, 'once')
let most = 0
for (let i = 0; i < 40; i++) {
  stepLamp(lamp, 1, 20, 0.05)
  most = Math.max(most, lampLight(lamp, i * 0.05))
}
assert.ok(lamp.level > 0.95 && most > 1.15, `flares as it catches: ${most}`)
assert.equal(wantsLight(lamp, lamp.at - IGNITE.hold / 2, 20), true, 'does not flicker on the line')
assert.equal(wantsLight({ ...lamp, on: false }, lamp.at - IGNITE.hold / 2, 20), false)
for (let i = 0; i < 200; i++) stepLamp(lamp, 0, 8, 0.05)
assert.equal(lampLight(lamp, 0), 0, 'and goes right out')
// steps of any size end in the same place
const [a, b] = [makeLamp('torch', 0, 3), makeLamp('torch', 0, 3)]
for (let i = 0; i < 60; i++) stepLamp(a, 1, 21, 1 / 60)
for (let i = 0; i < 10; i++) stepLamp(b, 1, 21, 1 / 10)
assert.ok(near(a.level, b.level, 1e-9))
// windows go dark one after another through the night, some never lit; fires burn till morning
const windows = Array.from({ length: 300 }, (_, i) => makeLamp('window', 0.5, i))
const lit = (h: number): number => windows.filter((w) => wantsLight(w, 1, h)).length
assert.ok(lit(20) > 230 && lit(20) < 275, `${lit(20)}`)
assert.ok(lit(0) < lit(20) && lit(2) < lit(0) && lit(4) === 0)
const old = makeLamp('lantern', 0, 1)
settleLamp(old, 1, 4)
assert.equal(old.level, 1)

// ---- where they stand
for (const f of FACTION_IDS)
  for (let seed = 0; seed < 12; seed++) {
    const layout = starterBaseLayout(f, seed)
    const spots = cityLampSpots(layout)
    assert.deepEqual(spots, cityLampSpots(starterBaseLayout(f, seed)))
    for (const k of LAMP_KINDS) assert.ok(spots.some((s) => s.kind === k), `${f} ${seed} has a ${k}`)
    assert.ok(spots.length < 130)
    for (const s of spots) {
      assert.ok((s.order ?? -1) >= 0 && (s.order ?? 2) <= 1)
      const r = LAMP_RADIUS[s.kind]
      if (!r) continue
      assert.ok(layout.paths.every((p) => distanceToSegment(p.start, p.end, s.x, s.z) >= p.width / 2 + r), 'off the paths')
      assert.ok(layout.solids.every((o) => distanceToPolygon(o.area, s.x, s.z) >= r), 'clear of solids')
      assert.ok([...layout.npcs, ...layout.interactions].every((p) => Math.hypot(p.x - s.x, p.z - s.z) > r + 1), 'out of people’s way')
      if (s.kind === 'lantern') {
        // (at a crossing another path may be nearer than its own)
        const over = layout.paths.some((p) => {
          const off = (d: number): number => distanceToSegment(p.start, p.end, s.x + Math.sin(s.yaw) * d, s.z + Math.cos(s.yaw) * d)
          return near(off(0) - p.width / 2, 0.7, 0.01) && near(off(0) - off(0.5), 0.5, 0.01)
        })
        assert.ok(over, 'the arm reaches over the path')
      }
    }
    assert.ok(!cityLampSpots(layout, { windows: false }).some((s) => s.kind === 'window'))
  }
assert.notEqual(JSON.stringify(cityLampSpots(starterBaseLayout('stone', 1))), JSON.stringify(cityLampSpots(starterBaseLayout('stone', 2))))

// ---- shapes: whole, true to size, light enough
for (const f of FACTION_IDS)
  for (const k of LAMP_KINDS) {
    const g = buildFitting(k, f)
    g.computeBoundingBox()
    const size = g.boundingBox!.getSize(new THREE.Vector3())
    assert.ok([...g.getAttribute('position').array, ...g.getAttribute('normal').array].every(Number.isFinite), `${f} ${k}`)
    const tall = { brazier: [1.1, 1.5], torch: [0.6, 0.95], lantern: [3, 3.4], window: [1.8, 2.2] }[k]
    assert.ok(size.y > tall[0] && size.y < tall[1], `${f} ${k} is ${size.y} m tall`)
    assert.ok(g.getAttribute('position').count / 3 < 2000, `${f} ${k}: ${g.getAttribute('position').count / 3}`)
    if (k === 'brazier' || k === 'lantern') assert.ok(near(g.boundingBox!.min.y, 0, 0.03), 'stands on the ground')
  }
assert.equal(new Set(FACTION_IDS.map((f) => FITTINGS[f].light)).size, 4)

// ---- the controller
const scene = new THREE.Scene()
const fog = new THREE.Fog(0x123456, 5, 50)
scene.fog = fog
const heard: CityPhase[] = []
const layout = starterBaseLayout('stone', 3)
const city = createCityDayNight({ scene, faction: 'stone', seed: 3, spots: cityLampSpots(layout), time: 'golden-hour', dayLength: 60, quality: 'high', onPhase: (p) => heard.push(p) })
assert.ok(city instanceof CityDayNightController)
assert.equal(city.phase, 'golden-hour')
assert.equal(city.info().lit, 0)
assert.ok(city.info().drawCalls <= 10, `${city.info().drawCalls} draws`)
assert.ok(city.info().triangles < 90_000, `${city.info().triangles}`)
const slots = (): THREE.PointLight[] => city.group.children.filter((o): o is THREE.PointLight => o instanceof THREE.PointLight)
assert.equal(slots().length, 4)

// an evening: lamps catch one after another, not together
const counts: number[] = []
for (let t = 0; t < 6; t += 0.05) {
  city.update(0.05)
  counts.push(city.info().lit)
}
assert.ok(near(city.hour, 18 + (6 / 60) * 24, 0.05), `${city.hour}`)
assert.ok(counts.at(-1)! > city.info().lamps * 0.75)
assert.ok(new Set(counts).size > 15, 'the lighting runs through the city')
assert.deepEqual(heard, ['dusk'])
assert.ok(slots().some((s) => s.intensity > 1), 'lamps by the player give real light')

// quality: counts only, never the number of lights
city.setQuality('low')
for (let i = 0; i < 20; i++) city.update(0.05)
assert.equal(slots().length, 4)
assert.ok(slots().every((s) => s.intensity === 0))

// gliding runs on through the night to the morning, never back
city.setTimeOfDay('dawn', { over: 2 })
let before = city.hour
let gone = 0
for (let i = 0; i < 40; i++) {
  city.update(0.05)
  gone += (city.hour - before + 24) % 24
  before = city.hour
}
assert.ok(near(city.hour, PHASE_HOUR.dawn, 1e-6) && gone < 24)
assert.deepEqual(heard, ['dusk', 'starlit-night', 'dawn'])

// bad times and steps change nothing
const h = city.hour
city.paused = true
city.setTimeOfDay(Number.NaN)
city.setTimeOfDay('teatime' as CityPhase)
city.update(Number.NaN)
city.update(-5)
city.update(1)
assert.equal(city.hour, h)
city.paused = false
city.update(1e6)
assert.ok((city.hour - h + 24) % 24 <= (CLOCK.longestStep / 60) * 24 + 1e-9, 'a tab that comes back does not leap')

// another kit's windows follow, and are given back
const theirs = new THREE.MeshStandardMaterial({ emissiveIntensity: 1.4 })
city.adoptGlow(theirs)
city.setTimeOfDay('noon')
assert.equal(theirs.emissiveIntensity, 0)
city.setTimeOfDay('starlit-night', { settle: true })
assert.equal(theirs.emissiveIntensity, 1.4)
city.setTimeOfDay(12)
assert.equal(theirs.emissiveIntensity, 0)

// a second district, moved and turned, by the same sun; shapes are shared
const twin = city.addLamps({ spots: [{ kind: 'torch', x: 1, y: 2, z: 0, yaw: 0 }], faction: 'tide', seed: 8, x: 100, yaw: Math.PI / 2 })
assert.ok(near(twin.sources[0].x, 100 + 0.36 + 0.55, 0.01) && near(twin.sources[0].z, -1, 0.01), `${twin.sources[0].x} ${twin.sources[0].z}`)
assert.equal(shelvesHeld(), 2)
city.removeLamps(twin)
assert.equal(shelvesHeld(), 1)

// the game's own lights are borrowed and come back as they were
const other = new THREE.Scene()
const sun = new THREE.DirectionalLight(0xabcdef, 2)
const hemi = new THREE.HemisphereLight(0x111111, 0x222222, 0.4)
other.add(sun, hemi)
const guest = createCityDayNight({ scene: other, faction: 'gale', sun, hemi, sky: false, pointLights: 0, time: 0 })
assert.ok(sun.intensity !== 2 && other.fog)
let lights = 0
other.traverse((o) => (lights += o instanceof THREE.Light ? 1 : 0))
assert.equal(lights, 2)

// module functions reach every city
setTimeOfDay('dusk')
assert.ok(city.phase === 'dusk' && guest.phase === 'dusk')
const t0 = guest.hour
update(0.2)
assert.ok(guest.hour > t0)
dispose()
dispose()
city.dispose()
assert.ok(city.disposed && guest.disposed)
assert.equal(shelvesHeld(), 0)
assert.equal(scene.children.length, 0)
assert.ok(scene.fog === fog && fog.color.getHex() === 0x123456 && fog.near === 5 && fog.far === 50)
assert.equal(theirs.emissiveIntensity, 1.4)
assert.ok(sun.intensity === 2 && sun.color.getHex() === 0xabcdef && hemi.intensity === 0.4 && other.fog === null)
assert.throws(() => createCityDayNight({ scene, faction: 'mud' as never }))

console.log('city day-night cycle: ok')
