import assert from 'node:assert/strict'
import { CityNavigation, cityMapFromLayout, createCityNavigation } from '../../bases/city-expansion/city-navigation/index.ts'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import type { FeatureContext } from '../types.ts'
import { createCityCompass } from './register.ts'
import { MAP, MARK_IDS, STRIP, aheadOf, facing, groundAt, guideKind, layMap, layStrip, marksOf, objectiveOf, signAt, stripX, turnTo } from './rules.ts'

const near = (a: number, b: number, e = 1e-6): boolean => Math.abs(a - b) < e
const O = { x: 0, z: 0 }

// ---- the five marks, in every faction's city
for (const f of FACTION_IDS) {
  const layout = starterBaseLayout(f, 1)
  const { places } = cityMapFromLayout(layout)
  const marks = marksOf(places, layout.interactions)
  assert.deepEqual(marks.map((m) => m.id), MARK_IDS, `${f}: all five`)
  const [smith, robe] = [marks[1], marks[4]]
  assert.ok(Math.hypot(smith.x - robe.x, smith.z - robe.z) > 4, `${f}: the Wardrobe is not on the Blacksmith`)
  assert.ok(marks.every((m) => m.place ? places.some((p) => p.id === m.place) : m.id === 'wardrobe'), `${f}: places the city knows`)
}
assert.deepEqual(marksOf([], []), [], 'no city, no marks')
{
  const smith = { id: 's', kind: 'blacksmith' as const, name: 'Blacksmith', stand: O }
  assert.deepEqual(marksOf([smith], []).map((m) => [m.id, m.place]), [['blacksmith', 's'], ['wardrobe', 's']], 'no anvil: the Wardrobe is at the door')
}

// ---- directions
assert.ok(near(turnTo(O, 0, { x: 0, z: 9 }), 0), 'north is ahead at yaw 0')
assert.ok(near(turnTo(O, 0, { x: -9, z: 0 }), Math.PI / 2), 'east (-x) is a turn to the right')
assert.ok(near(turnTo(O, 0, { x: 9, z: 0 }), -Math.PI / 2), 'west to the left')
assert.ok(Math.abs(turnTo(O, 3, { x: Math.sin(-3), z: Math.cos(-3) })) < 0.3, 'the short way round')
assert.deepEqual([0, -Math.PI / 2, Math.PI, Math.PI / 2, -Math.PI / 4, 7 * Math.PI].map(facing), ['north', 'east', 'south', 'west', 'north-east', 'south'])
assert.equal(aheadOf([-1, 0.1, -0.05, 2]), 2)
assert.equal(aheadOf([-1, 1]), -1)

// ---- the strip: at every width it gets, no button on another and none over the edge, whichever way one looks
assert.equal(stripX(0, 300), 150)
assert.ok(stripX(0.5, 300) > 150 && stripX(3, 300) === 278 && stripX(-3, 300) === 22)
for (const width of [235, 300, 360, 370]) {
  for (let i = 0; i < 400; i++) {
    const look = i * 0.7
    const at = { x: ((i * 37) % 80) - 40, z: ((i * 53) % 80) - 40 }
    const layout = starterBaseLayout(FACTION_IDS[i % 4], 1)
    const turns = marksOf(cityMapFromLayout(layout).places, layout.interactions).map((m) => turnTo(at, look, m))
    const x = layStrip(turns, width)
    const sorted = [...x].sort((a, b) => a - b)
    assert.ok(sorted[0] >= STRIP.tap / 2 - 1e-6 && sorted[4] <= width - STRIP.tap / 2 + 1e-6, `on the strip at ${width}`)
    assert.ok(sorted.every((v, k) => !k || v - sorted[k - 1] >= STRIP.tap - 1e-6), `apart at ${width}`)
    turns.forEach((t, a) => turns.forEach((u, b) => assert.ok(t >= u || x[a] < x[b], 'in the order they lie in')))
  }
}
{
  const free = [-1.2, 0, 1.2]
  assert.ok(layStrip(free, 360).every((x, i) => near(x, stripX(free[i], 360))), 'with room, each at its true bearing')
  const [a, b] = layStrip([0, 0], 360)
  assert.ok(near(a, 180 - STRIP.tap / 2) && near(b, 180 + STRIP.tap / 2), 'two in one direction part evenly')
}

// ---- the map
for (let i = 0; i < 400; i++) {
  const at = { x: ((i * 37) % 80) - 40, z: ((i * 53) % 80) - 40 }
  const layout = starterBaseLayout(FACTION_IDS[i % 4], 1)
  const marks = marksOf(cityMapFromLayout(layout).places, layout.interactions)
  for (const radius of [42, 48, 68]) {
    const laid = layMap(at, i * 0.7, marks, 49, radius)
    assert.ok(laid.every((p) => Math.hypot(p.x, p.y) <= radius - MAP.sign), 'on the disc')
    laid.forEach((p, a) => laid.forEach((q, b) => assert.ok(a >= b || Math.hypot(p.x - q.x, p.y - q.y) > MAP.apart - 2, `signs apart (${i})`)))
  }
}
{
  const [p] = layMap({ x: 5, z: 5 }, 0, [{ x: 5, z: 25 }], 48, 48)
  assert.ok(near(p.x, 0) && near(p.y, -20), 'ahead is up')
  for (const look of [0, 1, -2.5]) {
    const spot = { x: 12, z: -7 }
    const [q] = layMap({ x: 3, z: 4 }, look, [spot], 48, 48)
    const back = groundAt({ x: 3, z: 4 }, look, q.x, q.y, 48, 48)
    assert.ok(near(back.x, spot.x) && near(back.z, spot.z), 'a tap means the ground that is drawn there')
  }
  assert.equal(signAt([{ x: 0, y: 0 }, { x: 15, y: 0 }], 9, 0), 1, 'the nearer sign')
  assert.equal(signAt([{ x: 0, y: 0 }], 0, MAP.tap + 1), -1)
}

// ---- the objective
assert.equal(guideKind(null), null)
assert.equal(guideKind('{nonsense'), null)
assert.equal(guideKind('{"over":false,"done":[]}'), null, 'walking about has no place')
assert.equal(guideKind('{"over":false,"done":["walk"]}'), 'marketplace')
assert.equal(guideKind('{"over":false,"done":["walk","marketplace"]}'), 'training')
assert.equal(guideKind('{"over":false,"done":["walk","marketplace","army","blacksmith"]}'), 'arena')
assert.equal(guideKind('{"over":true,"done":["walk"]}'), null)
{
  const layout = starterBaseLayout('tide', 1)
  const { places } = cityMapFromLayout(layout)
  const marks = marksOf(places, layout.interactions)
  const of = (w: Parameters<typeof objectiveOf>[0], g: Parameters<typeof objectiveOf>[1]) => objectiveOf(w, g, places, marks)
  assert.equal(of(null, null), null)
  assert.deepEqual([of(null, 'training')?.mark, of(null, 'training')?.name], ['training', 'Training Yard'])
  assert.deepEqual([of(null, 'arena')?.mark, of(null, 'arena')?.name], [null, 'Arena'])
  assert.equal(of({ x: 1, z: 1, placeId: 'war-gate', name: 'Front War Gate' }, 'training')?.mark, 'war-gate', 'the player\'s own comes first')
  assert.equal(of({ x: marks[4].x + 1, z: marks[4].z, placeId: null, name: 'Marked Spot' }, null)?.mark, 'wardrobe')
  assert.equal(of({ x: 1, z: 1, placeId: null, name: 'Marked Spot' }, null)?.mark, null)
  // the city takes every one of them, near enough that it is known again
  const nav = createCityNavigation({ faction: 'tide', seed: 1, parent: null, reduceMotion: true })
  for (const m of marks) {
    assert.ok(nav.setWaypoint(m.place ?? m), `a waypoint on ${m.name}`)
    assert.equal(of(nav.waypoint, null)?.mark, m.id)
  }
  nav.dispose()
}

// ---- the plugin
{
  const { update, dispose } = CityNavigation.prototype
  const log: string[] = []
  let loads = 0
  const plugin = createCityCompass(async () => {
    if (!loads++) throw new Error('offline')
    return () => {
      log.push('made')
      return { update: () => void log.push('step'), dispose: () => void log.push('gone'), info: () => null as never }
    }
  })
  const ctx = { mode: 'city' } as FeatureContext
  const warn = console.warn
  console.warn = () => {}
  const off = plugin.mount!(ctx) as () => void
  const settle = (): Promise<void> => new Promise((go) => setTimeout(go, 0))
  plugin.onModeChange!(ctx, 'menu')
  assert.equal(loads, 0, 'nothing is fetched before the first walk')
  plugin.onModeChange!(ctx, 'city')
  await settle()
  console.warn = warn
  plugin.onModeChange!(ctx, 'city')
  await settle()
  plugin.onModeChange!(ctx, 'city')
  assert.equal(loads, 2, 'a failed fetch is tried again, a good one is kept')

  const city = { classList: {} }
  const walk = (): CityNavigation => {
    const nav = createCityNavigation({ faction: 'stone', seed: 1, parent: null, reduceMotion: true })
    Object.assign(nav, { hud: { root: { closest: () => city }, update() {}, dispose() {}, waypointChanged() {} } })
    return nav
  }
  plugin.update!(ctx, 0.1)
  assert.equal(plugin.hud, null, 'no city yet')
  const nav = walk()
  nav.update(0.1)
  plugin.update!(ctx, 0.1)
  plugin.update!(ctx, 0.1)
  assert.deepEqual(log, ['made', 'step', 'step'])
  nav.dispose()
  assert.deepEqual([log.pop(), plugin.hud], ['gone', null], 'it goes with the city')
  const next = walk()
  next.update(0.1)
  plugin.update!(ctx, 0.1)
  assert.ok(plugin.hud, 'and comes with the next')
  off()
  assert.equal(plugin.hud, null)
  assert.ok(CityNavigation.prototype.update === update && CityNavigation.prototype.dispose === dispose, 'the city\'s own again')
  next.dispose()
}
console.log('city minimap and compass: ok')
