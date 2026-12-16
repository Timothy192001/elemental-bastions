import assert from 'node:assert/strict'
import { BASE_POS, FIELD_LIMIT, LAYOUTS, ROAD_LIST, WORLD_HALF } from './elements.ts'
import { BASTIONS, MAP_DEFS, type MapDef } from './map-defs.ts'
import { DEFAULT_MAP, currentMap, getMap, mapProblem, normalizeMap, registerMap, useMap } from './maps.ts'
import { HAZARDS, LAGOON, RIDGES, heightAt, inMoat } from './terrain.ts'
import { CONQUEST_POSTS } from './conquest.ts'
import { ASH } from './weather.ts'

// Every map in the list passes the checks a map has to pass.
for (const m of MAP_DEFS) assert.equal(mapProblem(m), null, m.id)
assert.equal(DEFAULT_MAP, 'bastions')
assert.equal(currentMap(), BASTIONS)
assert.equal(normalizeMap('nowhere'), 'bastions')
assert.equal(getMap(undefined), BASTIONS)

// A fingerprint of the ground and layout, to compare before and after a switch.
function print(): string {
  let h = 0
  for (let x = -WORLD_HALF; x <= WORLD_HALF; x += 9.1) for (let z = -WORLD_HALF; z <= WORLD_HALF; z += 9.1) h += heightAt(x, z)
  return JSON.stringify({ h: h.toFixed(6), WORLD_HALF, FIELD_LIMIT, BASE_POS, LAYOUTS, ROAD_LIST, RIDGES, HAZARDS, LAGOON, CONQUEST_POSTS, ASH })
}
const home = print()
const layouts = LAYOUTS.fire
const roads = ROAD_LIST

// A smaller test map: three cities in a row would not work, so a turned square, no moat, other hills.
const D = 86
const TEST: MapDef = {
  ...BASTIONS,
  id: 'test-diamond',
  name: 'Test Diamond',
  worldHalf: 160,
  fieldLimit: 140,
  bases: { earth: { x: 0, z: -D - 6 }, fire: { x: D + 6, z: 0 }, air: { x: -D - 6, z: 0 }, water: { x: 0, z: D + 6 } },
  terrain: { ...BASTIONS.terrain, seed: { x: -40.2, z: 9.9 } },
  ridges: [{ ax: -40, az: -40, bx: -20, bz: -20, height: 5, width: 5 }],
  hazards: [{ x: 60, z: -60, r: 3, kind: 'lava' }],
  lagoon: null,
  centrePost: 'Test Well',
}
assert.equal(mapProblem(TEST), null)
assert.ok((mapProblem({ ...TEST, bases: { ...TEST.bases, fire: { x: 130, z: 0 } } }) ?? '').includes('sticks out'))
assert.ok((mapProblem({ ...TEST, bases: { ...TEST.bases, fire: { x: 10, z: -D } } }) ?? '').includes('overlap'))
assert.ok((mapProblem({ ...TEST, hazards: [{ x: 0, z: -D, r: 3, kind: 'ice' }] }) ?? '').includes('inside the earth city'))
assert.throws(() => registerMap({ ...TEST, id: 'bad', fieldLimit: 158 }))
registerMap(TEST)
assert.equal(useMap('test-diamond'), true)
assert.equal(useMap('test-diamond'), false) // already on it

// Everything moved to the test map, and the same objects were changed in place.
assert.equal(currentMap().id, 'test-diamond')
assert.equal(WORLD_HALF, 160)
assert.equal(FIELD_LIMIT, 140)
assert.deepEqual(BASE_POS.fire, { x: D + 6, z: 0 })
assert.equal(LAYOUTS.fire, layouts)
assert.ok(Math.abs(LAYOUTS.fire.yaw - Math.atan2(-(D + 6), 0)) < 1e-9) // the city faces the centre
assert.equal(ROAD_LIST, roads)
assert.equal(ROAD_LIST.length, 8)
assert.equal(RIDGES.length, 1)
assert.equal(HAZARDS.length, 1)
assert.equal(LAGOON.r, 0)
assert.equal(inMoat(0, D + 6 + 50), false) // no moat on this map
assert.equal(CONQUEST_POSTS.find((p) => p.id === 'centre')?.name, 'Test Well')
assert.ok(Math.abs(CONQUEST_POSTS.find((p) => p.id === 'door-fire')!.x - (D + 6) * 0.52) < 1e-9)
assert.deepEqual({ x: ASH.x, z: ASH.z }, { x: D + 6, z: 0 })
// City ground is flat at plateau height; the hills come from the new seed.
assert.ok(Math.abs(heightAt(D + 6, 0) - BASTIONS.terrain.plateauHeight) < 1e-9)
assert.notEqual(print(), home)

// And back: exactly the first map again.
assert.equal(useMap('bastions'), true)
assert.equal(print(), home)
assert.ok(inMoat(BASE_POS.water.x + 53, BASE_POS.water.z))

console.log('maps tests passed')

// Land: the nearest city, and the old quadrant split on the square first map (props are placed by it).
{
  const { inLand, landIndex } = await import('./elements.ts')
  for (let i = 0; i < 4000; i++) {
    const x = ((i * 37) % 301) - 150 + (i % 7) * 0.13
    const z = ((i * 91) % 299) - 149 - (i % 5) * 0.17
    assert.equal(landIndex(x, z), (x < 0 ? 0 : 1) + (z < 0 ? 0 : 2))
    assert.equal(inLand('earth', x, z, 8), x < -8 && z < -8)
    assert.equal(inLand('water', x, z, 8), x > 8 && z > 8)
  }
  assert.equal(landIndex(0, -50), 1) // ties as before: x = 0 counted with fire
  assert.equal(landIndex(-50, 0), 2)
  console.log('maps land tests passed')
}

// look plan Step 83: every map carries a look block, it passes the checks, and the Four Bastions' look is the one the
// pictures were taken with (unchanged by the move into map-defs.ts)
{
  const { MAP_DEFS: defs, BASTIONS: B } = await import('./map-defs.ts')
  const { lookProblem } = await import('./maps.ts')
  const { lookFor } = await import('./map-look.ts')
  for (const d of defs) {
    assert.ok(d.look, `${d.id} has a look`)
    assert.equal(lookProblem(d.look!), null, `${d.id} look`)
  }
  assert.deepEqual(B.look!.land.fire, { ground: [112, 62, 42], groundAlt: [88, 82, 78] })
  assert.equal(lookFor('bastions'), B.look)
  assert.ok(lookFor('ruined-plain').oldMeadow && lookFor('hollow-citadel').oldMeadow)
  assert.ok(!B.look!.oldMeadow && (B.look!.landmarks ?? []).length >= 5)
  // the checks catch mistakes
  const broken = structuredClone(B.look!)
  broken.fields.air = [{ kind: 'silver', share: 0.5 }]
  assert.match(lookProblem(broken) ?? '', /add up to 1/)
  const dark = structuredClone(B.look!)
  dark.land.earth.ground = [300, 0, 0]
  assert.match(lookProblem(dark) ?? '', /earth land/)
  const when = structuredClone(B.look!) as unknown as { time: string }
  when.time = 'midnight'
  assert.match(lookProblem(when as never) ?? '', /time of day/)
  console.log('map look block tests passed')
}

// look plan Step 84: the Map row's short lines fit under a preview, and ?map=<id> picks a built-in map
{
  const { MAP_DEFS: defs, mapFromQuery } = await import('./map-defs.ts')
  for (const d of defs) assert.ok(d.short && d.short.length <= 30, `${d.id} short line`)
  assert.equal(mapFromQuery('?map=ruined-plain'), 'ruined-plain')
  assert.equal(mapFromQuery('?x=1&map=hollow-citadel#a'), 'hollow-citadel')
  assert.equal(mapFromQuery('?map=nowhere'), null)
  assert.equal(mapFromQuery(''), null)
  console.log('map query tests passed')
}
