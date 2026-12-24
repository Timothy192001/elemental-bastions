// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning <this file>
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import { distanceToPolygon, isWalkable, starterBaseLayout } from '../../layout/index.ts'
import {
  FACTION_THEMES,
  FIRE,
  FIRE_LIGHT,
  QUALITY,
  TIMES_OF_DAY,
  atmosphereLook,
  changesPlaces,
  cityPlaces,
  createCityAtmosphere,
  firePoint,
  fixtureCircles,
  flicker,
  mixLook,
  newSlots,
  pickFires,
  reachLevel,
  stepSlots,
  sunDirection,
  type AtmosphereLook,
} from './index.ts'

// ---- looks
const luma = (c: readonly number[]): number => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722
const flat = (l: AtmosphereLook): number[] => Object.values(l).flat() as number[]
for (const f of FACTION_IDS) {
  for (const t of TIMES_OF_DAY) {
    const l = atmosphereLook(f, t)
    assert.ok(flat(l).every((v) => Number.isFinite(v) && v >= 0), `${f} ${t}: every number is real`)
    assert.ok(l.sunElevation > 0 && l.fogDensity < 0.02, `${f} ${t}: sun up, and the far wall still shows`)
  }
  const night = atmosphereLook(f, 'night')
  const noon = atmosphereLook(f, 'midday')
  assert.ok(noon.sunIntensity > night.sunIntensity * 3 && noon.lamps === 0 && night.lamps === 1)
  assert.ok(night.fire > noon.fire && luma(noon.fogColor) > luma(night.fogColor) * 8)
}
const looks = FACTION_IDS.map((f) => JSON.stringify(atmosphereLook(f, 'goldenHour')))
assert.equal(new Set(looks).size, 4, 'each faction has its own light')
assert.deepEqual(atmosphereLook('stone', 'dawn', FACTION_THEMES.tide), atmosphereLook('tide', 'dawn'), 'a theme is all that differs')
assert.equal(atmosphereLook('gale', 'dawn', { wind: 9 }).wind, 9)

// ---- blends: they start and end where they should and never jump, any hour to any other
for (const a of TIMES_OF_DAY) {
  for (const b of TIMES_OF_DAY) {
    const p = atmosphereLook('flame', a)
    const q = atmosphereLook('flame', b)
    const close = (x: AtmosphereLook, y: AtmosphereLook, by: number, what: string): void =>
      flat(x).forEach((v, i) => assert.ok(Math.abs(v - flat(y)[i]) <= by, `${a} to ${b}: ${what} (${i})`))
    close(mixLook(p, q, 0), p, 1e-9, 'start')
    close(mixLook(p, q, 1), q, 1e-9, 'end')
    let last = mixLook(p, q, 0)
    for (let k = 1; k <= 200; k++) {
      const now = mixLook(p, q, k / 200)
      assert.ok(Math.abs(now.sunIntensity - last.sunIntensity) < 0.06, 'light without steps')
      const u = sunDirection(last.sunAzimuth, last.sunElevation)
      const v = sunDirection(now.sunAzimuth, now.sunElevation)
      const moved = Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2])
      assert.ok(moved < 0.02 || now.sunIntensity + last.sunIntensity < 0.08, `${a} to ${b}: the sun only jumps in the dark`)
      last = now
    }
  }
}
assert.ok(changesPlaces(atmosphereLook('stone', 'twilight'), atmosphereLook('stone', 'night')))
assert.ok(!changesPlaces(atmosphereLook('stone', 'midday'), atmosphereLook('stone', 'goldenHour')))
const wrapA = { ...atmosphereLook('stone', 'dawn'), sunAzimuth: 350 }
assert.equal(mixLook(wrapA, { ...wrapA, sunAzimuth: 20 }, 0.5).sunAzimuth, 5, 'the short way round north')

// ---- places
for (const f of FACTION_IDS) {
  for (let seed = 0; seed < 25; seed++) {
    const layout = starterBaseLayout(f, seed)
    const p = cityPlaces(layout, seed)
    assert.deepEqual(p, cityPlaces(layout, seed), 'same seed, same city')
    assert.equal(new Set(p.fires.map((x) => x.id)).size, p.fires.length)
    const count = (kind: string): number => p.fires.filter((x) => x.kind === kind).length
    assert.ok(count('brazier') >= 16 && count('lantern') >= 10 && count('hearth') === 1 && p.vents.length === 1, `${f} ${seed}`)
    const { inner } = layout.walls
    for (const x of p.fires) {
      const at = firePoint(x)
      assert.ok(at.x > inner.minX && at.x < inner.maxX && at.z > inner.minZ && at.z < inner.maxZ, `${x.id} burns inside the walls`)
      assert.ok(layout.solids.every((s) => s.height < at.y || distanceToPolygon(s.area, at.x, at.z) > 0.2), `${x.id} is not in a wall`)
    }
    for (const c of fixtureCircles(p)) {
      for (const s of [...layout.npcs, ...layout.interactions, layout.spawn]) {
        assert.ok(Math.hypot(s.x - c.x, s.z - c.z) > c.r + 0.5, `${f} ${seed}: ${c.id} leaves ${s.id} room`)
      }
      for (const w of layout.paths) {
        for (let k = 0; k <= 20; k++) {
          const x = w.start.x + ((w.end.x - w.start.x) * k) / 20
          const z = w.start.z + ((w.end.z - w.start.z) * k) / 20
          assert.ok(!isWalkable(layout, x, z) || Math.hypot(x - c.x, z - c.z) > c.r + 1.5, `${c.id} is off ${w.id}`)
        }
      }
    }
  }
}

// ---- flicker and the light pool
for (const [kind, { flicker: depth }] of Object.entries(FIRE_LIGHT)) {
  let sum = 0
  for (let i = 0; i < 6000; i++) {
    const v = flicker(i / 60, 3.3, depth)
    assert.ok(v >= 1 - depth - 1e-9 && v <= 1 + depth + 1e-9, kind)
    sum += v
  }
  assert.ok(Math.abs(sum / 6000 - 1) < 0.03, `${kind} is as bright on the whole as a steady one`)
}
assert.equal(reachLevel(0), 1)
assert.equal(reachLevel(FIRE.far), 0)
const row = Array.from({ length: 30 }, (_, i) => ({ x: i * 4, y: 2, z: 0, kind: 'brazier' as const }))
assert.deepEqual(pickFires(row, { x: 0, y: 2, z: 0 }, 3, new Set()), [0, 1, 2], 'nearest first')
assert.deepEqual(pickFires(row, { x: 900, y: 2, z: 0 }, 3, new Set()), [], 'none from far off')
assert.deepEqual(pickFires(row, { x: 6.2, y: 2, z: 0 }, 1, new Set([1])), [1], 'the one that is lit stays lit')
const lamps = [{ x: 0, y: 2, z: 0, kind: 'lantern' as const }, row[3]]
assert.deepEqual(pickFires(lamps, { x: 0, y: 2, z: 0 }, 1, new Set()), [0])
assert.deepEqual(pickFires(lamps, { x: 0, y: 2, z: 0 }, 1, new Set(), false), [1], 'a lantern that is out takes no light from a fire')
const slots = newSlots(2)
for (let i = 0; i < 60; i++) stepSlots(slots, [0, 1], 1 / 60)
assert.deepEqual(slots.map((s) => s.at).sort(), [0, 1])
assert.ok(slots.every((s) => s.level === 1))
for (let i = 0; i < 120; i++) {
  const was = slots.map((s) => ({ ...s }))
  stepSlots(slots, [1, 7], 1 / 60)
  slots.forEach((s, k) => assert.ok(s.at === was[k].at || was[k].level <= 1 / 60 / FIRE.fade + 1e-9, 'a light moves only in the dark'))
}
assert.deepEqual(slots.map((s) => s.at).sort(), [1, 7])

// ---- the whole thing, without a renderer
const lightsIn = (s: THREE.Scene): number => {
  let n = 0
  s.traverse((o) => void ((o as THREE.Light).isLight && n++))
  return n
}
for (const quality of ['low', 'medium', 'high'] as const) {
  const scene = new THREE.Scene()
  const own = new THREE.Fog(0x123456, 10, 90)
  scene.fog = own
  const city = createCityAtmosphere(scene, { faction: 'stone', seed: 4, quality, time: 'dawn' })
  const total = QUALITY[quality].lights + 3
  assert.equal(lightsIn(scene), total)
  assert.ok(scene.fog instanceof THREE.FogExp2)
  const cam = { x: 0, y: 3, z: 10 }
  city.setTimeOfDay('night', 2)
  city.update(1 / 60, cam)
  assert.equal(city.info().blending, true)
  // changing its mind half way starts from what is on screen
  for (let i = 0; i < 50; i++) city.update(1 / 60, cam)
  const mid = city.look.hemiIntensity
  city.setTimeOfDay('midday', 2)
  city.update(1 / 60, cam)
  assert.ok(Math.abs(city.look.hemiIntensity - mid) < 0.01)
  for (let i = 0; i < 130; i++) city.update(1 / 60, cam)
  assert.deepEqual(city.look, atmosphereLook('stone', 'midday'))
  assert.equal(city.info().blending, false)
  for (const f of FACTION_IDS) {
    city.setFaction(f, undefined, 0)
    for (let i = 0; i < 60; i++) city.update(1 / 60, cam)
    assert.equal(lightsIn(scene), total, 'the number of lights never changes')
    assert.deepEqual(city.look, atmosphereLook(f, 'midday'))
    const info = city.info()
    assert.ok(info.lit > 0 && info.lit <= info.lights)
    let calls = 0
    let triangles = 0
    city.root.traverse((o) => {
      const m = o as THREE.InstancedMesh
      if (!m.isMesh) return
      calls++
      const g = m.geometry
      const n = g.index ? g.index.count : g.getAttribute('position').count
      triangles += (n / 3) * (m.isInstancedMesh ? m.count : (g as THREE.InstancedBufferGeometry).instanceCount)
      for (const name of ['position', 'normal', 'uv']) {
        const a = g.getAttribute(name)
        for (let i = 0; a && i < a.array.length; i++) assert.ok(Number.isFinite(a.array[i]), `${m.name} ${name}`)
      }
    })
    assert.ok(calls <= 14, `${calls} draw calls`)
    assert.ok(triangles < 60000, `${f}: ${triangles} triangles`)
  }
  // far from everything no light is paid for; a moved city takes its fires along
  for (let i = 0; i < 60; i++) city.update(1 / 60, { x: 900, y: 3, z: 0 })
  assert.equal(city.info().lit, 0)
  city.root.position.set(900, 0, 0)
  for (let i = 0; i < 60; i++) city.update(1 / 60, { x: 900, y: 3, z: 0 })
  assert.ok(city.info().lit > 0)
  city.dispose()
  city.dispose()
  city.update(1 / 60, cam)
  assert.equal(scene.children.length, 0)
  assert.equal(scene.fog, own, 'the old fog is back')
}
const second = new THREE.Scene()
const plain = createCityAtmosphere(second, { faction: 'tide', sky: false, fixtures: false, quality: 'low' })
assert.equal(second.fog, null)
assert.equal(lightsIn(second), QUALITY.low.lights, 'a second city brings only its fires')
assert.equal(plain.root.children.filter((o) => (o as THREE.Mesh).isMesh).length, 4)
plain.dispose()

console.log('city lighting-atmosphere: ok')
