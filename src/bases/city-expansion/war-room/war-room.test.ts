// The War Room without a page or a graphics card: its rules, the crests, the city model, where one can walk, what it
// costs to draw, and that nothing is left behind.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import { troopCounts } from '../../army/roster/index.ts'
import { starterBaseLayout } from '../../layout/index.ts'
import { LEAGUES } from '../../matchmaking/rating/index.ts'
import { buildShapes, moveCircle, pushOut } from '../../walker/index.ts'
import { CRESTS, crestDistance, pathLines } from './crest.ts'
import { groundAt, landHeight } from './city.ts'
import { TROPHY_ZONE, WAR_TABLE_ZONE, placed } from './layout.ts'
import { WarRoomMaterials, picturesHeld } from './materials.ts'
import { matchupText } from './rules.ts'
import {
  TacticalTable, armyReport, cityFromLayout, createWarRoom, defenseReport, matchup, newStatus, spotOfZone, trophyReport, updateTacticalTable,
  warRoomColliders, warRoomLayout, warRoomPoints, type WarRoomStatus,
} from './index.ts'

const BODY = 0.4
const status = (o: Partial<WarRoomStatus> = {}): WarRoomStatus => ({ ...newStatus(), ...o })

// ---- rules ----
const troops = troopCounts([{ role: 'vanguard', tier: 1, count: 10 }, { role: 'breacher', tier: 3, count: 2 }])
const army = armyReport(status({ troops, capacity: 24 }))
assert.equal(army.power, 10 * 10 + 2 * 22)
assert.equal(army.soldiers, 12)
assert.equal(army.filled, 0.5)
assert.equal(armyReport(status({ capacity: 0 })).filled, 0)
assert.equal(armyReport(status({ troops, capacity: 5 })).filled, 1, 'never more than full')
assert.equal(armyReport(status({ capacity: NaN })).capacity, 0)

const whole = defenseReport(status({ troops, capacity: 12, defense: { walls: 1, turretsReady: 4, turretsTotal: 4 } }))
assert.equal(whole.score, 100)
assert.equal(whole.advice, null)
const hurt = defenseReport(status({ troops, capacity: 12, defense: { walls: 0.2, turretsReady: 4, turretsTotal: 4 } }))
assert.ok(hurt.score < whole.score)
assert.equal(hurt.ready.title, 'Walls need repair')
assert.match(hurt.advice ?? '', /walls/)
const bare = defenseReport(status({ troops, capacity: 12, defense: { walls: 1, turretsReady: 3, turretsTotal: 0 } }))
assert.equal(bare.turretsReady, 0, 'no more ready than built')
assert.match(bare.advice ?? '', /Build turrets/)
assert.match(defenseReport(status({ defense: { walls: 1, turretsReady: 1, turretsTotal: 1 } })).advice ?? '', /Train/)
assert.equal(defenseReport(status({ defense: { walls: NaN, turretsReady: -3, turretsTotal: NaN } })).score, 0)

assert.deepEqual(matchup('stone', 'gale'), { lead: { stat: 'defense', by: 50 }, trail: { stat: 'agility', by: 50 } })
assert.deepEqual(matchup('tide', 'tide'), { lead: null, trail: null })
for (const a of FACTION_IDS) for (const b of FACTION_IDS) {
  const [ab, ba] = [matchup(a, b), matchup(b, a)]
  assert.equal(ab.lead?.by, ba.trail?.by, `${a} and ${b} see the same gap`)
  assert.ok(matchupText(a, b).length > 20)
}

assert.equal(trophyReport(0).places.filter((p) => p.earned).length, 1)
const gold = trophyReport(1000)
assert.equal(gold.league.id, 'gold')
assert.equal(gold.toNext, 300)
assert.equal(gold.progress, 0.4)
assert.equal(gold.places.filter((p) => p.current).length, 1)
const top = trophyReport(9999)
assert.equal(top.next, null)
assert.ok(top.places.every((p) => p.earned) && top.progress === 1)

// ---- the crests ----
assert.deepEqual(pathLines('M1 2h3v4l-1 1Z'), [{ points: [[1, 2], [4, 2], [4, 6], [3, 7]], closed: true }])
// (the marks are drawn with quadratic curves too, and a T goes on from the Q before it)
const wave = pathLines('M0 0Q2 4 4 0t4 0')[0].points
assert.ok(Math.abs(Math.max(...wave.map((p) => p[1])) - 2) < 0.1 && Math.abs(Math.min(...wave.map((p) => p[1])) + 2) < 0.1)
assert.deepEqual(wave[wave.length - 1], [8, 0])
for (const f of FACTION_IDS) {
  assert.ok(CRESTS[f].length >= 2, f)
  for (const l of CRESTS[f]) for (const [x, y] of l.points) assert.ok(Math.abs(x) < 1.1 && Math.abs(y) < 1.1, `${f} stays on its cloth`)
  assert.ok(crestDistance(f, ...CRESTS[f][0].points[0]) < 1e-9)
  assert.ok(crestDistance(f, 3, 3) > 1)
}

// ---- the city on the table ----
for (const f of FACTION_IDS) for (const seed of [1, 2, 9]) {
  const layout = starterBaseLayout(f, seed), c = cityFromLayout(layout, 6)
  assert.deepEqual(cityFromLayout(layout, 6), c)
  assert.equal(new Set(c.pieces.map((p) => p.id)).size, c.pieces.length)
  const count = (kind: string): number => c.pieces.filter((p) => p.kind === kind).length
  assert.deepEqual([count('keep'), count('gate'), count('house'), count('stall'), count('turret'), count('ring')], [1, 1, 1, 3, 6, 1])
  assert.equal(count('wall'), layout.walls.segments.length)
  for (const p of c.pieces) {
    assert.ok(Math.abs(p.x) + p.w / 2 < c.half && Math.abs(p.z) + p.d / 2 < c.half, `${p.id} is on the table`)
    assert.ok(p.w > 0 && p.d > 0 && p.h > 0)
  }
  // turrets stand on the walls and leave the gate free
  for (const t of c.pieces.filter((p) => p.kind === 'turret')) {
    assert.ok(c.pieces.some((w) => w.kind === 'wall' && Math.abs(t.x - w.x) <= w.w / 2 && Math.abs(t.z - w.z) <= w.d / 2), `${t.id} is on a wall`)
  }
  assert.equal(landHeight(c, f, seed, 0, 0), 0)
  assert.equal(landHeight(c, f, seed, c.half, 10), 0, 'flat where the rim holds it')
  assert.equal(groundAt(c, 0, 20).road, 1)
}
assert.equal(cityFromLayout(starterBaseLayout('stone', 1), NaN).pieces.filter((p) => p.kind === 'turret').length, 0)

// ---- the court ----
for (const f of FACTION_IDS) for (let seed = 0; seed < 12; seed++) {
  const l = warRoomLayout(f, seed)
  assert.deepEqual(warRoomLayout(f, seed), l)
  assert.equal(l.pedestals.length, LEAGUES.length)
  assert.deepEqual([...l.showcases.map((s) => s.faction)].sort(), [...FACTION_IDS].sort())
  assert.equal(l.showcases[0].faction, f)
  const at = seed % 2 ? { x: 140, z: -60, yaw: 2.2 } : { x: 0, z: 0, yaw: 0 }
  const shapes = buildShapes(warRoomColliders(l, at))
  const start = placed(at, l.entrance.x, l.entrance.z)
  assert.ok(pushOut(shapes, start.x, start.z, BODY).free)
  const been = flood(shapes, start.x, start.z)
  const points = warRoomPoints(l, at)
  for (const p of points) {
    assert.ok(been.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < (p.range ?? 2.6) - 0.3), `${f} ${seed}: ${p.zoneId} cannot be reached`)
    assert.ok(spotOfZone(p.zoneId))
  }
  // no two prompts want the same ground
  points.forEach((a, i) => points.slice(i + 1).forEach((b) => assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 2.5)))
}
assert.ok(new Set(Array.from({ length: 12 }, (_, s) => JSON.stringify({ ...warRoomLayout('tide', s), seed: 0 }))).size > 8, 'seeds differ')
assert.deepEqual(spotOfZone(WAR_TABLE_ZONE), { tab: 'overview' })
assert.deepEqual(spotOfZone(TROPHY_ZONE), { tab: 'trophies' })
assert.deepEqual(spotOfZone('war-faction-gale'), { tab: 'factions', faction: 'gale' })
assert.equal(spotOfZone('war-gate'), null)

/** Everywhere a walker gets to from (x, z), half a metre at a time. */
function flood(shapes: ReturnType<typeof buildShapes>, x0: number, z0: number): { x: number; z: number }[] {
  const seen = new Map<string, { x: number; z: number }>()
  const next = [{ x: x0, z: z0 }]
  while (next.length) {
    const p = next.pop()!
    const key = `${Math.round((p.x - x0) * 2)},${Math.round((p.z - z0) * 2)}`
    if (seen.has(key) || Math.hypot(p.x - x0, p.z - z0) > 20) continue
    seen.set(key, p)
    for (const [dx, dz] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) {
      const q = moveCircle(shapes, p.x, p.z, dx, dz, BODY)
      if (Math.hypot(q.x - p.x - dx, q.z - p.z - dz) < 0.02) next.push(q)
    }
  }
  return [...seen.values()]
}

// ---- the scene, in a phone's detail ----
const sound = (o: THREE.Object3D): void => o.traverse((m) => {
  if (!(m instanceof THREE.Mesh)) return
  for (const name of ['position', 'normal', 'uv', 'color', 'aLamp']) {
    const a = (m.geometry as THREE.BufferGeometry).getAttribute(name)
    if (a) for (let i = 0; i < a.array.length; i++) if (!Number.isFinite(a.array[i])) throw new Error(`${m.name}: ${name} is not a number`)
  }
})
for (const f of FACTION_IDS) {
  let now = status({ troops: troopCounts([{ role: 'ranged', tier: 1, count: 30 }]), capacity: 40, defense: { walls: 0.5, turretsReady: 2, turretsTotal: 4 }, trophies: 900 })
  const room = createWarRoom({ faction: f, seed: 4, detail: 'low', position: { x: 5, y: 1, z: -7 }, yaw: 1, read: () => now })
  assert.equal(room.ui, null, 'no panel without a page')
  sound(room.group)
  const info = room.info()
  assert.ok(info.meshes <= 30, `${f}: ${info.meshes} meshes`)
  assert.ok(info.triangles < 90000, `${f}: ${info.triangles} triangles`)
  const box = new THREE.Box3().setFromObject(room.group)
  assert.ok(box.max.y < 8 && box.min.y > 0.8, `${f}: stands on its ground`)

  // the cups shine as they are won
  const shine = (): number => {
    const a = (room.group.getObjectByName('trophies') as THREE.Mesh).geometry.getAttribute('color')
    let sum = 0
    for (let i = 0; i < a.count; i++) sum += a.getX(i)
    return sum
  }
  const before = shine()
  now = { ...now, trophies: 5000 }
  room.refresh()
  assert.ok(shine() > before * 1.3, `${f}: more trophies shine`)

  // the table follows army, turrets and city
  const pieces = room.table.instances
  room.setStatus({ ...now, troops: troopCounts() })
  assert.equal(room.table.instances, pieces - 10, 'one piece a three soldiers')
  const other = cityFromLayout(starterBaseLayout(f, 77), 12)
  updateTacticalTable(room, other)
  assert.equal(room.table.city, other)
  const top = (): number => {
    const m = new THREE.Matrix4()
    let y = 0
    room.table.group.traverse((o) => { if (o instanceof THREE.InstancedMesh) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); y = Math.max(y, m.elements[13]) } })
    return y
  }
  room.update(0.02)
  const low = top()
  for (let i = 0; i < 60; i++) room.update(1 / 30)
  assert.ok(top() > low * 2 && top() < 1, 'the pieces come up and stay on the table')
  assert.equal(room.interact('marketplace'), false)
  assert.equal(room.interact(WAR_TABLE_ZONE), true)

  const parent = new THREE.Scene()
  parent.add(room.group)
  room.dispose()
  room.dispose()
  room.update(1)
  room.setStatus(now)
  assert.equal(parent.children.length, 0)
  assert.equal(picturesHeld(), 0, `${f}: every picture was given back`)
}

// two at once share their pictures; a table can stand by itself
const a = createWarRoom({ faction: 'gale', seed: 1, detail: 'low' }), held = picturesHeld()
const b = createWarRoom({ faction: 'gale', seed: 2, detail: 'low' })
assert.equal(picturesHeld(), held)
a.dispose()
assert.equal(picturesHeld(), held)
b.dispose()
const materials = new WarRoomMaterials('tide', true)
const table = new TacticalTable('tide', 3, materials, true)
updateTacticalTable(table, cityFromLayout(starterBaseLayout('tide', 3), 2), status(), false)
assert.ok(table.instances > 100)
table.dispose()
materials.dispose()
assert.equal(picturesHeld(), 0)

// only the game's own four factions are named in here
const fs = (await import('node:fs' as string)) as { readFileSync(path: URL, how: string): string; readdirSync(path: URL): string[] }
const dir = new URL('./', import.meta.url), banned = new RegExp(['ava' + 'tar', 'ben' + 'der', 'ben' + 'ding'].join('|'), 'i')
for (const name of fs.readdirSync(dir).filter((n) => /\.(ts|md)$/.test(n))) assert.ok(!banned.test(fs.readFileSync(new URL(name, dir), 'utf8')), name)

console.log('war room: ok')
