// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/city-minimap-waypoints/city-minimap-waypoints.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { worldToRadar } from '../../../game/minimap.ts'
import { FACTION_IDS } from '../../core/index.ts'
import { isWalkable, starterBaseLayout } from '../../layout/index.ts'
import {
  COMPASS, MAP, MOST_WAYPOINTS, STATION_KINDS, WAYPOINT, bearing, groupWaves, headingFor, mapRange, mapSize, nearestWaves, onStrip,
  planFromBlueprint, planFromHubSite, planFromLayout, toPlan, turnTo, waypointAlpha, waypointSize, withStairs, type HubSiteLike,
} from './index.ts'
import { sampleGiantCity } from './lab/sample.ts'

const near = (a: number, b: number, e = 1e-6): void => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`)

// --- the starter base: every station once, where one can stand
for (const f of FACTION_IDS) {
  for (let seed = 0; seed < 12; seed++) {
    const layout = starterBaseLayout(f, seed)
    const plan = planFromLayout(layout)
    assert.deepEqual(plan.stations.map((s) => s.kind).sort(), STATION_KINDS.filter((k) => k !== 'ramparts').slice().sort())
    for (const s of plan.stations) assert.ok(isWalkable(layout, s.x, s.z), `${f} ${seed} ${s.id}`)
    assert.equal(plan.walls.length, 5)
    near(plan.half, 43)
    near(plan.warGate.z, 41.5)
    // the front walls end where the gate begins
    for (const w of plan.walls.filter((q) => q.from.z === 41.5 && q.to.z === 41.5)) near(Math.min(Math.abs(w.from.x), Math.abs(w.to.x)), plan.warGate.half)
  }
}
const starter = planFromLayout(starterBaseLayout('stone', 1))
const stairs = withStairs(starter, [{ id: 'a', foot: { x: 1, z: 2 } }, { id: 'b', foot: { x: 3, z: 4, y: 1 } }])
assert.deepEqual(stairs.stations.filter((s) => s.kind === 'ramparts').map((s) => [s.id, s.y]), [['a', 0], ['b', 1]])
assert.equal(withStairs(stairs, []).stations.length, starter.stations.length)

// --- a giant city: the War Gate is the outermost, one of each station
const giant = planFromBlueprint(sampleGiantCity('tide'))
near(giant.warGate.z, 150)
assert.equal(giant.stations.find((s) => s.kind === 'war-gate')!.z, 146)
assert.equal(giant.stations.find((s) => s.kind === 'war-room')!.id, 'war-hall')
assert.equal(new Set(giant.stations.map((s) => s.kind)).size, giant.stations.length)
assert.ok(giant.stations.length <= MOST_WAYPOINTS)

// --- the walkable hub: a round city, its gate where the site says, the foot of the stairs and not their head
const site: HubSiteLike = {
  faction: 'flame', floorY: 5, center: { x: 100, z: -50 },
  solids: [
    { kind: 'poly', points: [[110, -50], [116, -50], [116, -44], [110, -44]], height: 5.5 },
    { kind: 'poly', points: [[90, -50], [91, -50], [91, -49], [90, -49]], height: 6 },
    { kind: 'poly', points: [[142, -53], [146, -53], [146, -47], [142, -47]], height: 15 },
    { kind: 'circle', height: 9 },
  ],
  spots: [
    { key: 'war-gate', station: 'war-gate', x: 136.6, y: 0, z: -50 },
    { key: 'ramparts-top', station: 'ramparts', x: 100, y: 15, z: -6 },
    { key: 'ramparts-foot', station: 'ramparts', x: 100, y: 0, z: -39 },
  ],
  gate: { x: 144, z: -50, yaw: Math.PI / 2 },
}
for (const s of [site, { ...site, gate: null }]) {
  const hub = planFromHubSite(s)
  near(hub.warGate.x, 144)
  near(hub.warGate.z, -50)
  assert.equal(hub.blocks.length, 1)
  assert.deepEqual(hub.stations.map((q) => [q.id, q.y]), [['war-gate', 5], ['ramparts-foot', 5]])
  // the ring is closed but for the gate
  hub.walls.forEach((w, i) => i && near(Math.hypot(w.from.x - hub.walls[i - 1].to.x, w.from.z - hub.walls[i - 1].to.z), 0))
  const [a, b] = [hub.walls[0].from, hub.walls[hub.walls.length - 1].to]
  near(Math.hypot(a.x - b.x, a.z - b.z), 10, 0.01)
}

// --- a turned, moved plan: the page and the scene agree on where things are
{
  const o = { x: 12, y: 3, z: -7, yaw: 0.9 }
  const g = new THREE.Group()
  g.position.set(o.x, o.y, o.z)
  g.rotation.y = o.yaw
  g.updateMatrixWorld()
  const w = g.localToWorld(new THREE.Vector3(5, 0, 8))
  const p = toPlan(o, w.x, w.z)
  near(p.x, 5)
  near(p.z, 8)
  // and a yaw in the world is that yaw less the turn
  const d = new THREE.Vector3(Math.sin(0.4), 0, Math.cos(0.4)).applyQuaternion(g.quaternion)
  near(Math.atan2(d.x, d.z), 0.4 + o.yaw)
}

// --- the map's size and reach
assert.equal(mapRange(43), 43 * MAP.share)
assert.equal(mapRange(150), MAP.far)
assert.equal(mapSize(844, 390, true), MAP.phone)
assert.equal(mapSize(1280, 800, false), MAP.size)
assert.equal(mapSize(320, 568, true), MAP.tiny)

// --- waves
const waves = groupWaves([{ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 1, z: 3 }, { x: 60, z: 0 }])
assert.deepEqual(waves.map((w) => [w.x, w.z, w.count]), [[1, 1, 3], [60, 0, 1]])
assert.deepEqual(groupWaves([]), [])
const many = Array.from({ length: 40 }, (_, i) => ({ x: 40 - i, z: 0 }))
assert.equal(nearestWaves(many, 0, 0).length, MAP.pings)
assert.equal(nearestWaves(many, 0, 0)[0].x, 1)
assert.equal(many[0].x, 40)

// --- the compass: right on the strip is right in the picture and right on the map
for (const cam of [0, 1, -2.5, 3.1]) {
  const right = cam - 0.4
  assert.ok(onStrip(cam, right).at > 0)
  assert.ok(worldToRadar(0, 0, cam, Math.sin(right) * 10, Math.cos(right) * 10, 20, 50, true).sx > 0)
  near(onStrip(cam, cam).at, 0)
  assert.deepEqual(onStrip(cam, cam + Math.PI * 0.9), { at: -1, off: true })
  near(turnTo(cam, cam - COMPASS.half), COMPASS.half)
}
near(bearing({ x: 0, z: 0 }, { x: 5, z: 0 }), Math.PI / 2)
const gate = { x: 0, z: 40 }
assert.deepEqual(headingFor({ x: 0, z: 0 }, gate, null), { x: 0, z: 40, breach: false, distance: 40 })
assert.equal(headingFor({ x: 0, z: 0 }, gate, { waves: [{ x: 1, z: 1 }], breaches: [] }).breach, false)
assert.deepEqual(headingFor({ x: 0, z: 0 }, gate, { waves: [], breaches: [{ x: 30, z: 0 }, { x: -20, z: 0 }] }), { x: -20, z: 0, breach: true, distance: 20 })

// --- the markers: gone before a station's prompt shows, never a jump, held in size
assert.equal(waypointAlpha(0), 0)
assert.equal(waypointAlpha(4.5), 0)
assert.equal(waypointAlpha(WAYPOINT.whole), 1)
near(waypointAlpha(500), WAYPOINT.faint)
for (let d = 0; d < 130; d += 0.1) {
  assert.ok(Math.abs(waypointAlpha(d + 0.1) - waypointAlpha(d)) < 0.03)
  assert.ok(waypointSize(d + 0.1) >= waypointSize(d) && waypointSize(d) <= WAYPOINT.most)
}

console.log('city-minimap-waypoints: ok')
