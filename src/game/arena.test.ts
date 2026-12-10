import assert from 'node:assert/strict'
import { ARENA, arenaGates, arenaParts, arenaSpawn, inArena, ruinSpot } from './arena.ts'
import { RUINED_PLAIN } from './map-defs.ts'
import { useMap } from './maps.ts'
import { RUINS, pieceColliders } from './ruins.ts'

const a = RUINED_PLAIN.arena as { half: number; gate: number }
assert.ok(a, 'the Ruined Plain is an arena')

// four entrances, one in the middle of each wall, facing out
const gates = arenaGates(a)
assert.equal(gates.length, 4)
for (const g of gates) {
  assert.equal(Math.max(Math.abs(g.x), Math.abs(g.z)), a.half)
  assert.equal(Math.hypot(g.ox, g.oz), 1)
  assert.ok(g.x * g.ox + g.z * g.oz > 0, 'the way out points away from the centre')
}

// the horde steps out outside the walls, before an entrance, in turn
for (let i = 0; i < 8; i++) {
  const p = arenaSpawn(a, i, 0.5)
  assert.ok(!inArena(a, p.x, p.z), 'spawn outside the walls')
  const g = gates[i % 4]
  assert.ok(Math.hypot(p.x - g.x, p.z - g.z) <= ARENA.campOut + a.gate, 'before its entrance')
}
assert.ok(inArena(a, 0, 0) && inArena(a, a.half - 3, 0) && !inArena(a, a.half + 3, 0))

// seeded
const r = (seed: number) => {
  let s = seed
  return () => ((s = (s * 16807) % 2147483647) / 2147483647)
}
assert.deepEqual(arenaParts(a, r(5)), arenaParts(a, r(5)))

// the walls are closed all the way round except at the four entrances: walk the wall line and look for a gap
const circles = arenaParts(a, r(9)).flatMap((p) => pieceColliders(p.pieces))
const blocked = (x: number, z: number) => circles.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + 0.45)
let gaps = 0
let open = false
for (let t = -a.half; t <= a.half; t += 0.25) {
  for (const [x, z] of [[t, a.half], [a.half, t], [t, -a.half], [-a.half, t]] as [number, number][]) {
    const free = !blocked(x, z)
    const atGate = gates.some((g) => Math.hypot(g.x - x, g.z - z) < a.gate / 2 + 0.01)
    if (free) assert.ok(atGate, `a gap in the wall at ${x.toFixed(1)}, ${z.toFixed(1)}`)
  }
}
// and each entrance is open in its middle, wide enough for a crowd
for (const g of gates) {
  for (let s = -a.gate / 2 + 1.5; s <= a.gate / 2 - 1.5; s += 0.5) {
    const x = g.x - g.oz * s
    const z = g.z + g.ox * s
    if (!blocked(x, z)) {
      if (!open) gaps++
      open = true
    } else open = false
    assert.ok(!blocked(x, z), `entrance blocked at ${x}, ${z}`)
  }
  open = false
}
assert.equal(gaps, 4)

// houses: never on the lanes, the walls or the Heartstone's ground; few in the middle
assert.equal(ruinSpot(a, 0, 40, 5, 0), false, 'north lane')
assert.equal(ruinSpot(a, 40, 0, 5, 0), false, 'east lane')
assert.equal(ruinSpot(a, 10, 10, 4, 0), false, 'the Heartstone ground')
assert.equal(ruinSpot(a, 40, a.half - 2, 3, 0), false, 'on the wall')
assert.equal(ruinSpot(a, 70, 70, 5, 0.99), true, 'along the walls')
assert.equal(ruinSpot(a, 30, 30, 4, 0.99), false, 'the open middle, mostly')
assert.equal(ruinSpot(a, 30, 30, 4, 0.01), true, 'a few in the middle')

useMap('ruined-plain')
const houses = RUINS.filter((s) => s.kind !== 'arena')
const inner = houses.filter((s) => inArena(a, s.x, s.z))
const middle = inner.filter((s) => Math.max(Math.abs(s.x), Math.abs(s.z)) < a.half * ARENA.ringFrom)
assert.ok(inner.length >= 15, `only ${inner.length} ruins inside`)
assert.ok(middle.length <= inner.length * 0.3, `${middle.length} of ${inner.length} in the middle`)
for (const s of houses) assert.ok(Math.hypot(s.x, s.z) >= ARENA.heartClear, 'the Heartstone ground is open')
useMap('bastions')
console.log('arena tests passed')
