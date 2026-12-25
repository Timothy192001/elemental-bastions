import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import { planCity } from '../../bases/city-details/district-composer/index.ts'
import { TIMES_OF_DAY, TIME_LOOKS, type TimeOfDay } from '../../bases/city-details/lighting-atmosphere/presets.ts'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { outerQuarter } from '../../bases/integration/city-details/plan.ts'
import { inPolygon } from '../../bases/layout/index.ts'
import { CityDay, meetWorld, type DayWorld } from './city-day.ts'
import { CATCH, CHANGE, DAY, DayClock, HOLD, PANE, burning, duskOf, nextHour, paneGlow, torchColours, torchSpots } from './rules.ts'
import { DaySetting, SETTING_KEY } from './setting.ts'

// ---- the day goes through every hour of the city's, in its order, and round again
{
  assert.deepEqual([...DAY], [...TIMES_OF_DAY])
  const clock = new DayClock('goldenHour')
  const seen: TimeOfDay[] = []
  let seconds = 0
  while (seen.length < 6) {
    seconds += 0.5
    const due = clock.step(0.5)
    if (!due) continue
    seen.push(due)
    clock.hear(due, CHANGE)
  }
  assert.deepEqual(seen, ['twilight', 'night', 'dawn', 'midday', 'goldenHour', 'twilight'])
  const day = DAY.reduce((n, t) => n + HOLD[t] + CHANGE, 0)
  assert.ok(day >= 360 && day <= 900, `a day takes ${day} s: gentle, and seen whole in one visit`)
  assert.equal(seconds, HOLD.goldenHour + day)
  assert.equal(nextHour('night'), 'dawn')
}
// ---- an hour somebody picks has its whole time
{
  const clock = new DayClock('dawn')
  clock.step(HOLD.dawn - 1)
  clock.hear('midday', 4)
  assert.equal(clock.step(HOLD.midday + 3), null)
  assert.equal(clock.step(2), 'goldenHour')
}
// ---- fires: none by day, all by twilight and at night
{
  const dusk = (t: TimeOfDay): number => duskOf(TIME_LOOKS[t].lamps)
  for (const t of ['dawn', 'midday', 'goldenHour'] as const) assert.equal(burning(dusk(t), CATCH.first), 0, t)
  for (const t of ['twilight', 'night'] as const) assert.equal(burning(dusk(t), CATCH.last), 1, t)
  assert.equal(paneGlow(dusk('midday')), PANE.day)
  assert.ok(Math.abs(paneGlow(dusk('night')) - PANE.night) < 1e-9)
}
// ---- torches hang on the houses' walls, face away from them, clear of each other and of the streets
for (const faction of FACTION_IDS) {
  const torches = torchSpots(faction, 1, 'low')
  assert.ok(torches.length >= 20 && torches.length <= 40, `${faction}: ${torches.length}`)
  assert.deepEqual(torches, torchSpots(faction, 1, 'low'), 'the same city has the same torches')
  const plan = planCity(outerQuarter(faction, 1, 'low'))
  const houses = plan.districts.flatMap((d) => d.plots).filter((p) => p.kind === 'house')
  const inHouse = (x: number, z: number): boolean => houses.some((p) => inPolygon(p.body, x, z))
  torches.forEach((t, i) => {
    const out = (d: number): [number, number] => [t.x + Math.sin(t.yaw) * d, t.z + Math.cos(t.yaw) * d]
    assert.ok(inHouse(...out(-0.1)), `${faction}: a wall behind torch ${i}`)
    assert.ok(!inHouse(...out(0.5)), `${faction}: free air before torch ${i}`)
    assert.ok(t.y > 1.4 && t.y < 2.2)
    assert.ok(t.mark >= CATCH.first && t.mark <= CATCH.last)
    for (const o of torches.slice(i + 1)) assert.ok(Math.hypot(o.x - t.x, o.z - t.z) > 1.5)
  })
  assert.ok(torches.some((t) => t.mark < 0.5) && torches.some((t) => t.mark > 0.6), 'they do not all catch at once')
  assert.equal(torchColours(faction).fire, FACTION_TOKENS[faction].materials.glow.emissive, 'the fire is the tokens\' glow')
}

// ---- the world is met without anything happening to it
{
  let set = 0
  const proto = CityWorld.prototype
  const was = proto.setTime
  proto.setTime = () => { set++ }
  const mine = proto.setTime
  const world = Object.create(proto) as CityWorld
  assert.equal(meetWorld(() => world.setTime('night')), world)
  assert.equal(set, 0)
  assert.equal(meetWorld(() => {}), null)
  assert.throws(() => meetWorld(() => { throw new Error('closed') }))
  assert.equal(proto.setTime, mine, 'put back, whatever happens')
  proto.setTime = was
}

// ---- a visit
{
  const look = { lamps: TIME_LOOKS.goldenHour.lamps, fogDensity: 0.007 }
  const told: [TimeOfDay, number | undefined][] = []
  const scene = new THREE.Scene()
  const pane = new THREE.MeshBasicMaterial({ name: 'city-glow' })
  scene.add(new THREE.Mesh(new THREE.BufferGeometry(), pane))
  class World {
    scene = scene
    plan = { faction: 'tide', seed: 1 }
    quality = 'low'
    view = 'outpost'
    air = { look }
    setTime(t: TimeOfDay, seconds?: number): void { told.push([t, seconds]) }
  }
  const world = new World()
  const day = new CityDay(world as unknown as DayWorld, { hour: 'goldenHour', on: true, calm: false, setHour: (t) => world.setTime(t, 0) })
  const group = day.torches.group
  const [posts, fires] = group.children as THREE.Mesh[]
  const draw = (): void => { if (group.visible) (posts.onBeforeRender as () => void)() }
  const run = (seconds: number): void => { for (let t = 0; t < seconds; t += 0.1) { draw(); day.update(0.1) } }

  for (let i = 0; i < 3000; i++) day.update(0.1)
  assert.equal(told.length, 0, 'a city that is not drawn keeps its hour')
  run(1)
  assert.equal(fires.visible, false, 'no fire is drawn by day')
  assert.ok(Math.abs(pane.color.r - PANE.day) < 1e-6)
  run(HOLD.goldenHour)
  assert.deepEqual(told, [['twilight', CHANGE]], 'the clock\'s own changes are slow')
  look.lamps = TIME_LOOKS.twilight.lamps
  run(1)
  assert.equal(fires.visible, true)
  assert.ok(pane.color.r > 1.5)

  world.setTime('night')
  assert.deepEqual(told.at(-1), ['night', undefined], 'the player\'s are as they were')
  assert.equal(day.clock.hour, 'night')
  world.view = 'defend'
  day.update(0.1)
  const { left } = day.clock
  run(200)
  assert.equal(day.clock.left, left, 'the hour holds while the walls are defended')
  assert.equal(group.visible, false)

  world.view = 'city'
  day.setOn(false)
  run(500)
  assert.equal(told.length, 2, 'switched off: no hour passes')
  assert.ok(!group.visible && pane.color.r === 1, 'and the city is as it was')
  day.setOn(true)
  run(1)
  assert.ok(group.visible && pane.color.r > 1.5)

  assert.equal(day.over, false)
  day.dispose()
  assert.equal(pane.color.r, 1)
  assert.equal(scene.children.length, 1)
  assert.ok(!Object.hasOwn(world, 'setTime'))
}
// ---- the city went first
{
  const world = { scene: new THREE.Scene(), plan: { faction: 'flame', seed: 1 }, quality: 'low', view: 'city', setTime() {} }
  const day = new CityDay(world as unknown as DayWorld, { hour: 'dawn', on: true, calm: true, setHour: () => {} })
  world.scene.clear()
  assert.equal(day.over, true)
  day.dispose()
}

// ---- the switch
{
  const kept = new Map<string, string>()
  const storage = () => ({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) })
  const told: boolean[] = []
  const s = new DaySetting((on) => told.push(on), storage)
  assert.equal(s.on, true)
  s.set(true)
  s.set(false)
  assert.deepEqual(told, [false])
  assert.equal(kept.get(SETTING_KEY), 'off')
  assert.equal(new DaySetting(() => {}, storage).on, false)
  const none = new DaySetting((on) => told.push(on), () => { throw new Error('no storage') })
  none.set(false)
  assert.equal(none.on, false, 'without storage it lasts as long as the page')
}
console.log('day-night-cycle ok')
