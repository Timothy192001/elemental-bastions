import assert from 'node:assert/strict'
import { FIELD_LIMIT, LAYOUTS, ORDER, STAT } from './elements.ts'
import {
  CITY,
  angleDiff,
  cityColliders,
  cityLots,
  doorBetween,
  doorOpen,
  gateHouses,
  gateSpot,
  hugSpots,
  landmarks,
  lotCollider,
  palaceSpot,
  routeTo,
  wallColliders,
  type CitySpot,
} from './base-plan.ts'
import { CONQUEST_POSTS } from './conquest.ts'
import { HAZARDS, ridgeColliders } from './terrain.ts'

const body = STAT.playerRadius
const R = CITY.wallR

for (const id of ORDER) {
  const lay = LAYOUTS[id]
  const yaw = lay.yaw
  const fx = Math.sin(yaw)
  const fz = Math.cos(yaw)
  const rx = Math.cos(yaw)
  const rz = -Math.sin(yaw)

  // The city is about four times the old 11 m ring and fits on the field.
  assert.ok(R >= 40 && R <= 55, 'city wall radius is 4-5x the old base')
  assert.ok(Math.abs(lay.x) + R + CITY.wallColR < FIELD_LIMIT && Math.abs(lay.z) + R + CITY.wallColR < FIELD_LIMIT, `${id} city on the field`)

  // The wall has no gap a fighter could slip through, except the gate.
  const walls = wallColliders(yaw)
  const blocked = (x: number, z: number, extra: Circle[] = []) => [...walls, ...extra].some((c) => Math.hypot(x - c.x, z - c.z) < c.r + body * 0.9)
  type Circle = { x: number; z: number; r: number }
  for (let k = 0; k < 720; k++) {
    const a = (k / 720) * Math.PI * 2
    const x = Math.sin(a) * R
    const z = Math.cos(a) * R
    const lat = x * rx + z * rz
    const inGate = Math.abs(lat) < CITY.gateHalf && x * fx + z * fz > 0
    if (inGate && Math.abs(lat) < CITY.gateHalf - 0.8) {
      assert.ok(!blocked(x, z), `${id} gate opening is open at lat ${lat.toFixed(1)}`)
      assert.ok(blocked(x, z, gateSpot(yaw).shut), `${id} the shut door fills the opening at lat ${lat.toFixed(1)}`)
    } else if (!inGate) {
      assert.ok(blocked(x, z), `${id} wall closed at angle ${a.toFixed(2)}`)
    }
  }
  assert.equal(gateHouses(yaw).length, 2)

  // Routing: from anywhere outside to the core, the path goes in through the gate (and back out).
  const city: CitySpot = { x: 0, z: 0, yaw }
  const walk = (sx: number, sz: number, tx: number, tz: number): { x: number; z: number; ok: boolean } => {
    let x = sx
    let z = sz
    for (let i = 0; i < 600; i++) {
      const w = routeTo(x, z, tx, tz, [city])
      const d = Math.hypot(w.x - x, w.z - z)
      if (Math.hypot(tx - x, tz - z) < 1) return { x, z, ok: true }
      const nx = x + ((w.x - x) / Math.max(d, 1e-6)) * Math.min(0.5, d)
      const nz = z + ((w.z - z) / Math.max(d, 1e-6)) * Math.min(0.5, d)
      const r0 = Math.hypot(x, z)
      const r1 = Math.hypot(nx, nz)
      if ((r0 - R) * (r1 - R) <= 0) {
        // crossing the wall line: only through the gateway
        const lat = nx * rx + nz * rz
        assert.ok(Math.abs(lat) < CITY.gateHalf - 0.5 && nx * fx + nz * fz > 0, `${id} crosses the wall only at the gate (lat ${lat.toFixed(1)})`)
      }
      x = nx
      z = nz
    }
    return { x, z, ok: false }
  }
  for (let k = 0; k < 16; k++) {
    const a = yaw + (k / 16) * Math.PI * 2
    const sx = Math.sin(a) * (R + 14)
    const sz = Math.cos(a) * (R + 14)
    assert.ok(walk(sx, sz, 0, 0).ok, `${id} reaches the core from angle ${k}`)
    assert.ok(walk(fx * 20 + rx * 8, fz * 20 + rz * 8, sx, sz).ok, `${id} leaves the city to angle ${k}`)
  }
  assert.ok(doorBetween(fx * 70, fz * 70, 0, 0, [city]) === 0, 'a door stands between outside and the core')
  assert.ok(doorBetween(fx * 20, fz * 20, 0, 0, [city]) === -1, 'no door between two places inside')
  assert.ok(doorOpen(4, 30) && !doorOpen(4, 3) && !doorOpen(20, 30), 'the door opens for allies, shuts on a foe')

  // House lots: plenty of them, inside the wall with a lane behind, off the avenue, cross street,
  // plaza, palace and landmarks, and not on top of each other.
  const lots = cityLots(id, yaw)
  assert.ok(lots.length >= 30, `${id} has a city's worth of houses (${lots.length})`)
  const keep = [...palaceSpot(yaw).colliders, ...landmarks(id, yaw).flatMap((l) => l.colliders)]
  lots.forEach((l, i) => {
    const c = lotCollider(l)
    const r = Math.hypot(l.x, l.z)
    const along = l.x * fx + l.z * fz
    const lat = l.x * rx + l.z * rz
    assert.ok(r + l.d / 2 < R - CITY.wallColR - 1.4, `${id} lot ${i} leaves a lane inside the wall`)
    assert.ok(r - l.d / 2 > CITY.plazaR, `${id} lot ${i} off the plaza`)
    assert.ok(!(along > 0 && Math.abs(lat) < CITY.avenueHalf + 0.5), `${id} lot ${i} off the avenue`)
    for (const k of keep) assert.ok(Math.hypot(l.x - k.x, l.z - k.z) > k.r + c.r * 0.8, `${id} lot ${i} off the palace / landmarks`)
    for (let j = i + 1; j < lots.length; j++) assert.ok(Math.hypot(l.x - lots[j].x, l.z - lots[j].z) > (c.r + lotCollider(lots[j]).r) * 0.85, `${id} lots ${i}, ${j} apart`)
  })

  // Spawn: inside on the avenue, clear of every collider. Gate towers: outside, either side of the way in.
  const cols = cityColliders(id, yaw)
  const spawn = { x: lay.spawn.x - lay.x, z: lay.spawn.z - lay.z }
  assert.ok(Math.hypot(spawn.x, spawn.z) < R - 8, `${id} spawns inside the city`)
  for (const c of cols) assert.ok(Math.hypot(spawn.x - c.x, spawn.z - c.z) > c.r + 2, `${id} spawn clear`)
  assert.equal(lay.towers.length, 2)
  assert.deepEqual(lay.towers[0], lay.tower)
  for (const t of lay.towers) {
    const p = { x: t.x - lay.x, z: t.z - lay.z }
    assert.ok(Math.hypot(p.x, p.z) > R + CITY.wallColR + 1, `${id} gate tower outside the wall`)
    assert.ok(Math.abs(p.x * rx + p.z * rz) > CITY.gateHalf + 1, `${id} gate tower leaves the way in open`)
  }
  // a straight line runs from the spawn out through the gate with nothing in the way
  for (let s = CITY.spawnR; s < R + 8; s += 0.5) {
    for (const c of cols) assert.ok(Math.hypot(fx * s - c.x, fz * s - c.z) > c.r + body, `${id} avenue clear at ${s}`)
  }

  // Props along the inside of the wall stay off the gate and out of the houses.
  for (const h of hugSpots(yaw)) {
    assert.ok(Math.abs(angleDiff(h.a, yaw)) > 0.2, `${id} hug spot off the gate`)
    for (const l of lots) assert.ok(Math.hypot(h.x - l.x, h.z - l.z) > Math.min(l.w, l.d) / 2, `${id} hug spot not inside a house`)
  }

  // Conquest's doorstep post stands outside the wall (and the moat).
  const door = CONQUEST_POSTS.find((p) => p.home === id)!
  assert.ok(Math.hypot(door.x - lay.x, door.z - lay.z) > R + 15, `${id} doorstep post outside the city`)

  // Lava / ice pools and ridges stay out of the city and off its wall.
  for (const h of HAZARDS) assert.ok(Math.hypot(h.x - lay.x, h.z - lay.z) > R + CITY.wallColR + h.r + 4, `${id} hazard outside the walls`)
  for (const c of ridgeColliders()) assert.ok(Math.hypot(c.x - lay.x, c.z - lay.z) > R + CITY.wallColR + c.r + 4, `${id} ridge outside the walls`)
}
console.log('base plan tests ok')
