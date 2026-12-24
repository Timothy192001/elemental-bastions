// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/city-wildlife/city-wildlife.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS, makeRng, type FactionId } from '../../core/index.ts'
import { citySite, type CityHabitat, type Ground, type WaterRun } from './habitat.ts'
import { createCityWildlife, type CityWildlifeOptions } from './index.ts'
import { wardrobe } from './materials.ts'
import {
  DoveFlock, fishNow, makePose, planButterflies, planEmbers, planFish, planKites, planMoths, planPetals, planSwifts, planWisps,
  poseButterfly, poseDrop, poseEmber, poseFish, poseKite, poseMoth, posePetal, poseRing, poseSwift, poseWisp, type Pose,
} from './motion.ts'
import { birdGeometry, BUTTERFLY_LOOK, DOVE_LOOK, dropGeometry, fishGeometry, KITE_LOOK, MOTH_LOOK, petalGeometry, reachOf, shardGeometry, SWIFT_LOOK, wingedGeometry } from './shapes.ts'
import { DOVE, EMBER, FISH, PETAL, POPULATION, type WildlifeQuality } from './species.ts'

let passed = 0
const test = (name: string, run: () => void): void => {
  try {
    run()
    passed++
  } catch (e) {
    console.error('FAIL', name)
    throw e
  }
}
const canal: WaterRun = { rect: { minX: -0.7, maxX: 0.7, minZ: -14, maxZ: 9 }, level: -0.3 }
const pool: WaterRun = { rect: { minX: 10, maxX: 11.2, minZ: 3, maxZ: 4.1 }, level: 0.2 }
const flat: Ground = { heightAt: () => 0, blocked: () => false }
const home: CityHabitat = {
  radius: 38, water: [canal, pool], lamps: [{ x: 3, y: 2.4, z: 1 }, { x: -6, y: 2.4, z: 8 }],
  flowers: Array.from({ length: 9 }, (_, i) => ({ x: i * 2 - 8, y: 0.4, z: (i * 7) % 11 })), courts: [{ x: 0, z: 0, radius: 3 }, { x: 18, z: 4, radius: 3 }],
}
const sound = (p: Pose): boolean => [p.x, p.y, p.z, p.yaw, p.pitch, p.roll, p.scale, ...p.anim].every(Number.isFinite) && p.scale >= 0
/** Every pose along `seconds`, at 60 a second: sound, and no faster than `fastest` metres a second. */
function follow(pose: (t: number, out: Pose) => void, fastest: number, seconds = 60, each?: (p: Pose, t: number) => void): void {
  const p = makePose()
  let last: [number, number, number] | null = null
  for (let t = 0; t < seconds; t += 1 / 60) {
    pose(t, p)
    assert.ok(sound(p), `a sound pose at ${t}`)
    if (last) {
      const v = Math.hypot(p.x - last[0], p.y - last[1], p.z - last[2]) * 60
      assert.ok(v < fastest, `${v.toFixed(1)} m/s at ${t.toFixed(2)}`)
    }
    last = [p.x, p.y, p.z]
    each?.(p, t)
  }
}

test('every faction has creatures, and more of them at higher quality', () => {
  for (const f of FACTION_IDS) {
    const kinds = Object.values(POPULATION[f])
    assert.ok(kinds.length >= 2)
    for (const k of kinds) assert.ok(k.low > 0 && k.low < k.medium && k.medium < k.high)
  }
})

test('sky birds fly smoothly over the city, nose first', () => {
  const nose = (pose: (t: number, out: Pose) => void): void => {
    const a = makePose()
    const b = makePose()
    for (let t = 0; t < 40; t += 0.7) {
      pose(t, a)
      pose(t + 0.02, b)
      const way = Math.atan2(b.x - a.x, b.z - a.z)
      assert.ok(Math.cos(way - a.yaw) > 0.97)
    }
  }
  for (const k of planKites(makeRng(3), 9, home)) {
    follow((t, o) => poseKite(k, t, o), 13, 40, (p) => assert.ok(p.y > 11 && Math.hypot(p.x, p.z) < 65))
    nose((t, o) => poseKite(k, t, o))
  }
  for (const s of planSwifts(makeRng(4), 12, home)) {
    follow((t, o) => poseSwift(s, t, o), 34, 30, (p) => assert.ok(p.y > 3.5))
    nose((t, o) => poseSwift(s, t, o))
  }
})

test('a bird banks into its turn', () => {
  const k = planKites(makeRng(8), 1, home)[0]
  const a = makePose()
  const b = makePose()
  let right = 0
  for (let i = 0; i < 100; i++) {
    poseKite(k, i * 0.5, a)
    poseKite(k, i * 0.5 + 0.05, b)
    // Turning toward its +x, that wing drops.
    if (Math.sign(Math.sin(b.yaw - a.yaw)) === -Math.sign(a.roll)) right++
  }
  assert.ok(right > 95, `${right}`)
})

test('moths keep to their lamp, embers rise and go out', () => {
  for (const m of planMoths(makeRng(5), 12, home))
    follow((t, o) => poseMoth(m, t, flat, o), 9, 30, (p) => assert.ok(Math.hypot(p.x - m.lamp.x, p.z - m.lamp.z) < 2.2 && p.y > 0.2 && p.y < 4))
  const p = makePose()
  for (const e of planEmbers(makeRng(6), 20, home))
    for (let t = 0; t < 20; t += 0.1) {
      poseEmber(e, t, { x: 1, z: 0 }, p)
      assert.ok(sound(p) && p.y >= e.lamp.y && p.y < e.lamp.y + EMBER.life[1] * 1.2 && p.anim[0] >= 0 && p.anim[0] <= 1)
    }
})

test('petals stay round the viewer and vanish where they wrap', () => {
  const focus = { x: 120, z: -40 }
  const p = makePose()
  const was = makePose()
  for (const l of planPetals(makeRng(7), 60)) {
    let seen = false
    for (let t = 0; t < 40; t += 1 / 30) {
      posePetal(l, t, focus, { x: 1.2, z: 0.8 }, flat, p)
      assert.ok(sound(p) && p.y > -0.15 && Math.abs(p.x - focus.x) <= PETAL.box / 2 + 1e-6 && Math.abs(p.z - focus.z) <= PETAL.box / 2 + 1e-6)
      if (t > 0 && Math.hypot(p.x - was.x, p.y - was.y, p.z - was.z) > 1) assert.ok(p.scale < 0.12 && was.scale < 0.12, 'a jump nobody sees')
      seen ||= p.scale > 0.5
      Object.assign(was, p)
    }
    assert.ok(seen)
  }
})

test('fish stay in their water, leap out of it and never jump in place', () => {
  const fish = planFish(makeRng(9), 12, home)
  assert.ok(fish.some((f) => f.run === canal))
  for (const f of [...fish, { ...fish[0], run: pool }]) {
    const { rect, level } = f.run
    let top = -9
    let out = 0
    follow((t, o) => poseFish(f, t, o), 9, 60, (p, t) => {
      assert.ok(p.x > rect.minX && p.x < rect.maxX && p.z > rect.minZ && p.z < rect.maxZ, 'between the banks')
      assert.ok(p.y >= level - FISH.depth - 1e-6)
      const up = p.y - level
      top = Math.max(top, up)
      if (up > 0.02) out++
      const now = fishNow(f, t)
      assert.equal(up > 1e-6, now.up < now.leap.time && up > 1e-6)
    })
    assert.ok(top > FISH.leap[0] * 0.9 && top < FISH.leap[1] * 1.05, `${top}`)
    assert.ok(out > 60, 'out of the water now and then')
  }
  assert.equal(planFish(makeRng(1), 5, { ...home, water: [] }).length, 0)
})

test('splashes come where and when the fish breaks the water, inside the banks', () => {
  const p = makePose()
  const body = makePose()
  for (const f of planFish(makeRng(11), 6, home)) {
    let rings = 0
    let was = 0
    for (let t = 0; t < 40; t += 1 / 60) {
      poseFish(f, t, body)
      poseRing(f, t, 1, p)
      if (p.scale > 0 && was === 0 && t > 0) {
        rings++
        assert.ok(Math.hypot(p.x - body.x, p.z - body.z) < 0.15, 'at the fish')
      }
      was = p.scale
      if (p.scale) assert.ok(p.x - p.scale >= f.run.rect.minX - 0.01 && p.x + p.scale <= f.run.rect.maxX + 0.01)
      for (let i = 0; i < FISH.drops; i++) {
        poseDrop(f, t, i, p)
        assert.ok(sound(p))
        if (p.scale) assert.ok(p.y >= f.run.level && p.y < f.run.level + 0.6)
      }
    }
    assert.ok(rings >= 2, `${rings}`)
  }
})

test('butterflies travel between their flowers and settle on them', () => {
  for (const b of planButterflies(makeRng(12), 12, home)) {
    let rested = 0
    follow((t, o) => poseButterfly(b, t, flat, o), 9, 60, (p) => {
      assert.ok(p.y > 0)
      const at = b.stops.find((s) => Math.hypot(s.x - p.x, s.y + 0.012 - p.y, s.z - p.z) < 1e-6)
      if (at) {
        rested++
        assert.equal(p.pitch, 0)
        assert.ok(p.anim[0] > 0.4 && p.anim[0] < 1.5, 'wings held up, opening and closing')
      }
    })
    assert.ok(rested > 300)
  }
})

test('wisps drift slowly', () => {
  for (const w of planWisps(makeRng(13), 12, home)) follow((t, o) => poseWisp(w, t, flat, o), 3, 30, (p) => assert.ok(p.y > 0.4 && p.anim[0] > 0))
})

test('doves stay down until someone comes near, then fly clear and land on open ground', () => {
  const wall: Ground = { heightAt: () => 0, blocked: (x, z) => x > 1 && x < 1.6 && z > -3 && z < 3 }
  const flock = new DoveFlock(42, 14, home, wall)
  const p = makePose()
  const run = (s: number, who: { x: number; z: number } | null, each?: () => void): void => {
    for (let t = 0; t < s; t += 1 / 60) {
      flock.update(1 / 60, who)
      each?.()
    }
  }
  run(25, null, () => {
    for (const b of flock.birds) {
      assert.ok(b.doing !== 'fly' && !wall.blocked(b.x, b.z))
      flock.pose(b, p)
      assert.ok(sound(p) && p.y < 0.06)
      assert.equal(p.anim[2], 1)
    }
  })
  const me = { x: 0, z: 0 }
  const near = flock.birds.filter((b) => Math.hypot(b.x, b.z) < DOVE.scare)
  assert.ok(near.length > 3)
  flock.update(1 / 60, me)
  assert.ok(near.every((b) => b.doing === 'fly'))
  let high = 0
  let last = flock.birds.map((b) => [b.x, b.z])
  run(9, me, () => {
    flock.birds.forEach((b, i) => {
      assert.ok(Math.hypot(b.x - last[i][0], b.z - last[i][1]) * 60 < 20, 'no jump')
      high = Math.max(high, flock.lift(b))
    })
    last = flock.birds.map((b) => [b.x, b.z])
  })
  assert.ok(high > 1.5)
  assert.ok(flock.birds.every((b) => b.doing !== 'fly' && Math.hypot(b.x, b.z) > DOVE.scare && !wall.blocked(b.x, b.z)))
})

test('the only court taken: they still settle, and are not trapped in the air', () => {
  const one = { ...home, courts: [{ x: 0, z: 0, radius: 9 }] }
  const flock = new DoveFlock(5, 8, one, flat)
  for (let t = 0; t < 12; t += 1 / 60) flock.update(1 / 60, { x: 0, z: 0 })
  assert.ok(flock.birds.every((b) => Math.hypot(b.x, b.z) > DOVE.scare - 0.3 || b.doing === 'fly'))
  for (let t = 0; t < 8; t += 1 / 60) flock.update(1 / 60, null)
  assert.ok(flock.birds.every((b) => b.doing !== 'fly'))
})

test('bodies: whole, within their size, light enough for a phone', () => {
  const all: [string, THREE.BufferGeometry, number, number][] = [
    ['kite', birdGeometry(KITE_LOOK), 2, 1500], ['swift', birdGeometry(SWIFT_LOOK), 2, 1500], ['dove', birdGeometry(DOVE_LOOK), 2, 1700],
    ['moth', wingedGeometry(MOTH_LOOK), 1.3, 800], ['butterfly', wingedGeometry(BUTTERFLY_LOOK), 1.3, 800], ['fish', fishGeometry(), 0.8, 700],
    ['petal', petalGeometry(), 0.7, 32], ['shard', shardGeometry(), 0.7, 40], ['drop', dropGeometry(), 1.8, 80],
  ]
  for (const [name, g, reach, tris] of all) {
    const n = g.getAttribute('normal')
    for (const a of Object.values(g.attributes)) assert.ok(Array.from(a.array as Float32Array).every(Number.isFinite), name)
    for (let i = 0; i < n.count; i++) assert.ok(Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) < 1e-3, `${name} normal ${i}`)
    assert.ok(reachOf(g) < reach, `${name} reach ${reachOf(g)}`)
    const t = (g.index ? g.index.count : g.getAttribute('position').count) / 3
    assert.ok(t <= tris, `${name} ${t} triangles`)
    g.dispose()
  }
  // Facing out: seen from above, the back's normals point up.
  const g = birdGeometry(DOVE_LOOK)
  const [p, n, rig] = ['position', 'normal', 'aRig'].map((k) => g.getAttribute(k))
  for (let i = 0; i < 17 * 11; i++) if (rig.getX(i) === 0 && Math.abs(p.getX(i)) < 1e-6 && p.getZ(i) < 0.05 && p.getZ(i) > -0.2 && p.getY(i) > 0.45) assert.ok(n.getY(i) > 0.5)
})

const city = (o: Partial<CityWildlifeOptions> & { faction: FactionId }) => createCityWildlife({ seed: 4, habitat: { water: [canal] }, ...o })
/** Everything a city has put into its buffers. */
const print = (c: ReturnType<typeof city>): string => c.group.children.map((m) => (m as THREE.InstancedMesh).instanceMatrix.array.slice(0, 160).join()).join('|')

test('the same city twice is the same; another seed is not', () => {
  for (const faction of FACTION_IDS) {
    const [a, b, c] = [city({ faction }), city({ faction }), city({ faction, seed: 5 })]
    for (const x of [a, b, c]) for (let i = 0; i < 90; i++) x.update(1 / 30, { x: 1, z: 1 })
    assert.equal(print(a), print(b))
    assert.notEqual(print(a), print(c))
    for (const x of [a, b, c]) x.dispose()
  }
})

test('phone budget: few draw calls, few triangles', () => {
  for (const faction of FACTION_IDS)
    for (const [quality, most] of [['low', 21000], ['medium', 30000], ['high', 42000]] as [WildlifeQuality, number][]) {
      const c = city({ faction, quality })
      const i = c.info()
      assert.equal(i.faction, faction)
      assert.ok(i.drawCalls <= 5, `${faction} ${i.drawCalls} calls`)
      assert.ok(i.triangles <= most, `${faction} ${quality} ${i.triangles}`)
      c.dispose()
    }
})

test('quality, reduced motion and a frame of any length', () => {
  const c = city({ faction: 'gale', quality: 'low' })
  c.setQuality('high')
  assert.equal(c.info().creatures.petal, POPULATION.gale.petal?.high)
  const calm = city({ faction: 'gale', quality: 'high', reducedMotion: true })
  assert.ok((calm.info().creatures.petal ?? 0) < 70)
  for (const dt of [0, -1, NaN, 5]) c.update(dt)
  assert.ok(!print(c).includes('NaN'))
  c.dispose()
  calm.dispose()
})

test('a city set down elsewhere and turned: the viewer is found in its own metres', () => {
  const c = city({ faction: 'stone', position: { x: 200, z: -50 }, yaw: 1.1, habitat: { courts: [{ x: 5, z: 0, radius: 2 }, { x: -15, z: 0, radius: 2 }] } })
  const at = new THREE.Vector3(5, 0, 0).applyMatrix4(c.group.matrixWorld)
  const doves = c.group.getObjectByName('wildlife-dove') as THREE.InstancedMesh
  const top = (): number => Math.max(...Array.from({ length: doves.count }, (_, i) => doves.instanceMatrix.array[i * 16 + 13]))
  for (let i = 0; i < 60; i++) c.update(1 / 60, { x: 5, z: 0 })
  assert.ok(top() < 0.06, 'someone far off')
  for (let i = 0; i < 30; i++) c.update(1 / 60, at)
  assert.ok(top() > 0.5, 'someone among them')
  c.dispose()
})

test('left alone, it finds places on the starter base; no water, no fish', () => {
  for (const faction of FACTION_IDS)
    for (let seed = 0; seed < 5; seed++) {
      const { habitat, ground } = citySite({ faction, seed })
      assert.ok(habitat.lamps.length >= 3 && habitat.flowers.length >= 6 && habitat.courts.length >= 1)
      for (const c of habitat.courts) assert.ok(!ground.blocked(c.x, c.z))
    }
  const c = createCityWildlife({ faction: 'tide' })
  assert.equal(c.group.getObjectByName('wildlife-fish'), undefined)
  c.dispose()
  assert.equal(citySite({ faction: 'tide', seed: 1, habitat: { water: [{ rect: { minX: 0, maxX: 0.3, minZ: 0, maxZ: 9 }, level: 0 }] } }).habitat.water.length, 0)
})

test('daylight: butterflies sleep at night, moths glow', () => {
  const s = city({ faction: 'stone' })
  const wings = s.group.getObjectByName('wildlife-butterfly') as THREE.InstancedMesh
  const size = (): number => new THREE.Vector3().setFromMatrixColumn(new THREE.Matrix4().fromArray(wings.instanceMatrix.array), 0).length()
  assert.ok(size() > 0.01)
  s.setDaylight(0)
  for (let i = 0; i < 150; i++) s.update(1 / 60)
  assert.equal(size(), 0)
  s.dispose()
  const f = city({ faction: 'flame' })
  const glow = (): number => (f.group.getObjectByName('wildlife-moth') as THREE.InstancedMesh).geometry.getAttribute('aAnim').getZ(0)
  const day = glow()
  f.setDaylight(0, true)
  f.update(0)
  assert.ok(glow() > day * 2)
  f.dispose()
})

test('dispose frees everything, once, and only when the last city goes', () => {
  assert.equal(wardrobe.size, 0)
  const [a, b] = [city({ faction: 'stone' }), city({ faction: 'stone' })]
  const mesh = (c: typeof a) => c.group.getObjectByName('wildlife-dove') as THREE.InstancedMesh
  assert.equal(mesh(a).material, mesh(b).material)
  let skins = 0
  let shapes = 0
  ;(mesh(a).material as THREE.Material).addEventListener('dispose', () => skins++)
  mesh(a).geometry.addEventListener('dispose', () => shapes++)
  const parent = new THREE.Group().add(a.group)
  a.dispose()
  a.dispose()
  a.update(1)
  a.startle(0, 0)
  assert.equal(shapes, 1)
  assert.equal(skins, 0)
  assert.equal(parent.children.length + a.group.children.length, 0)
  b.dispose()
  assert.equal(skins, 1)
  assert.equal(wardrobe.size, 0)
})

console.log(`city-wildlife: ${passed} passed`)
