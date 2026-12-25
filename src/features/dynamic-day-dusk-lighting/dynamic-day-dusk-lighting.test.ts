import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createCityAtmosphere, sunDirection, type AtmosphereLook, type TimeOfDay } from '../../bases/city-details/lighting-atmosphere/index.ts'
import { atmosphereLook } from '../../bases/city-details/lighting-atmosphere/presets.ts'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { ARC, LEAN_TIME, RAID, RAID_WAIT, READABLE, ambient, copyLook, hourLook, lateLook, layChange, turnBetween } from './rules.ts'
import { SunArc, type ArcWorld } from './sun-arc.ts'

const DAY: readonly TimeOfDay[] = ['dawn', 'midday', 'goldenHour', 'twilight']
const red = (l: AtmosphereLook): number => l.sunColor[0] / l.sunColor[2]
const angle = (a: AtmosphereLook, b: AtmosphereLook): number => {
  const [p, q] = [a, b].map((l) => new THREE.Vector3(...sunDirection(l.sunAzimuth, l.sunElevation)))
  return THREE.MathUtils.radToDeg(p.angleTo(q))
}

for (const f of FACTION_IDS) {
  // ---- the golden hour begins as each faction's own sky has it, and the night is the city's
  assert.deepEqual(hourLook(f, 'goldenHour'), atmosphereLook(f, 'goldenHour'))
  assert.deepEqual(lateLook(f, 'night'), atmosphereLook(f, 'night'))
  // ---- one path, always the same way round, from morning to late dusk
  const path = DAY.flatMap((t) => [hourLook(f, t), lateLook(f, t)])
  for (let i = 1; i < path.length; i++) assert.ok(turnBetween(path[i - 1].sunAzimuth, path[i].sunAzimuth) > 0, `${f}: the sun goes on (${i})`)
  const [dawn, , noon, , gold, , dusk, late] = path
  assert.ok(dawn.sunElevation < noon.sunElevation && noon.sunElevation > gold.sunElevation && gold.sunElevation > dusk.sunElevation && dusk.sunElevation > late.sunElevation && late.sunElevation > 0)
  // ---- crisp, then warm, then fire; and what is in shadow can be read all the way
  assert.ok(red(noon) < red(dusk) && red(lateLook(f, 'dawn')) < red(dawn), `${f}: the morning clears`)
  assert.ok(noon.lamps === 0 && noon.fire < gold.fire && gold.fire < dusk.fire && dusk.fire < late.fire)
  assert.ok(lateLook(f, 'goldenHour').lamps > gold.lamps && late.lamps > dusk.lamps)
  for (const t of DAY) {
    for (const least of Object.values(READABLE)) for (const l of [hourLook(f, t, least), lateLook(f, t, least)]) assert.ok(ambient(l) >= least - 1e-9, `${f} ${t}: ${ambient(l)}`)
    assert.ok(ambient(lateLook(f, t)) >= ambient(atmosphereLook(f, 'twilight')))
  }
}

/** A city's air as `CityWorld` keeps it. */
function city(faction: FactionId, time: TimeOfDay) {
  const scene = new THREE.Scene()
  const air = createCityAtmosphere(scene, { faction, time, quality: 'low', fixtures: true })
  const world = { scene, plan: { faction }, view: 'city', air, sky: { previous: null as unknown } }
  return { scene, air, world, light: (n: string) => air.root.getObjectByName(n) as THREE.DirectionalLight }
}
const EYE = { x: 0, y: 2, z: 0 }

// ---- a whole day in the running city: nothing jumps, the lights are what the look says, and nothing is added
for (const f of FACTION_IDS) {
  const { scene, air, world, light } = city(f, 'dawn')
  let things = 0
  scene.traverse(() => { things++ })
  const arc = new SunArc(world as unknown as ArcWorld)
  let was = copyLook(air.look)
  let least = Infinity
  const run = (seconds: number): void => {
    for (let t = 0; t < seconds; t += 0.05) {
      air.update(0.05, EYE)
      const l = air.look
      if (!l.moon && !was.moon) {
        assert.ok(angle(was, l) < 0.35, `${f} ${arc.hour}: the sun moves ${angle(was, l)} degrees in a frame`)
        assert.ok(turnBetween(was.sunAzimuth, l.sunAzimuth) > -1e-6, 'and never back')
      }
      for (const n of ['sunIntensity', 'hemiIntensity', 'exposure', 'fire', 'lamps', 'envIntensity'] as const) assert.ok(Math.abs(l[n] - was[n]) < 0.03, `${f} ${arc.hour} ${n}`)
      const sun = light('city-sun')
      assert.ok(Math.abs(sun.intensity - l.sunIntensity) < 1e-9)
      assert.ok(sun.position.clone().sub(sun.target.position).normalize().distanceTo(new THREE.Vector3(...sunDirection(l.sunAzimuth, l.sunElevation))) < 1e-6)
      assert.equal(air.info().blending, arc.changing, 'a change lasts as long here as in the city')
      if (arc.changing && !l.moon && arc.hour !== 'night') least = Math.min(least, l.sunIntensity)
      was = copyLook(l)
    }
  }
  for (const t of DAY) {
    if (t !== 'dawn') air.setTimeOfDay(t, 30)
    run(30 + LEAN_TIME[t] + 1)
    assert.ok(Math.abs(air.look.sunElevation - lateLook(f, t).sunElevation) < 1e-6 && Math.abs(air.look.fire - lateLook(f, t).fire) < 1e-6)
    assert.equal(air.look.fogDensity, atmosphereLook(f, t).fogDensity, 'the fog keeps the city\'s density')
  }
  assert.ok(least > 1.1, `${f}: the sun never goes out by day (${least})`)
  // the coals and panes, and the lights at the fires, burn with it
  const coals = (scene.getObjectByName('city-brazier-coals') as THREE.Mesh).material as THREE.MeshStandardMaterial
  assert.ok(coals.emissiveIntensity > 1.6 + 2.6 * atmosphereLook(f, 'twilight').fire * 1.1)
  air.setTimeOfDay('night', 30)
  run(40)
  assert.deepEqual(copyLook(air.look), atmosphereLook(f, 'night'))
  air.setTimeOfDay('dawn', 30)
  run(32)
  let now = 0
  scene.traverse(() => { now++ })
  assert.equal(now, things)
}

// ---- the sun sets for the moon and rises after it
{
  const [dusk, night] = [lateLook('stone', 'twilight'), hourLook('stone', 'night')]
  const at = (k: number): AtmosphereLook => {
    const out = copyLook(k < 0.5 ? dusk : night)
    layChange(out, dusk, night, k)
    return out
  }
  assert.ok(at(0.45).sunElevation < at(0.1).sunElevation)
  assert.equal(at(0.9).sunElevation, night.sunElevation)
}

// ---- an hour picked while another is on its way, and at once
{
  const { air, world } = city('gale', 'goldenHour')
  const arc = new SunArc(world as unknown as ArcWorld)
  air.setTimeOfDay('twilight', 10)
  for (let i = 0; i < 100; i++) air.update(0.05, EYE)
  const { fire, sunAzimuth } = air.look
  air.setTimeOfDay('goldenHour', 10)
  air.update(0.01, EYE)
  assert.ok(Math.abs(air.look.fire - fire) < 0.01 && Math.abs(turnBetween(sunAzimuth, air.look.sunAzimuth)) < 0.1)
  air.setTimeOfDay('midday', 0)
  assert.ok(!arc.changing && Math.abs(air.look.sunAzimuth - hourLook('gale', 'midday').sunAzimuth) < 1e-9)
  // the player's switch: the hour goes back to where it began, and stays
  for (let i = 0; i < 2000; i++) air.update(0.1, EYE)
  assert.ok(arc.info().leant === 1)
  arc.on = false
  for (let i = 0; i < 200; i++) air.update(0.1, EYE)
  assert.equal(arc.info().leant, 0)
  assert.equal(air.look.lamps, 0)
  // gone again: the city's own methods and light
  const mine = air.update
  arc.on = true
  for (let i = 0; i < 300; i++) air.update(0.1, EYE)
  arc.dispose()
  assert.notEqual(air.update, mine)
  assert.equal(air.look.lamps, 0)
}

// ---- on the walls the day runs on to dusk, and stays there
{
  const { air, world } = city('flame', 'dawn')
  const arc = new SunArc(world as unknown as ArcWorld)
  const seen: [TimeOfDay, number][] = []
  let time = 0
  const run = (seconds: number): void => {
    for (let t = 0; t < seconds; t += 0.1) {
      time += 0.1
      air.update(0.1, EYE)
      // (the city's hook sets an hour at once)
      arc.raid((h) => { seen.push([h, time]); air.setTimeOfDay(h, 0) })
    }
  }
  run(30)
  assert.equal(seen.length, 0, 'only on the walls')
  world.view = 'defend'
  run(RAID.dawn!.seconds + RAID.goldenHour!.seconds + 60)
  assert.deepEqual(seen.map(([h]) => h), ['goldenHour', 'twilight'])
  assert.ok(seen[0][1] >= 30 + RAID_WAIT.first && seen[1][1] - seen[0][1] >= RAID.dawn!.seconds - 0.2, 'slowly, whatever the hook says')
  assert.ok(air.look.fire > 1.15)
  assert.ok(ambient(air.look) >= READABLE.walls - 1e-9, 'who fights up there can be seen')
  world.view = 'outpost'
  air.update(0.1, EYE)
  assert.ok(ambient(air.look) < READABLE.walls)
  world.view = 'defend'
  air.setTimeOfDay('midday', 4)
  run(RAID_WAIT.picked - 5)
  assert.equal(seen.length, 2, 'an hour the player picks has its time')
  run(10)
  assert.equal(seen.length, 3)
  arc.on = false
  air.setTimeOfDay('dawn', 0)
  run(200)
  assert.equal(seen.length, 3, 'switched off: the hour stands')
}
assert.equal(ARC.night, null)
console.log('dynamic-day-dusk-lighting ok')
