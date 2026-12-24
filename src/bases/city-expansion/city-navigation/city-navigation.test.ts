// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/city-navigation/city-navigation.test.ts
// Maps, ways, signposts, waypoints and the walk by itself, in plain node (no page: the HUD is checked by lab/check.cjs).
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import { polygonsOverlap, starterBaseLayout, type Point } from '../../layout/index.ts'
import { BaseWalker, noInput, type BaseCollider } from '../../walker/index.ts'
import { bearing, degrees, dialAngle, directionName, distanceText, easeView, toDial, viewRadius } from './compass.ts'
import { WalkGrid, headingAlong, routeLength } from './grid.ts'
import {
  CityNavigator, KEY_KINDS, buildingsFromPieces, cityMapFromLayout, cityMapFromPieces, createCityNavigation, dispose, setWaypoint, updatePlayerPose,
  withBuildings, type CityMap, type CustomBuilding, type Waypoint,
} from './index.ts'
import { sampleCity } from './lab/sample-city.ts'
import { turnedRect } from './map.ts'
import { POSTS } from './posts.ts'
import { SHEET_NAMES, sheetCell } from './surfaces.ts'

const near = (a: number, b: number, by: number, what: string): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not ${b}`)

// ---------- the compass ----------
const O = { x: 0, z: 0 }
assert.equal(directionName(bearing(O, { x: 0, z: 9 })), 'north')
assert.equal(directionName(bearing(O, { x: -9, z: 0 })), 'east', 'east is -x')
assert.equal(directionName(bearing(O, { x: 9, z: -9 })), 'south-west')
assert.equal(degrees(-Math.PI / 2), 90)
assert.equal(degrees(0.0001), 0)
near(dialAngle(0, -Math.PI / 2), Math.PI / 2, 1e-9, 'east is to the right when looking north')
for (const look of [0, 1, -2.4, 3]) {
  const ahead = toDial(Math.sin(look) * 5, Math.cos(look) * 5, look)
  near(ahead.x, 0, 1e-9, 'straight ahead is up')
  near(ahead.y, -5, 1e-9, 'straight ahead is up')
  // The pin on the rim and the pin on the map agree.
  const d = toDial(3, 4, look)
  const a = dialAngle(look, bearing(O, { x: 3, z: 4 }))
  near(d.x, Math.sin(a) * 5, 1e-9, 'rim and map')
  near(d.y, -Math.cos(a) * 5, 1e-9, 'rim and map')
}
assert.equal(distanceText(8.4), '8 m')
assert.equal(distanceText(143), '140 m')

// The scale follows the city.
const views = [38, 58, 86, 140, 196].map(viewRadius)
for (let i = 1; i < 5; i++) assert.ok(views[i] > views[i - 1], 'a bigger city, a wider view')
let v = views[0]
for (let t = 0; t < 5; t += 1 / 60) {
  const next = easeView(v, views[4], 1 / 60)
  assert.ok(next >= v && next <= views[4], 'it widens without passing')
  v = next
}
assert.equal(v, views[4])

// ---------- every city ----------
const asColliders = (map: CityMap): BaseCollider[] => map.solids.map((s) => ({ kind: 'poly', points: s.map((p) => [p.x, p.z] as const) }))
const cities: [string, CityMap][] = []
for (const faction of FACTION_IDS) {
  for (const seed of [1, 7]) cities.push([`${faction} ${seed} starter`, cityMapFromLayout(starterBaseLayout(faction, seed))])
}
for (const level of [1, 2, 3, 4, 5]) cities.push([`level ${level}`, sampleCity(level, FACTION_IDS[level % 4], level)])

for (const [name, map] of cities) {
  const nav = new CityNavigator(map)
  const kinds = new Set(nav.places.map((p) => p.kind))
  for (const k of KEY_KINDS) if (k !== 'arena' || !/level [12]/.test(name)) assert.ok(kinds.has(k), `${name}: has its ${k}`)
  assert.equal(new Set(nav.places.map((p) => p.id)).size, nav.places.length, `${name}: ids are unique`)
  assert.equal(new Set(nav.places.map((p) => p.name)).size, nav.places.length, `${name}: names are unique`)
  for (const p of nav.places) {
    assert.ok(nav.grid.canReach(p.stand.x, p.stand.z), `${name}: one can stand at ${p.name}`)
    const crow = Math.hypot(p.stand.x - nav.pose.x, p.stand.z - nav.pose.z)
    const far = nav.distanceTo(p)
    assert.ok(far >= crow - 0.01 && far < crow * 2 + 25, `${name}: ${p.name} is ${far} m to walk and ${crow} m off`)
  }
  // Signposts: apart, out of the buildings, each with boards that point where the way goes.
  assert.ok(nav.posts.length >= 3 && nav.posts.length <= POSTS.most, `${name}: ${nav.posts.length} signposts`)
  for (const [i, post] of nav.posts.entries()) {
    const body = turnedRect({ x: post.x, z: post.z, yaw: 0, width: 0.7, depth: 0.7 })
    for (const s of map.solids) assert.ok(!polygonsOverlap(body, s), `${name}: ${post.id} stands clear`)
    for (const other of nav.posts.slice(i + 1)) assert.ok(Math.hypot(post.x - other.x, post.z - other.z) > 3, `${name}: posts stand apart`)
    assert.ok(post.boards.length >= 3 && post.boards.length <= POSTS.boards, `${name}: ${post.id} has ${post.boards.length} boards`)
    for (const b of post.boards) assert.ok(b.distance >= POSTS.here && Number.isFinite(b.yaw))
  }
  assert.equal(JSON.stringify(new CityNavigator(map).posts), JSON.stringify(nav.posts), `${name}: the same every time`)
}
assert.notEqual(
  JSON.stringify(new CityNavigator(sampleCity(3, 'stone', 1)).posts.map((p) => [p.x, p.z])),
  JSON.stringify(new CityNavigator(sampleCity(3, 'stone', 2)).posts.map((p) => [p.x, p.z])), 'the seed moves the signposts')

// ---------- ways ----------
{
  // A wall with one gap: the way goes through it, and no corner of it is cut.
  const base = cityMapFromPieces({ faction: 'stone', seed: 1, half: 30 }, [])
  const wall = (x: number, width: number): Point[] => turnedRect({ x, z: 10, yaw: 0, width, depth: 2 })
  const map: CityMap = { ...base, solids: [wall(-17, 26), wall(17.5, 25)] }
  const grid = new WalkGrid(map)
  const goal = { x: -20, z: 20 }
  const from = { x: -20, z: 0 }
  const way = grid.route(grid.field(goal), from, goal)
  assert.ok(way.length >= 3 && routeLength(way) > 36 && routeLength(way) < 46, `round by the gap: ${routeLength(way)} m`)
  for (let i = 1; i < way.length; i++) assert.ok(grid.sees(way[i - 1], way[i]), 'each leg is free')
  assert.ok(way.some((p) => p.x > -4.2 && p.x < 5.2 && Math.abs(p.z - 10) < 4), 'through the gap')
  assert.ok(headingAlong(way, 12) > 0.3, 'it sets off toward the gap, not the wall')
  // Closed off altogether: no way there, but the nearest reachable spot is found.
  const shut = new WalkGrid({ ...base, solids: [turnedRect({ x: 0, z: 10, yaw: 0, width: 70, depth: 2 })] })
  assert.ok(!shut.canReach(0, 20))
  const spot = shut.nearest(0, 20) as Point
  assert.ok(spot.z < 9 && spot.z > 6, 'this side of the wall')
}

// ---------- the player's own buildings ----------
{
  const base = cityMapFromLayout(starterBaseLayout('gale', 3))
  const tower: CustomBuilding = { id: 'mine', name: 'Watch House', kind: 'building', x: 0, z: 16, yaw: Math.PI, width: 5, depth: 4 }
  const nav = new CityNavigator(base, [tower])
  const p = nav.place('mine')
  assert.ok(p && p.stand.z < 14, 'it is on the map, visited from its front')
  assert.ok(!nav.grid.canReach(0, 16), 'and nobody walks through it')
  nav.setWaypoint('mine')
  nav.setBuildings([{ ...tower, x: 2 }])
  near((nav.waypoint as Waypoint).x, 2, 1.5, 'the waypoint follows it when it is moved')
  nav.setBuildings([])
  assert.equal(nav.waypoint, null, 'and goes when it is taken down')
  assert.equal(withBuildings(base, []), base)

  const spots = [
    { id: 1, kind: 'gatehouse', x: 0, z: 22, yaw: 0, width: 16, depth: 4 },
    { id: 2, kind: 'stall', x: -12, z: 0, yaw: Math.PI / 2, width: 4, depth: 4 },
    { id: 3, kind: 'stall', x: -12, z: 6, yaw: Math.PI / 2, width: 4, depth: 4 },
    { id: 4, kind: 'stall', x: -12, z: 12, yaw: Math.PI / 2, width: 4, depth: 4 },
    { id: 5, kind: 'workshop', x: 12, z: 0, yaw: -Math.PI / 2, width: 8, depth: 8 },
    { id: 6, kind: 'workshop', x: 12, z: 12, yaw: -Math.PI / 2, width: 8, depth: 8 },
    { id: 7, kind: 'training-yard', x: -12, z: -12, yaw: Math.PI / 2, width: 8, depth: 10 },
    { id: 8, kind: 'house', x: 14, z: -14, yaw: 0, width: 6, depth: 6 },
  ]
  const built = new CityNavigator(cityMapFromPieces({ faction: 'tide', seed: 2, half: 24 }, spots, (k) => k.toUpperCase()))
  assert.deepEqual(built.places.map((q) => q.name), ['Marketplace', 'Training Ground', 'Blacksmith', 'Blacksmith 2', 'Front War Gate'])
  assert.equal(built.places[0].id, 'piece-3', 'the middle stall carries the pin')
  assert.ok(built.grid.canReach(0, 22) && !built.grid.canReach(5, 22), 'a gatehouse is open in its middle only')
  assert.ok((built.place('piece-1') as { stand: Point }).stand.z < 20, 'the gate is reached from inside')
  assert.equal(buildingsFromPieces(spots).find((b) => b.id === 'piece-7')?.width, 10, 'a turned piece keeps its front')
}

// ---------- waypoints and the walk by itself ----------
{
  const said: string[] = []
  const nav = new CityNavigator(sampleCity(3, 'flame', 4), [], {
    onWaypoint: (w) => said.push(w ? `to ${w.name}` : 'none'),
    onArrive: (w) => said.push(`at ${w.name}`),
    onWalk: (on, blocked) => said.push(on ? 'walk' : blocked ? 'blocked' : 'stop'),
  })
  assert.equal(nav.setWaypoint('nowhere'), false)
  assert.equal(nav.setWaypoint({ x: NaN, z: 0 }), false)
  assert.equal(nav.startWalk(), false, 'nowhere to walk to')
  assert.deepEqual(said, [])
  assert.ok(nav.setWaypoint('arena'))
  assert.ok(nav.startWalk())
  // The player's own stick takes over.
  const own = { ...noInput(), moveY: 1 }
  assert.equal(nav.steer(own, 0, 0.016), false)
  assert.equal(own.moveY, 1, 'their input is left alone')
  assert.deepEqual(said, ['to Arena', 'walk', 'stop'])
  // Held in place, it gives up.
  nav.startWalk()
  for (let t = 0; t < 4; t += 0.1) nav.steer(noInput(), 0, 0.1)
  assert.equal(said[said.length - 1], 'blocked')
  // A pin on a house goes to the nearest free ground.
  const house = nav.map.blocks[0].area[0]
  assert.ok(nav.setWaypoint({ x: 0, z: -25 }) && nav.grid.canReach((nav.waypoint as Waypoint).x, (nav.waypoint as Waypoint).z), `${house}`)
  nav.updatePlayerPose({ x: NaN, z: 0, yaw: 0 })
  assert.equal(nav.pose.z, 8, 'a broken pose is not taken')
}
// The real walker runs to every place of each city, from the last, without help, and the view comes round with it.
const runs: [string, CityMap][] = [...cities.filter(([n]) => /^level|1 starter/.test(n))]
for (const [name, map] of runs) {
  const arrived: string[] = []
  const nav = new CityNavigator(map, [], { onArrive: (w) => arrived.push(w.placeId ?? '') })
  const posts = nav.posts.map((p): BaseCollider => ({ kind: 'box', minX: p.x - 0.36, maxX: p.x + 0.36, minZ: p.z - 0.36, maxZ: p.z + 0.36 }))
  const walker = new BaseWalker({ colliders: [...asColliders(nav.map), ...posts], points: nav.interactions(), spawn: map.spawn, onInteract: () => {} })
  const pose = (): void => nav.updatePlayerPose({ x: walker.state.x, z: walker.state.z, yaw: walker.state.yaw, camYaw: walker.orbit.yaw })
  pose()
  for (const p of nav.places) {
    nav.setWaypoint(p.id)
    const least = nav.distance
    nav.startWalk()
    let t = 0
    let walked = 0
    while (nav.waypoint && t < least / 3 + 6) {
      const input = noInput()
      const { x, z } = walker.state
      if (nav.waypoint && !nav.walking && nav.distance > 2) assert.ok(false, `${name}: stopped on the way to ${p.name}`)
      nav.steer(input, walker.orbit.yaw, 1 / 30)
      walker.update(1 / 30, input)
      walked += Math.hypot(walker.state.x - x, walker.state.z - z)
      pose()
      t += 1 / 30
    }
    assert.equal(arrived[arrived.length - 1], p.id, `${name}: arrives at ${p.name} (${least.toFixed(0)} m, ${t.toFixed(0)} s)`)
    assert.ok(walked < least * 1.15 + 3, `${name}: straight to ${p.name}: ${walked} of ${least} m`)
  }
}

// ---------- the scene, and the whole ----------
assert.ok(new Set(Array.from({ length: SHEET_NAMES }, (_, i) => JSON.stringify(sheetCell(i)))).size === SHEET_NAMES)
for (const faction of FACTION_IDS) {
  let went = ''
  const nav = createCityNavigation({ faction, seed: 5, city: sampleCity(1, faction, 5), parent: null, quality: 'low', onTravel: (to) => (went = `${to.placeId}`) })
  assert.equal(nav.hud, null)
  const meshes = (): THREE.Mesh[] => {
    const all: THREE.Mesh[] = []
    nav.group.traverse((o) => {
      if (o instanceof THREE.Mesh) all.push(o)
    })
    return all
  }
  const small = nav.navigator.posts.length
  setWaypoint(nav, 'war-gate')
  const gate = nav.waypoint as Waypoint
  nav.setCity(sampleCity(5, faction, 5))
  assert.ok(nav.navigator.posts.length > small, 'more signposts in a bigger city')
  assert.ok((nav.waypoint as Waypoint).z > gate.z + 100, 'the War Gate moved out, and the waypoint with it')
  assert.ok(meshes().length <= 9, `${meshes().length} draws for them all`)
  let triangles = 0
  const freed = new Set<unknown>()
  const owned: unknown[] = []
  for (const m of meshes()) {
    const g = m.geometry
    for (const a of ['position', 'normal', 'uv']) {
      const data = g.getAttribute(a)?.array ?? []
      for (let i = 0; i < data.length; i++) if (!Number.isFinite(data[i])) assert.ok(false, `${m.name} ${a}`)
    }
    triangles += ((g.index?.count ?? g.getAttribute('position').count) / 3) * (m instanceof THREE.InstancedMesh ? m.count : 1)
    for (const thing of [g, m.material as THREE.Material]) {
      owned.push(thing)
      thing.addEventListener('dispose', () => freed.add(thing))
    }
  }
  assert.ok(triangles < 26_000, `${faction}: ${triangles} triangles`)
  // A look straight at a board finds it; a look at the sky finds none.
  const tapAt = (to: THREE.Vector3, from: THREE.Vector3): string | null => {
    const cam = new THREE.PerspectiveCamera(50, 1, 0.1, 100)
    cam.position.copy(from)
    cam.lookAt(to)
    cam.updateMatrixWorld()
    return nav.tap(50, 50, cam, { left: 0, top: 0, width: 100, height: 100 })?.id ?? null
  }
  const post = nav.navigator.posts[0]
  updatePlayerPose(nav, { x: post.x + 0.9, z: post.z + 0.9, yaw: 0 })
  const signs = (nav as unknown as { signs: { boards: { post: unknown; place: { id: string }; from: THREE.Vector3; to: THREE.Vector3 }[] } }).signs
  for (const b of signs.boards.filter((q) => q.post === post)) {
    const mid = b.from.clone().lerp(b.to, 0.6)
    const side = new THREE.Vector3(0, 1, 0).cross(b.to.clone().sub(b.from)).normalize()
    assert.equal(tapAt(mid, mid.clone().addScaledVector(side, 3)), b.place.id, 'the board looked at')
    assert.equal(nav.waypoint?.placeId, b.place.id)
  }
  assert.equal(tapAt(new THREE.Vector3(post.x, 30, post.z), new THREE.Vector3(post.x, 2, post.z + 4)), null)
  // The same look with the player behind a house means nothing; in the open it still counts.
  const board = signs.boards.find((q) => q.post === post) as (typeof signs.boards)[number]
  const aim = board.from.clone().lerp(board.to, 0.6)
  const eye = aim.clone().addScaledVector(new THREE.Vector3(0, 1, 0).cross(board.to.clone().sub(board.from)).normalize(), 3)
  let hidden = 0
  let open = 0
  for (let i = 0; i < 32; i++) {
    const turn = (i / 32) * Math.PI * 2
    updatePlayerPose(nav, { x: post.x + Math.sin(turn) * 30, z: post.z + Math.cos(turn) * 30, yaw: 0 })
    if (tapAt(aim, eye) === null) hidden++
    else open++
  }
  assert.ok(hidden > 0 && open > 0, `${hidden} behind houses, ${open} in the open`)
  assert.equal(nav.colliders().length, nav.navigator.posts.length)
  assert.equal(nav.interact('marketplace'), false)
  assert.equal(nav.interact(post.id), true)
  assert.ok(nav.travel('marketplace') && went === 'marketplace' && nav.waypoint === null)
  nav.update(0.016)
  dispose(nav)
  dispose(nav)
  assert.equal(freed.size, new Set(owned).size, 'everything made is freed')
  assert.equal(nav.setWaypoint('arena'), false, 'and nothing works after')
}
// Two cities of one faction share their surfaces, and the second keeps them when the first goes.
{
  const make = (seed: number): ReturnType<typeof createCityNavigation> => createCityNavigation({ faction: 'stone', seed, parent: null, quality: 'low' })
  const stone = (n: ReturnType<typeof make>): THREE.Material => (n.group.getObjectByName('signpost-foot') as THREE.Mesh).material as THREE.Material
  const [a, b] = [make(1), make(2)]
  assert.equal(stone(a), stone(b))
  let gone = false
  stone(b).addEventListener('dispose', () => (gone = true))
  a.dispose()
  assert.equal(gone, false)
  b.dispose()
  assert.equal(gone, true)
}
console.log('city navigation: ok')
