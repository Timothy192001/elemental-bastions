// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/night-lighting-polish/night-lighting-polish.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { atmosphereLook, createCityAtmosphere } from '../../bases/city-details/lighting-atmosphere/index.ts'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { planCityDetails } from '../../bases/integration/city-details/plan.ts'
import { siegeGround, worldWalls } from '../../bases/integration/stage3/ground.ts'
import { LAYOUTS, ORDER } from '../../game/elements.ts'
import { FACTION_SKIES } from '../../game/faction-sky.ts'
import type { MotionInput } from '../../game/motion-types.ts'
import { setSky, skyMaterial, skyUniforms } from '../../game/sky-dome.ts'
import { sunDirection } from '../../game/sky.ts'
import { snapToTexel } from '../../game/sun-shadow.ts'
import { fighter, TestHero } from '../hero-locomotion-polish/testing.ts'
import { BaseNight, type NightWorld } from './base-night.ts'
import { Asked, Num, Three } from './last-word.ts'
import { CLOCK, LAMP, LightPicker, NIGHT, POOL, SPLIT, embers, flies, hourAfter, hourOf, lampLevel, newHour, siegeLamps, siegePanes, waver } from './rules.ts'
import { snap } from './siege-dusk.ts'
import { SiegeNight, coreLights, groundOf, type NightMatch } from './siege-night.ts'

const far = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2)

// ---- the hour: from the match's own sunset to night, evenly, and never a jump that could be seen
{
  assert.equal(hourAfter(-1), 0)
  assert.equal(hourAfter(CLOCK.dusk), 1)
  assert.equal(hourAfter(CLOCK.night), 2)
  assert.equal(hourAfter(1e6), 2)
  const a = newHour()
  assert.deepEqual({ ...hourOf(0, newHour()) }, { h: 0, dusk: 0, night: 0, beam: 1, moon: 0, veil: 1, down: 0, up: 0, flies: 0 }, 'it opens as the match has it')
  hourOf(0, a)
  let was = { ...a }
  for (let s = 0; s <= CLOCK.night + 5; s += 1 / 30) {
    hourOf(hourAfter(s), a)
    for (const k of ['dusk', 'night', 'beam', 'veil', 'down', 'up', 'flies'] as const) {
      assert.ok(a[k] >= 0 && a[k] <= 1)
      if (k === 'down' || k === 'up') continue
      assert.ok(Math.abs(a[k] - was[k]) < 0.004, `${k} at ${s.toFixed(1)} s`)
    }
    if (a.moon !== was.moon) assert.ok(a.beam < 1e-3 && a.veil < 1e-3 && was.beam < 1e-3 && was.veil < 1e-3, 'sun and moon change places in the dark')
    was = { ...a }
  }
  assert.ok(a.moon === 1 && a.beam === 1 && a.veil === 1 && a.night === 1 && a.flies === 1)
}

// ---- a torch catches, burns low by daylight and brightest at night
{
  assert.equal(lampLevel(0.5, 0.49), 0)
  assert.ok(lampLevel(0.5, 0.6) > 0.6 && lampLevel(0.5, 0.6) < lampLevel(0.5, 2) && lampLevel(0.5, 2) === 1)
  let low = 9, high = 0
  for (let t = 0; t < 200; t += 0.05) {
    const w = waver(t, 0.3)
    low = Math.min(low, w)
    high = Math.max(high, w)
  }
  assert.ok(low > 0.8 && high < 1.2 && high - low > 0.15)
}

// ---- torches and windows, for every faction's base and several fields
for (const f of FACTION_IDS) for (const seed of [1, 7, 42, 1234]) {
  const ground = siegeGround(f, seed)
  const g = groundOf({ ground, walls: worldWalls(f, { hp: 100 }) } as unknown as NightMatch)
  const lamps = siegeLamps(g, seed)
  const say = `${f} ${seed}`
  assert.deepEqual(lamps, siegeLamps(g, seed), 'the same field has the same torches')
  assert.ok(lamps.length >= 30 && lamps.length <= 44, `${say}: ${lamps.length} torches`)
  for (const l of lamps) {
    assert.ok(l.at >= LAMP.first && l.at <= LAMP.last)
    assert.ok(!g.buildings.some((b) => l.x > b.minX && l.x < b.maxX && l.z > b.minZ && l.z < b.maxZ), `${say}: none inside a building`)
    assert.ok(!g.parts.some(({ box: b }) => l.x > b.minX && l.x < b.maxX && l.z > b.minZ && l.z < b.maxZ), `${say}: none inside the wall`)
  }
  const poles = lamps.filter((l) => l.kind === 'pole')
  assert.ok(poles.length >= 6 && poles.length <= LAMP.poles, `${say}: ${poles.length} poles`)
  for (const p of poles) {
    assert.ok(g.open(p.x, p.z, 1), `${say}: a pole stands clear`)
    for (const l of g.lanes) for (const q of l.line) assert.ok(far(p, q) > l.halfWidth, `${say}: and off the roads`)
    assert.ok(poles.every((o) => o === p || far(o, p) >= LAMP.apart))
  }
  assert.ok(lamps.filter((l) => l.drum).length === g.turrets.length, 'one on each tower')
  assert.ok(lamps.some((l) => l.part) && lamps.filter((l) => l.part).every((l) => g.parts.some((p) => p.id === l.part)))
  const panes = siegePanes(g.buildings, seed)
  assert.ok(panes.length >= 8 && panes.length < 40, `${say}: ${panes.length} windows`)
}

// ---- four lights for the nearest torches: never two at one, faded over, and steady between two that are as near
{
  const lamps = Array.from({ length: 12 }, (_, i) => ({ x: i * 6, z: 0 }))
  const p = new LightPicker()
  let lit = true
  const burns = (): boolean => lit
  for (let i = 0; i < 60; i++) p.step(lamps, burns, 0, 0, 1 / 30)
  assert.deepEqual([...p.at].sort((a, b) => a - b), [0, 1, 2, 3])
  assert.ok([...p.level].every((v) => v === 1))
  let last = [...p.at]
  for (let i = 0; i < 400; i++) {
    const before = [...p.level]
    p.step(lamps, burns, i * 0.15, 0, 1 / 30)
    const on = [...p.at].filter((v) => v >= 0)
    assert.equal(new Set(on).size, on.length, 'one light a torch')
    p.at.forEach((v, s) => {
      if (v !== last[s]) assert.ok(before[s] <= 1 / 30 / POOL.fade + 1e-6, 'a light moves while it is dark')
    })
    last = [...p.at]
  }
  assert.ok([...p.at].includes(10))
  const kept = [...p.at]
  for (let i = 0; i < 90; i++) p.step(lamps, burns, 60 + Math.sin(i) * 0.6, 0, 1 / 30)
  assert.deepEqual([...p.at], kept, 'and stays where it is')
  lit = false
  for (let i = 0; i < 60; i++) p.step(lamps, burns, 60, 0, 1 / 30)
  assert.ok([...p.level].every((v) => v === 0) && [...p.at].every((v) => v === -1))
}

// ---- the last word: worked out from theirs, never from ours, and given back
{
  const bag = { v: 2 }
  const n = new Num(bag, 'v')
  for (let i = 0; i < 5; i++) n.write(n.read() * 3)
  assert.equal(bag.v, 6, 'it does not add up')
  bag.v = 5
  n.write(n.read() * 3)
  assert.equal(bag.v, 15, 'theirs is taken anew')
  n.back()
  assert.equal(bag.v, 5)
  n.write(n.read() * 3)
  bag.v = 9
  n.back()
  assert.equal(bag.v, 9, 'what they set since is left alone')
  const c = new THREE.Color(0.2, 0.4, 0.6)
  const t = new Three(c)
  t.lean([1, 1, 1], 0.5, [0, 0, 0], 0.5)
  t.lean([1, 1, 1], 0.5, [0, 0, 0], 0.5)
  assert.ok(Math.abs(c.r - 0.3) < 1e-9 && Math.abs(c.g - 0.35) < 1e-9)
  t.back()
  assert.deepEqual(c.toArray(), [0.2, 0.4, 0.6])
  let asked = 0
  const scene = new THREE.Scene()
  scene.add(new Asked('x', () => asked++))
  scene.updateMatrixWorld()
  assert.equal(asked, 1)
}

for (const [x, y, z] of [[0.6, 0.3, -0.5], [-0.2, 0.7, 0.4], [0.1, 0.05, 0.9]]) {
  const dir = new THREE.Vector3(x, y, z).normalize()
  const p = new THREE.Vector3(3.217, 0.11, -71.93)
  const as = snapToTexel(p, dir, 30, 1024)
  snap(p, dir, 60 / 1024)
  assert.ok(p.distanceTo(as as THREE.Vector3) < 1e-9, 'shadows are laid on their texels as the game lays them')
}

// ---- a whole evening on a field like the match's
interface Field {
  scene: THREE.Scene; sun: THREE.DirectionalLight; hemi: THREE.HemisphereLight; renderer: { toneMappingExposure: number }
  u: ReturnType<typeof skyUniforms>; cores: THREE.PointLight[]; shared: ConstructorParameters<typeof SiegeNight>[1]['shared']
  frame(): void
}
/** The match's scene as game.ts leaves it, and what it sets anew in every frame. */
function field(f: FactionId): Field {
  const look = FACTION_SKIES[f]
  const scene = new THREE.Scene()
  scene.fog = new THREE.Fog(look.fogColor, look.fogNear, look.fogFar)
  scene.background = new THREE.Color(look.fogColor)
  scene.environmentIntensity = look.envIntensity
  const u = skyUniforms()
  setSky(u, f, look)
  const dir = new THREE.Vector3(...sunDirection(look))
  u.uSun.value.copy(dir)
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(1, 4, 3), skyMaterial(u)))
  const sun = new THREE.DirectionalLight(look.sunColor, look.sunIntensity)
  const hemi = new THREE.HemisphereLight(look.hemiSky, look.hemiGround, look.hemiIntensity)
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30 })
  scene.add(sun, sun.target, hemi)
  const cores = ORDER.map((id) => {
    const l = new THREE.PointLight(0x3366ff, 0, 22, 2)
    l.position.set(LAYOUTS[id].x, 2.4, LAYOUTS[id].z)
    scene.add(l)
    return l
  })
  const dust = new THREE.ShaderMaterial({ uniforms: { uSunCol: { value: new THREE.Color(1, 0.8, 0.6) } } })
  scene.add(new THREE.Mesh(new THREE.BufferGeometry(), dust))
  const renderer = { toneMappingExposure: look.exposure }
  const skyBase = hemi.color.clone()
  return {
    scene, sun, hemi, renderer, u, cores,
    shared: { rim: new THREE.Color(1, 0.8, 0.55), fill: { value: look.viewFill ?? 0 }, blade: { value: 0.16 }, follow: [] },
    frame() {
      renderer.toneMappingExposure = look.exposure
      hemi.color.copy(skyBase)
      sun.position.set(3 + dir.x * 120, dir.y * 120, -70 + dir.z * 120)
      sun.target.position.set(3, 0, -70)
      for (const c of cores) c.intensity = 0
    },
  }
}
const state = (d: Field): string => JSON.stringify([
  d.sun.color, d.sun.intensity, d.hemi.color, d.hemi.groundColor, d.hemi.intensity, d.scene.environmentIntensity, d.renderer, (d.scene.fog as THREE.Fog).color, d.scene.background,
  Object.entries(d.u).filter(([k]) => k !== 'uNoise').map(([, v]) => v.value), d.cores.map((c) => [c.intensity, c.color, c.distance, c.position]), d.shared.fill, d.shared.blade, d.shared.rim,
  d.scene.children.length, (((d.scene.children.at(-1) as THREE.Mesh).material as THREE.ShaderMaterial).uniforms.uSunCol.value as THREE.Color),
])
const matchOf = (f: FactionId, seed = 7): NightMatch & { phase: string } =>
  ({ o: { defender: f, seed }, ground: siegeGround(f, seed), walls: worldWalls(f, { hp: 100 }), phase: 'stage1_outer_siege' }) as unknown as NightMatch & { phase: string }

const camera = new THREE.PerspectiveCamera()
camera.position.set(0, 4, -58)
camera.lookAt(0, 3, -40)
camera.updateMatrixWorld()

for (const f of FACTION_IDS) {
  const d = field(f)
  d.frame()
  const at = state(d)
  const lights = (): number => {
    let n = 0
    d.scene.traverse((o) => { if (o instanceof THREE.Light) n++ })
    return n
  }
  const had = lights()
  assert.deepEqual(coreLights(d.scene), d.cores, 'the four lights the match does not use')
  const match = matchOf(f)
  const night = new SiegeNight(match, { scene: d.scene, camera, renderer: d.renderer, shared: d.shared, ground: () => 0, low: f === 'stone', calm: f === 'gale' })
  assert.equal(lights(), had, 'no light is added')
  const draws = (): THREE.Mesh[] => {
    const list: THREE.Mesh[] = []
    d.scene.getObjectByName('siege-night')!.traverseVisible((o) => { if (o instanceof THREE.Mesh) list.push(o) })
    return list
  }
  assert.equal(draws().length, 4, 'four draw calls, all of them drawn once before the fight')
  const step = (dt: number, fighting = true, passing = true): void => {
    night.step(dt, fighting, passing)
    d.frame()
    d.scene.updateMatrixWorld()
  }
  // before the fight, and with the switch in Settings off, the match is as it was
  step(1, false)
  step(1, true, false)
  assert.equal(night.info().hour, 0)
  const opened = d.scene.children.at(-1)!
  d.scene.remove(opened)
  d.frame()
  assert.equal(state(d), at, `${f}: untouched`)
  d.scene.add(opened)
  step(0.05)
  assert.equal(draws().length, 1, 'by daylight only the iron of the torches is drawn')

  let was = { light: Infinity, up: 0 }
  let darkest = Infinity
  for (let s = 0; s < CLOCK.night + 1; s += 0.5) {
    step(0.5)
    const { sun, hemi } = d
    const beam = sun.intensity * (0.2126 * sun.color.r + 0.7152 * sun.color.g + 0.0722 * sun.color.b)
    const fill = hemi.intensity * (0.2126 * hemi.color.r + 0.7152 * hemi.color.g + 0.0722 * hemi.color.b)
    darkest = Math.min(darkest, (beam * 0.5 + fill) * d.renderer.toneMappingExposure)
    if (s) assert.ok(Math.abs(beam - was.light) < 0.12, `${f}: the light never jumps (${s} s: ${was.light.toFixed(2)} -> ${beam.toFixed(2)})`)
    was = { light: beam, up: sun.position.y }
    assert.ok(sun.position.y > sun.target.position.y + 8, 'always from above')
    assert.ok(d.u.uSun.value.clone().sub(sun.position.clone().sub(sun.target.position).normalize()).length() < 1e-3, 'sun and moon stand in the sky where they shine from')
  }
  assert.ok(darkest > 0.5, `${f}: never too dark to fight in (${darkest.toFixed(2)})`)
  const end = night.info()
  assert.ok(end.moon && end.hour === 2 && end.burning === end.lamps && end.lights === POOL.lights, JSON.stringify(end))
  assert.ok(d.sun.color.b > d.sun.color.r, 'moonlight is cool')
  assert.ok(Math.abs(d.sun.intensity * SPLIT - NIGHT.power) < 1e-6)
  assert.equal(d.u.uClimate.value.y, 1, 'with stars')
  assert.equal(d.u.uDisc.value, 1)
  for (const l of d.cores) assert.ok(l.color.r > l.color.b * 3 && l.intensity > 5 && far(l.position, camera.position) < POOL.far, 'the torches near the camera shine on what stands by them')
  assert.equal(draws().length, 4)

  // a part of the wall falls, and its torches with it
  const part = night.lamps.lamps.find((l) => l.part)!.part!
  const on = night.lamps.lamps.filter((l) => l.part === part).length
  ;(match.walls.openings as { id: string }[]).push({ id: part })
  step(0.1)
  assert.equal(night.info().gone, on)
  assert.equal(night.info().burning, end.lamps - on)

  // the match sets something new meanwhile (a change of weather, say): it is what is given back
  d.hemi.intensity = 1.23
  step(0.1)
  night.dispose()
  d.frame()
  assert.equal(d.hemi.intensity, 1.23)
  d.hemi.intensity = FACTION_SKIES[f].hemiIntensity
  assert.equal(state(d), at, `${f}: everything as it was`)
}

// ---- inside the wall the evening goes by faster
{
  const d = field('tide')
  const match = matchOf('tide')
  const night = new SiegeNight(match, { scene: d.scene, camera, renderer: d.renderer, shared: d.shared, ground: () => 0, low: true, calm: false })
  night.step(1, true, true)
  assert.equal(night.info().seconds, 1)
  ;(match as { phase: string }).phase = 'stage2_inner_citadel'
  night.step(1, true, true)
  assert.equal(night.info().seconds, 1 + CLOCK.inside)
  night.dispose()
}

// ---- the base: nothing by day; at night fireflies over its green, and a cool moon from all round
for (const f of FACTION_IDS) {
  const scene = new THREE.Scene()
  const air = createCityAtmosphere(scene, { faction: f, time: 'midday', fixtures: false })
  const plan = planCityDetails(f)
  const world = { scene, plan, quality: 'low', view: 'outpost', air } as unknown as NightWorld & { view: string }
  const rim = scene.getObjectByName('city-rim') as THREE.DirectionalLight
  const day = [rim.intensity, ...rim.color.toArray()]
  const before = scene.children.length
  const night = new BaseNight(world, { calm: false })
  const spots = night.flies.mesh.geometry.getAttribute('aSpot')
  const ways = night.flies.mesh.geometry.getAttribute('aWay')
  assert.ok(spots.count >= 40, `${f}: ${spots.count} specks`)
  let flying = 0
  for (let i = 0; i < spots.count; i++) if (ways.getX(i) === 0) {
    flying++
    assert.ok(plan.site.free(spots.getX(i), spots.getZ(i), 0.4), `${f}: over open ground`)
  }
  assert.equal(flying, 40)
  const look = (time: 'midday' | 'night'): void => {
    air.setTimeOfDay(time, 0)
    air.update(0.1, { x: 0, y: 3, z: 20 })
    night.step(0.1)
    scene.updateMatrixWorld()
    night.step(0.1)
  }
  look('midday')
  assert.deepEqual([rim.intensity, ...rim.color.toArray()], day)
  assert.ok(!night.flies.mesh.visible)
  look('night')
  assert.ok(night.flies.mesh.visible && rim.intensity > atmosphereLook(f, 'night').rimIntensity && rim.color.b > rim.color.r, `${f}: cool under the moon`)
  world.view = 'defend'
  night.step(0.1)
  assert.ok(!night.flies.mesh.visible, 'none over the walls while they are defended')
  world.view = 'outpost'
  look('midday')
  night.dispose()
  assert.deepEqual([rim.intensity, ...rim.color.toArray()], day)
  assert.equal(scene.children.length, before)
  air.dispose()
}
assert.deepEqual(flies(9, 38, 3), flies(9, 38, 3))
assert.ok(embers(7, [{ x: 0, y: 0, z: 0 }, { x: 9, y: 0, z: 0 }], 1).slice(0, 2).some((e) => e.x === 9), 'no fire is left out')
assert.equal(embers(7, [], 1).length, 0)

// ---- what a tick costs: the hero's motion graph, counted as `motion-graph.test.ts` counts it, and a night siege beside it
{
  const node = (globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }).process
  const hero = new TestHero(fighter('fire'), true)
  let input!: MotionInput
  const { body, place } = hero.drive
  body.update = (_, value) => void (input = value)
  hero.frame(1)
  delete (body as Partial<typeof body>).update
  const graph = (i: number): void => {
    input.vz = 1.2 + 0.4 * Math.sin(i / 40)
    place.z += input.vz / 60
    body.graph.update(1 / 60, input, place)
  }
  const cost = (each: (i: number) => void): number => {
    for (let i = 0; i < 6000; i++) each(i)
    const kept: number[] = []
    for (let k = 0; k < 15; k++) {
      const heap = node.memoryUsage().heapUsed
      for (let i = 0; i < 480; i++) each(i)
      kept.push((node.memoryUsage().heapUsed - heap) / 480)
    }
    return kept.sort((x, y) => x - y)[7]
  }
  const d = field('stone')
  const night = new SiegeNight(matchOf('stone'), { scene: d.scene, camera, renderer: d.renderer, shared: d.shared, ground: () => 0, low: false, calm: false })
  night.set(CLOCK.dusk)
  const tick = (i: number): void => {
    camera.position.x = Math.sin(i / 200) * 20
    camera.updateMatrixWorld()
    // (to and fro across dusk, so that everything is written)
    if (i % 600 === 0) night.set(CLOCK.dusk)
    night.step(1 / 60, true, true)
    d.frame()
    d.scene.updateMatrixWorld()
  }
  const alone = cost(graph)
  const own = cost(tick)
  const both = cost((i) => {
    graph(i)
    tick(i)
  })
  console.log(`motion graph ${alone.toFixed(0)} bytes a tick, a siege's night ${own.toFixed(0)}, both ${both.toFixed(0)} (limit 6,000)`)
  assert.ok(alone > 0 && own > 0 && both < 6000)
  night.dispose()
}

console.log('night-lighting-polish: ok')
