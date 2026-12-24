// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/city-npc-crowds/city-npc-crowds.test.ts
import assert from 'node:assert/strict'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { spawn } from '../../bases/integration/city-details/construction.ts'
import { planCityDetails } from '../../bases/integration/city-details/plan.ts'
import { distanceToSegment } from '../../bases/layout/index.ts'
import { buildShapes, type BaseCollider } from '../../bases/walker/index.ts'
import { Bodies, COUNTS, type CrowdQuality } from './bodies.ts'
import { CROWD, Crowd, type Body, type Player } from './crowd.ts'
import { GRID, WalkGrid } from './grid.ts'
import { findBeats, findPlaces } from './places.ts'
import { footprintOf, placeOptions } from './town.ts'

const DT = 1 / 30
function box(minX: number, maxX: number, minZ: number, maxZ: number): BaseCollider {
  return { kind: 'box', minX, maxX, minZ, maxZ }
}

// ---- the ground
{
  // a wall with one way round, and a closed room
  const shapes = buildShapes([box(-1, 1, -10, 6), box(5, 9, 5, 5.5), box(5, 9, 8.5, 9), box(5, 5.5, 5, 9), box(8.5, 9, 5, 9)])
  const g = new WalkGrid({ minX: -10, maxX: 10, minZ: -10, maxZ: 10 }, shapes, { x: -5, z: 0 })
  assert.ok(!g.free(0, 0) && !g.free(1.2, 0) && g.free(-3, 0) && g.free(3, 0), 'walls, and room beside them')
  assert.ok(!g.free(7, 7), 'a closed room is not walked in')
  assert.ok(!g.free(50, 0), 'nor is the world outside')
  const way = g.path(-3, 0, 3, 0)!
  assert.deepEqual(way.slice(-2), [3, 0])
  let [x, z] = [-3, 0]
  for (let i = 0; i < way.length; i += 2) {
    assert.ok(g.clear(x, z, way[i], way[i + 1]), 'every stretch is clear')
    ;[x, z] = [way[i], way[i + 1]]
  }
  assert.ok(Math.max(...way.filter((_, i) => i % 2)) > 6, 'round the end of the wall')
  assert.ok(way.length <= 8, `pulled straight: ${way.length / 2} corners`)
  assert.equal(g.path(-3, 0, 7, 7), null)
  assert.deepEqual(g.path(-3, 0, -3, 5), [-3, 5])
  const out = g.nearestFree(0, 0)!
  assert.ok(g.free(out.x, out.z) && Math.abs(out.x) < 2.4)
}
{
  const area = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 }
  const a = buildShapes([box(0, 1, 0, 1), box(3, 4, 3, 4)])
  const gate = buildShapes([box(0, 1, 40, 41)])
  assert.equal(footprintOf(a, area), footprintOf([...gate, a[1], a[0]], area), 'the gate far off and the order change nothing')
  assert.notEqual(footprintOf(a, area), footprintOf([a[0]], area))
}

// ---- the real yards: places, and four minutes of life with a player in it
const makeBodies = (quality: CrowdQuality): Body[] => {
  const n = COUNTS[quality]
  const roles = [...Array<'villager'>(n.villager).fill('villager'), ...Array<'guard'>(n.guard).fill('guard'), ...Array<'recruit'>(n.recruit).fill('recruit')]
  return roles.map((role, id) => ({
    id, role, x: 0, z: 0, yaw: 0, speed: 0, state: 'idle', attending: false, partner: -1, speaking: false, waypoint: '', clock: 0, stateT: 0, vx: 0, vz: 0, walked: 0,
  }))
}

const setUp = (faction: (typeof FACTION_IDS)[number], view: 'outpost' | 'city', quality: CrowdQuality) => {
  const plan = planCityDetails(faction)
  const shapes = buildShapes(view === 'city' ? plan.taken.map((points): BaseCollider => ({ kind: 'poly', points: points.map((p) => [p.x, p.z] as const) })) : [box(-6, 6, -4, 5)])
  const grid = new WalkGrid(plan.layout.walls.inner, shapes, spawn)
  const o = placeOptions({ plan, view }, quality)
  const places = findPlaces(grid, o)
  const beats = findBeats(grid, o.streets)
  return { plan, grid, o, places, beats, crowd: new Crowd({ bodies: makeBodies(quality), seed: 1, grid, places, beats }) }
}

for (const faction of FACTION_IDS) for (const view of ['outpost', 'city'] as const) {
  const what = `${faction} ${view}`
  const { grid, o, places, beats, crowd } = setUp(faction, view, 'medium')
  const talks = places.filter((p) => p.kind === 'talk')
  assert.ok(talks.length >= 3, `${what}: ${talks.length} rings`)
  assert.ok(places.length - talks.length >= 10, `${what}: ${places.length - talks.length} spots`)
  assert.ok(beats.length >= 4, `${what}: ${beats.length} corners`)
  for (const p of places) for (const s of p.seats) {
    assert.ok(grid.free(s.x, s.z), `${what}: a seat is on free ground`)
    for (const k of o.keep) assert.ok(Math.hypot(k.x - s.x, k.z - s.z) >= k.r - 0.15, `${what}: a seat leaves doors and plots free`)
    for (const t of o.streets) assert.ok(distanceToSegment(t.start, t.end, s.x, s.z) >= t.width / 2 - 0.15, `${what}: nobody stops in a street`)
  }
  const all = crowd.people.map((p) => p.body)
  const seen = { talk: 0, walk: 0 }
  const went = new Map(all.map((b) => [b.id, 0]))
  let worst = Infinity
  let file = 0
  let files = 0
  // the player walks round the plaza, stopping now and then
  const player: Player = { x: 0, z: 15, yaw: 0, speed: 0 }
  for (let i = 0; i < 240 / DT; i++) {
    const t = i * DT
    const a = t * 0.12
    const [px, pz] = [player.x, player.z]
    player.x = Math.sin(a) * 11
    player.z = 2 + Math.cos(a) * 11
    player.speed = Math.hypot(player.x - px, player.z - pz) / DT
    player.yaw = Math.atan2(player.x - px, player.z - pz)
    if (i === 0) player.speed = 0
    const was = all.map((b) => [b.x, b.z])
    crowd.update(DT, player)
    all.forEach((b, k) => {
      assert.ok(Number.isFinite(b.x + b.z + b.yaw), what)
      assert.ok(grid.free(b.x, b.z), `${what}: ${b.role} ${b.id} in a wall at ${b.x.toFixed(1)}, ${b.z.toFixed(1)}`)
      const far = Math.hypot(b.x - was[k][0], b.z - was[k][1])
      went.set(b.id, went.get(b.id)! + far)
      assert.ok(far <= 0.35, `${what}: no jump (${far.toFixed(2)} m)`)
      if (i > 60) worst = Math.min(worst, ...all.slice(k + 1).map((c) => Math.hypot(c.x - b.x, c.z - b.z)))
    })
    const info = crowd.info()
    seen.talk += info.talking
    seen.walk += info.walking
    if (t > 20) for (const s of crowd.squads) for (const p of s.people.slice(1)) {
      files++
      const l = s.people[0].body
      if (Math.hypot(p.body.x - l.x, p.body.z - l.z) < 5) file++
    }
  }
  const n = 240 / DT
  assert.ok(seen.talk / n > 3, `${what}: ${(seen.talk / n).toFixed(1)} are in a talk at any time`)
  assert.ok(seen.walk / n > 3, `${what}: ${(seen.walk / n).toFixed(1)} walk at any time`)
  assert.ok(worst > 0.3, `${what}: nobody stands in anybody (${worst.toFixed(2)} m)`)
  assert.ok(file / files > 0.9, `${what}: patrols keep together (${((file / files) * 100).toFixed(0)}%)`)
  assert.ok([...went.values()].every((m) => m > 5), `${what}: everybody gets about, least ${Math.min(...went.values()).toFixed(0)} m`)
  assert.ok(crowd.searches < 240 * 1.5, `${what}: ${crowd.searches} paths`)
  for (const [i, p] of crowd.places.entries()) for (const [k, id] of p.taken.entries()) if (id >= 0) assert.ok(crowd.people[id].place === i && crowd.people[id].seat === k, 'a seat knows who has it')
}

// ---- a building goes up and comes down again
{
  const { plan, grid, beats, crowd } = setUp('flame', 'outpost', 'medium')
  for (let i = 0; i < 300; i++) crowd.update(DT, null)
  const at = crowd.places.findIndex((p) => p.taken.some((id) => id >= 0 && !crowd.people[id].way.length))
  const { x, z } = crowd.places[at]
  const held = (): number => crowd.people.filter((p) => p.place >= 0).length
  const before = held()
  const sat = crowd.places[at].taken.filter((id) => id >= 0).length
  const built = new WalkGrid(plan.layout.walls.inner, buildShapes([box(-6, 6, -4, 5), box(x - 2, x + 2, z - 2, z + 2)]), spawn)
  crowd.reground(built, beats)
  assert.ok(crowd.people.every((p) => built.free(p.body.x, p.body.z)), 'nobody is walled in')
  assert.ok(held() >= before - sat - 2, `the others keep their places (${before} -> ${held()})`)
  assert.ok(!crowd.places[at].taken.includes(-1), 'nobody goes there now')
  for (let i = 0; i < 1800; i++) {
    crowd.update(DT, null)
    assert.ok(crowd.people.every((p) => built.free(p.body.x, p.body.z)), 'nor walks through it')
  }
  crowd.reground(grid, beats)
  assert.ok(crowd.places[at].taken.every((id) => id === -1), 'then it is open again')
}

// ---- the same seed, the same crowd
{
  const [a, b] = [0, 1].map(() => {
    const { crowd } = setUp('tide', 'city', 'low')
    for (let i = 0; i < 900; i++) crowd.update(DT, null)
    return crowd.people.map((p) => [p.body.x, p.body.z, p.body.yaw])
  })
  assert.deepEqual(a, b)
}

// ---- the player
const alone = (): { crowd: Crowd; b: Body } => {
  const grid = new WalkGrid({ minX: -20, maxX: 20, minZ: -20, maxZ: 20 }, [], { x: 0, z: 0 })
  const crowd = new Crowd({ bodies: makeBodies('low').slice(0, 1), seed: 3, grid, places: [{ kind: 'look', x: 0, z: 0, seats: [{ x: 0, z: 0, yaw: 0 }], taken: [-1] }], beats: [] })
  return { crowd, b: crowd.people[0].body }
}
{
  const { crowd, b } = alone()
  const player: Player = { x: 1.6, z: 0, yaw: -Math.PI / 2, speed: 0 }
  for (let i = 0; i < 45; i++) crowd.update(DT, player)
  assert.ok(b.attending, 'who comes near is greeted')
  assert.ok(Math.abs(b.yaw - Math.PI / 2) < 0.1, 'and looked at')
  for (let i = 0; i < CROWD.patience / DT; i++) crowd.update(DT, player)
  assert.ok(!b.attending, 'but not for ever')
  player.x = 0.3
  crowd.update(DT, player)
  assert.ok(Math.hypot(b.x - player.x, b.z - player.z) >= CROWD.playerGap - 1e-6, 'nobody stands in the player')
}
{
  const { crowd, b } = alone()
  crowd.update(DT, null)
  // straight at them, at a run
  const player: Player = { x: 0.2, z: -9, yaw: 0, speed: 5.1 }
  let near = Infinity
  let looked = 0
  for (let i = 0; i < 3.4 / DT; i++) {
    player.z += player.speed * DT
    crowd.update(DT, player)
    near = Math.min(near, Math.hypot(b.x - player.x, b.z - player.z))
    if (player.z > 3 && Math.abs(b.yaw) < 0.9) looked++
  }
  assert.ok(near > 0.95, `they are out of a runner's way in time (${near.toFixed(2)} m)`)
  assert.ok(!b.attending && looked > 10, 'and look after the runner')
  for (let i = 0; i < 6 / DT; i++) crowd.update(DT, null)
  assert.ok(Math.hypot(b.x, b.z) < 0.3, 'then go back to their place')
}
{
  // a ring of three: one greets, the others talk on
  const grid = new WalkGrid({ minX: -20, maxX: 20, minZ: -20, maxZ: 20 }, [], { x: 0, z: 0 })
  const seats = [0, 1, 2].map((i) => ({ x: Math.sin(i * 2.094) * 0.86, z: Math.cos(i * 2.094) * 0.86, yaw: i * 2.094 + Math.PI }))
  const crowd = new Crowd({ bodies: makeBodies('low').slice(0, 3), seed: 3, grid, places: [{ kind: 'talk', x: 0, z: 0, seats, taken: [-1, -1, -1] }], beats: [] })
  const words = new Set<number>()
  for (let i = 0; i < 12 / DT; i++) {
    crowd.update(DT, null)
    const speaking = crowd.people.filter((p) => p.body.speaking)
    assert.ok(speaking.length <= 1, 'one has the word')
    for (const p of speaking) words.add(p.body.id)
  }
  assert.equal(words.size, 3, 'and everybody gets it')
  for (let i = 0; i < 20; i++) crowd.update(DT, { x: 0, z: 2.4, yaw: Math.PI, speed: 0 })
  assert.equal(crowd.info().greeting, 1)
}

// ---- the bodies: our mind moves the townsfolk's figures (this fails if living-citizens is rebuilt inside)
for (const quality of ['low', 'medium', 'high'] as const) {
  let asked = 0
  const made = new Bodies({ faction: 'gale', seed: 1, quality, shadows: false }, () => {
    asked++
    made.bodies[0].x = 7
  })
  const n = COUNTS[quality]
  for (const role of ['villager', 'guard', 'recruit'] as const) assert.equal(made.bodies.filter((b) => b.role === role).length, n[role], `${quality}: ${role}s`)
  made.bodies.forEach((b, i) => assert.equal(b.id, i))
  made.update(DT, { x: 7, z: 0, yaw: 0, speed: 0 })
  assert.ok(asked === 1 && made.bodies[0].x === 7 && made.bodies[1].speed === 0, 'nobody else moves them')
  assert.ok(made.info().draws <= (n.recruit ? 6 : 4), `${made.info().draws} draw calls`)
  made.dispose()
}
assert.ok(GRID.body > 0.4 - 1e-9)
console.log('city-npc-crowds: ok')
