// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/layout/layout.test.ts
import assert from 'node:assert/strict'
import { FACTION_IDS } from '../core/index.ts'
import {
  inPolygon,
  inRect,
  isWalkable,
  octagon,
  polygonsOverlap,
  rectPolygon,
  starterBaseLayout,
  ZONE_IDS,
  zoneOf,
  type BaseLayout,
  type Point,
} from './index.ts'

const SEEDS = 60
/** Metres between grid points. */
const CELL = 1

/** Every grid point that can be walked to from the spawn, as "column,row". */
function flood(l: BaseLayout): Set<string> {
  const start: [number, number] = [Math.round(l.spawn.x / CELL), Math.round(l.spawn.z / CELL)]
  assert.ok(isWalkable(l, start[0] * CELL, start[1] * CELL), 'the spawn is on open ground')
  const seen = new Set([start.join()])
  const queue = [start]
  for (let cell = queue.pop(); cell; cell = queue.pop()) {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const c = cell[0] + dx
      const r = cell[1] + dz
      const key = `${c},${r}`
      if (seen.has(key) || !isWalkable(l, c * CELL, r * CELL)) continue
      seen.add(key)
      queue.push([c, r])
    }
  }
  return seen
}

/** A spot counts as reached when it is open ground and a reached grid point is within one cell of it. */
function reached(l: BaseLayout, seen: Set<string>, p: Point): boolean {
  if (!isWalkable(l, p.x, p.z)) return false
  const cs = [Math.floor(p.x / CELL), Math.ceil(p.x / CELL)]
  const rs = [Math.floor(p.z / CELL), Math.ceil(p.z / CELL)]
  return cs.some((c) => rs.some((r) => seen.has(`${c},${r}`)))
}

// The overlap test itself: apart, touching, crossing, one inside the other, and a corner cut by an octagon.
{
  const sq = (x: number, z: number, h: number): Point[] => rectPolygon({ minX: x - h, maxX: x + h, minZ: z - h, maxZ: z + h })
  assert.equal(polygonsOverlap(sq(0, 0, 1), sq(3, 0, 1)), false)
  assert.equal(polygonsOverlap(sq(0, 0, 1), sq(2, 0, 1)), false)
  assert.equal(polygonsOverlap(sq(0, 0, 1), sq(1.5, 1.5, 1)), true)
  assert.equal(polygonsOverlap(sq(0, 0, 5), sq(0, 0, 1)), true)
  assert.equal(polygonsOverlap(octagon(0, 0, 10), sq(9.5, 9.5, 1)), false)
}

const shapes = new Set<string>()
for (const faction of FACTION_IDS) {
  for (let seed = 0; seed < SEEDS; seed++) {
    const l = starterBaseLayout(faction, seed)
    const at = `${faction} ${seed}`
    assert.deepEqual(starterBaseLayout(faction, seed), l, `${at}: the same every time`)
    shapes.add(JSON.stringify(l.zones))

    assert.deepEqual(l.zones.map((z) => z.id), ZONE_IDS, `${at}: every zone once`)
    for (const z of l.zones) {
      for (const c of z.area) assert.ok(inRect(l.walls.inner, c.x, c.z), `${at}: ${z.id} is inside the walls`)
      for (const w of l.walls.segments) {
        assert.ok(!polygonsOverlap(z.area, w.area), `${at}: ${z.id} is clear of the ${w.id} wall`)
      }
    }
    l.zones.forEach((a, i) => {
      for (const b of l.zones.slice(i + 1)) {
        assert.ok(!polygonsOverlap(a.area, b.area), `${at}: ${a.id} and ${b.id} are apart`)
      }
    })

    for (const s of l.solids) {
      const area = zoneOf(l, s.zone).area
      for (const c of s.area) assert.ok(inPolygon(area, c.x, c.z), `${at}: ${s.id} stands in its zone`)
    }

    const seen = flood(l)
    const spots = [...l.interactions, ...l.npcs]
    assert.equal(new Set(l.interactions.map((p) => p.id)).size, l.interactions.length, `${at}: interaction ids`)
    assert.equal(new Set(l.npcs.map((p) => p.id)).size, l.npcs.length, `${at}: npc ids`)
    for (const p of spots) {
      assert.ok(inPolygon(zoneOf(l, p.zone).area, p.x, p.z), `${at}: ${p.id} is in its zone`)
      assert.ok(reached(l, seen, p), `${at}: ${p.id} can be reached from the spawn`)
    }
    for (const id of ZONE_IDS.filter((z) => z !== 'spawn-plaza')) {
      assert.ok(l.interactions.some((p) => p.zone === id), `${at}: something to use in ${id}`)
    }
    for (const p of l.paths) {
      assert.ok(inPolygon(zoneOf(l, p.to).area, p.end.x, p.end.z), `${at}: ${p.id} ends in ${p.to}`)
    }

    // Doors, counters and dummies: a step and a half along the yaw meets the thing itself.
    for (const p of l.interactions.filter((q) => q.kind === 'door' || q.kind === 'counter' || q.id.startsWith('dummy'))) {
      const x = p.x + Math.sin(p.yaw) * 1.5
      const z = p.z + Math.cos(p.yaw) * 1.5
      assert.ok(l.solids.some((s) => inPolygon(s.area, x, z)), `${at}: ${p.id} faces what it is for`)
    }

    assert.ok(inRect(l.camera, l.spawn.x, l.spawn.z), `${at}: the camera can see the spawn`)
    assert.ok(l.camera.minX > l.walls.inner.minX && l.camera.maxX < l.walls.inner.maxX)
    assert.ok(l.camera.minZ > l.walls.inner.minZ && l.camera.maxZ < l.walls.inner.maxZ)
  }
}
assert.equal(shapes.size, FACTION_IDS.length * SEEDS, 'every faction and seed has its own base')

// The reach check can fail: a wall of crates across the market's street cuts the market off.
{
  const l = starterBaseLayout('stone', 1)
  const m = zoneOf(l, 'marketplace')
  const side = Math.sign(m.centre.x)
  const xs = [side * 17, side * 19]
  const crates = rectPolygon({ minX: Math.min(...xs), maxX: Math.max(...xs), minZ: m.bounds.minZ - 1, maxZ: m.bounds.maxZ + 1 })
  const blocked: BaseLayout = { ...l, solids: [...l.solids, { id: 'crates', zone: 'marketplace', area: crates, height: 2 }] }
  const seen = flood(blocked)
  assert.ok(blocked.interactions.every((p) => reached(blocked, seen, p) === (p.zone !== 'marketplace')))
}

// Outside the walls nobody walks, and the names are each faction's own.
assert.equal(isWalkable(starterBaseLayout('tide', 3), 0, 60), false)
assert.equal(new Set(FACTION_IDS.map((f) => starterBaseLayout(f, 0).theme.baseName)).size, 4)

console.log('starter base layout: ok')
