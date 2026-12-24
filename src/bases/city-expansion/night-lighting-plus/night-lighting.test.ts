import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import { atmosphereLook, cityPlaces, createCityAtmosphere, mixLook, sunDirection } from '../../city-details/lighting-atmosphere/index.ts'
import { starterBaseLayout } from '../../layout/index.ts'
import {
  FIRST_STEP, GOVERNOR, NIGHT_LIGHTS, PERSON, SHADOW_STEPS, ShadowGovernor, addMoonRim, createNightLighting, lampsFrom, moonShare,
  nightShare, patchGeometry, personShadow, rankLamps, snapFocus, waver, type Lamp,
} from './index.ts'

const lamp = (x: number, z: number, kind: Lamp['kind'] = 'lantern', y = 1.9): Lamp => ({ kind, x, y, z, ground: 0, yaw: 0, phase: 1, scale: 1 })

// ---- how dark it is
for (const f of FACTION_IDS) {
  assert.equal(nightShare(atmosphereLook(f, 'midday')), 0)
  assert.equal(nightShare(atmosphereLook(f, 'goldenHour')), 0, 'nothing is added in the golden hour')
  assert.equal(nightShare(atmosphereLook(f, 'night')), 1)
  assert.ok(nightShare(atmosphereLook(f, 'twilight')) > 0.9)
  assert.equal(moonShare(atmosphereLook(f, 'twilight')), 0)
  assert.ok(moonShare(atmosphereLook(f, 'night')) > 0.9)
  // dusk into night: neither ever jumps
  let was = [nightShare(atmosphereLook(f, 'twilight')), 0]
  for (let k = 0; k <= 1.0001; k += 0.01) {
    const l = mixLook(atmosphereLook(f, 'twilight'), atmosphereLook(f, 'night'), k)
    const now = [nightShare(l), moonShare(l)]
    assert.ok(Math.abs(now[0] - was[0]) < 0.05 && Math.abs(now[1] - was[1]) < 0.05, `${f} jumps at ${k}`)
    was = now
  }
}

// ---- flames waver softly
for (const kind of ['brazier', 'lantern', 'hearth'] as const) {
  let least = 9
  let most = 0
  let step = 0
  let sum = 0
  let last = waver(0, 3, kind).level
  for (let i = 1; i <= 6000; i++) {
    const { level } = waver(i / 60, 3, kind)
    least = Math.min(least, level)
    most = Math.max(most, level)
    step = Math.max(step, Math.abs(level - last))
    sum += level
    last = level
  }
  assert.ok(least > 0.55 && most < 1.2, `${kind} ${least}..${most}`)
  assert.ok(step < 0.03, `${kind} flashes: ${step} in a frame`)
  assert.ok(Math.abs(sum / 6000 - 1) < 0.08)
  assert.equal(waver(4, 3, kind, 1).level, 1, 'stilled')
}
assert.ok(Math.abs(waver(5, 1, 'brazier').level - waver(5, 2, 'brazier').level) > 1e-4, 'no two alike')

// ---- which lamps get a light
{
  const eye = { x: 0, y: 2, z: 0 }
  const ahead = { x: 0, y: 0, z: 1 }
  const row = [lamp(0, 10), lamp(0, -9), lamp(0, 20), lamp(0, 60), lamp(3, 4)]
  assert.deepEqual(rankLamps(row, eye, ahead, 9, new Set(), []), [4, 0, 1, 2], 'behind counts as farther, 60 m not at all')
  assert.deepEqual(rankLamps(row, eye, ahead, 2, new Set(), [{ x: 3, y: 2.2, z: 4.3 }]), [0, 1], 'one that is lit already is left alone')
  assert.deepEqual(rankLamps([lamp(0, 10), lamp(0, 11)], eye, ahead, 1, new Set([1]), []), [1], 'a light keeps its lamp')
}

// ---- shadows from lamps
{
  const lit = [1, 1]
  const s = personShadow(3, 0, 0, [lamp(0, 0)], lit)
  assert.ok(s.x > 0.999 && s.dark > 0.2 && s.length <= PERSON.most, 'it falls away from the lamp')
  assert.equal(personShadow(20, 0, 0, [lamp(0, 0)], lit).dark, 0)
  assert.equal(personShadow(3, 0, 0, [lamp(0, 0)], [0]).dark, 0, 'a lamp that is out throws none')
  assert.ok(personShadow(3, 0, 0, [lamp(0, 0), lamp(6, 0)], lit).dark < 1e-6, 'two lamps alike cancel out')
  // walking from one lamp to the next the shadow never jumps
  let last = 0
  for (let x = 0; x <= 6; x += 0.05) {
    const { dark } = personShadow(x, 0, 0.5, [lamp(0, 0), lamp(6, 0)], lit)
    assert.ok(x === 0 || Math.abs(dark - last) < 0.12, `jump at ${x}`)
    last = dark
  }
  const high = personShadow(3, 0, 0, [lamp(0, 0, 'brazier', 5)], [1])
  assert.ok(high.length < s.length, 'a higher lamp throws a shorter one')
}

// ---- patches lie over steps, never under them
{
  const step = (x: number): number => (x > 0.3 ? 0.4 : 0)
  const pos = patchGeometry([lamp(0, 0)], step).getAttribute('position')
  for (let i = 0; i < pos.count; i++) assert.ok(pos.getY(i) > step(pos.getX(i)) && pos.getY(i) < 0.45)
}

// ---- the shadow map
for (let i = 1; i < SHADOW_STEPS.length; i++) {
  const cost = (n: number): number => (SHADOW_STEPS[n].every ? (SHADOW_STEPS[n].map ** 2 + SHADOW_STEPS[n].half ** 2 * 400) / SHADOW_STEPS[n].every : 0)
  assert.ok(cost(i) < cost(i - 1), `step ${i} is no cheaper`)
}
{
  const to = sunDirection(140, 44)
  const texel = 0.04
  // the player walks: in the light's view the box moves in whole texels, and never more than one from where it should be
  const cam = new THREE.Matrix4().lookAt(new THREE.Vector3(...to), new THREE.Vector3(), new THREE.Vector3(0, 1, 0)).invert()
  for (let i = 0; i < 50; i++) {
    const at: [number, number, number] = [i * 0.173, 0, i * -0.097]
    const s = snapFocus(at, to, texel)
    const p = new THREE.Vector3(...s).applyMatrix4(cam)
    for (const v of [p.x, p.y]) assert.ok(Math.abs(v / texel - Math.round(v / texel)) < 1e-6, 'off the grid')
    assert.ok(Math.hypot(s[0] - at[0], s[1] - at[1], s[2] - at[2]) < texel)
  }
}
{
  const run = (g: ShadowGovernor, seconds: number, ms: (step: number) => number): void => {
    for (let t = 0; t < seconds; ) {
      const dt = ms(g.step) / 1000
      g.update(dt)
      t += dt
    }
  }
  const fine = new ShadowGovernor(1)
  run(fine, 60, () => 16.7)
  assert.equal(fine.step, 1, 'never better than its quality')
  const heavy = new ShadowGovernor(0)
  run(heavy, 30, (s) => 34 - s * 5)
  assert.ok(heavy.step >= 3 && 34 - heavy.step * 5 <= GOVERNOR.slow, 'steps down until frames are fine')
  const capped = new ShadowGovernor(3)
  run(capped, 20, () => 33.3)
  assert.equal(capped.step, 3, 'a screen held at 30 a second loses no shadow for nothing')
  const spike = new ShadowGovernor(1)
  for (let i = 0; i < 600; i++) spike.update(i % 120 === 0 ? 0.4 : 0.0167)
  assert.equal(spike.step, 1, 'loads and hidden tabs do not count')
  const low = new ShadowGovernor(0)
  run(low, 4, (s) => 40 - s * 8)
  assert.ok(low.step > 0)
  run(low, 60, () => 12)
  assert.equal(low.step, 0, 'and climbs back')
}

// ---- the whole of it in a scene
for (const faction of FACTION_IDS) {
  for (const quality of ['low', 'medium', 'high'] as const) {
    const scene = new THREE.Scene()
    const air = createCityAtmosphere(scene, { faction, quality, time: 'night', shadows: quality !== 'low', fixtures: false })
    const sun = scene.getObjectByName('city-sun') as THREE.DirectionalLight
    const before = { size: sun.shadow.mapSize.x, left: sun.shadow.camera.left, kids: air.root.children.length }
    const night = createNightLighting({ air, quality })
    const lights = (): number => {
      let n = 0
      scene.traverse((o) => { if ((o as THREE.Light).isLight && o.visible) n++ })
      return n
    }
    const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 900)
    camera.position.set(0, 3, 24)
    camera.lookAt(0, 1, 0)
    camera.updateMatrixWorld()
    const had = lights()
    const player = { x: 0, z: 17 }
    const step = (n: number): void => {
      for (let i = 0; i < n; i++) {
        air.update(1 / 60, camera.position)
        night.update(1 / 60, { camera, player, people: [player] })
      }
    }
    step(120)
    let info = night.info()
    assert.equal(info.lights, NIGHT_LIGHTS[quality])
    assert.ok(info.lit > 0, `${faction} ${quality}: no lamp is lit`)
    // no lamp gets a light from both pools
    const at = (name: RegExp): THREE.Vector3[] => {
      const out: THREE.Vector3[] = []
      scene.traverse((o) => { if (name.test(o.name) && (o as THREE.PointLight).intensity > 0.01) out.push(o.position) })
      return out
    }
    for (const a of at(/^night-lantern-light-\d/)) for (const b of at(/^city-fire-light-\d/)) assert.ok(a.distanceTo(b) > 1.4, 'one lamp lit twice')
    if (quality === 'low') assert.equal(info.shadow.on, false)
    else {
      assert.ok(info.shadow.on)
      assert.equal(info.shadow.step, FIRST_STEP[quality])
      assert.ok(sun.shadow.camera.right < 40, 'the box is closer than the city')
      const dir = sun.position.clone().sub(sun.target.position).normalize()
      const want = sunDirection(air.look.sunAzimuth, air.look.sunElevation)
      assert.ok(dir.distanceTo(new THREE.Vector3(...want)) < 1e-6, 'the light still comes from the moon')
    }
    // by day it is as if it were not there, and the lights are as many as before
    air.setTimeOfDay('midday', 0)
    step(60)
    info = night.info()
    assert.equal(info.lit, 0)
    assert.equal(info.lampShadows, 0)
    assert.equal(lights(), had)
    night.dispose()
    night.dispose()
    assert.equal(air.root.children.length, before.kids)
    assert.equal(sun.shadow.mapSize.x, before.size)
    assert.equal(sun.shadow.camera.left, before.left)
    air.dispose()
  }
}

// ---- lamps follow the atmosphere into another faction's city
{
  const air = createCityAtmosphere(new THREE.Scene(), { faction: 'stone', quality: 'low', time: 'night', fixtures: false })
  const night = createNightLighting({ air, quality: 'low', extra: [lamp(200, 0)] })
  air.setFaction('tide')
  night.update(1 / 60, { camera: new THREE.PerspectiveCamera(), player: { x: 0, z: 0 } })
  assert.equal(night.info().lamps, cityPlaces(starterBaseLayout('tide', 1), 1).fires.length + 1)
  assert.ok(lampsFrom(air.places).every((l) => l.y > l.ground))
  night.dispose()
  air.dispose()
}

// ---- the moon's edge goes on once, over what the material does already
{
  const m = new THREE.MeshStandardMaterial()
  let own = 0
  m.onBeforeCompile = () => { own++ }
  m.customProgramCacheKey = () => 'mine'
  assert.ok(addMoonRim(m))
  assert.equal(addMoonRim(m), false)
  assert.equal(m.customProgramCacheKey(), 'mine|eb-moon-rim')
  const sh = { uniforms: {} as Record<string, unknown>, vertexShader: '', fragmentShader: THREE.ShaderLib.standard.fragmentShader }
  m.onBeforeCompile(sh as never, null as never)
  assert.equal(own, 1)
  assert.ok(/ebEdge/.test(sh.fragmentShader) && 'uMoonRim' in sh.uniforms, 'the shader has the layer')
  assert.equal(addMoonRim(new THREE.MeshBasicMaterial()), false, 'nothing lit, nothing to edge')
}

console.log('night-lighting: ok')
