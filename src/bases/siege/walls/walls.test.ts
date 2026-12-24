import assert from 'node:assert/strict'
import { BEATS } from '../../../game/affinity.ts'
import { FACTION_IDS, toElement, type FactionId } from '../../core/index.ts'
import {
  SIEGE_DAMAGE, SIEGE_STATUS, WALLS, WEAK_TO, entersStage2, hitWall, insideWalls, makeSiegeWalls, nearestOpening,
  siegeMultiplier, standingPartAt, stepWalls, wallBlocks, wallPart, wallsShare,
  type SiegeWalls, type WallPart,
} from './index.ts'

const near = (a: number, b: number, msg?: string) => assert.ok(Math.abs(a - b) < 1e-6, msg ?? `${a} is not ${b}`)
const part = (w: SiegeWalls, id: string): WallPart => {
  const p = wallPart(w, id)
  if (!p) throw new Error(`no part ${id}`)
  return p
}
const BODY = 0.5

/** Whether a body gets from outside to inside, on a half-metre grid. */
function wayIn(w: SiegeWalls): boolean {
  const step = 0.5
  const n = 100
  const seen = new Set<number>()
  const queue = [[-n, -n]]
  seen.add(-n * 1000 - n)
  for (let q = 0; q < queue.length; q++) {
    const [i, j] = queue[q]
    if (insideWalls(i * step, j * step)) return true
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di
      const b = j + dj
      if (Math.abs(a) > n || Math.abs(b) > n || seen.has(a * 1000 + b)) continue
      seen.add(a * 1000 + b)
      if (!wallBlocks(w, a * step, b * step, BODY)) queue.push([a, b])
    }
  }
  return false
}

// A fresh ring: one gate, every part whole, sealed all round.
{
  const w = makeSiegeWalls('stone')
  assert.equal(w.parts.length, 1 + 2 * WALLS.parts.front + 2 * WALLS.parts.side + WALLS.parts.back)
  assert.equal(new Set(w.parts.map((p) => p.id)).size, w.parts.length)
  assert.deepEqual(w.parts.filter((p) => p.kind === 'gate').map((p) => p.id), ['war-gate'])
  assert.ok(w.parts.every((p) => p.state === 'intact' && p.hp === p.maxHp))
  assert.equal(part(w, 'war-gate').maxHp, WALLS.hp * WALLS.gateHp)
  assert.equal(w.stage, 1)
  assert.equal(wallsShare(w), 1)
  assert.equal(nearestOpening(w, 0, 60), null)
  assert.ok(!entersStage2(w, 0, 0), 'inside, but nothing has fallen')
  assert.ok(!wayIn(w), 'no way in while everything stands')
}

// The Outer Walls level's numbers, and nonsense ones.
{
  const w = makeSiegeWalls('gale', { hp: 8871, breachResistance: 0.5 })
  assert.equal(part(w, 'back-1').maxHp, 8871)
  near(hitWall(w, 'back-1', 100).dealt, 50)
  for (const hp of [NaN, -5, 0, Infinity]) assert.equal(part(makeSiegeWalls('gale', { hp }), 'back-1').maxHp, WALLS.hp)
  assert.equal(hitWall(makeSiegeWalls('gale', { breachResistance: 3 }), 'back-1', 100).dealt, 0)
}

// Any one part falling, wall or gate, opens Stage 2 and a way through.
for (const { id } of makeSiegeWalls('stone').parts) {
  const w = makeSiegeWalls('stone')
  const { events, dealt } = hitWall(w, id, 1e6)
  const p = part(w, id)
  near(dealt, p.maxHp, 'no more than it had')
  assert.deepEqual(events.map((e) => e.type), ['state', 'breach', 'stage2'])
  assert.equal(p.state, 'breached')
  assert.equal(p.hp, 0)
  assert.equal(w.stage, 2)
  const o = w.openings[0]
  assert.ok(wayIn(w), `${id}: a way in`)
  // Walked straight through the middle, from 5 m outside to 5 m inside.
  for (let s = 5; s >= -5; s -= 0.25) assert.ok(!wallBlocks(w, o.x + o.outX * s, o.z + o.outZ * s, BODY), `${id}: clear at ${s}`)
  assert.ok(!entersStage2(w, o.x + o.outX * 5, o.z + o.outZ * 5) && entersStage2(w, o.x - o.outX * 5, o.z - o.outZ * 5))
  // Beside the gap the wall still stands.
  const side = o.width / 2 + 0.2
  assert.ok(wallBlocks(w, o.x + o.outZ * side, o.z + o.outX * side, BODY), `${id}: solid beside the gap`)
  assert.ok(id === 'war-gate' ? o.width === WALLS.gateHalf * 2 : o.width >= 5 && o.width <= WALLS.gapMax)
  // A fallen part takes nothing more, and the stage opens once.
  assert.deepEqual(hitWall(w, id, 100, 'flame'), { dealt: 0, events: [] })
  const other = id === 'back-1' ? 'back-2' : 'back-1'
  assert.deepEqual(hitWall(w, other, 1e6).events.map((e) => e.type), ['state', 'breach'])
  assert.equal(w.openings.length, 2)
}

// Damage shows as cracks, from the mark on.
{
  const w = makeSiegeWalls('stone')
  assert.deepEqual(hitWall(w, 'left-1', 799).events, [])
  assert.deepEqual(hitWall(w, 'left-1', 1).events, [{ type: 'state', id: 'left-1', from: 'intact', to: 'cracked' }])
  assert.ok(wallsShare(w) < 1)
  for (const bad of [NaN, -50, Infinity]) assert.equal(hitWall(w, 'left-1', bad).dealt, 0)
  assert.equal(hitWall(w, 'no-such-part', 50).dealt, 0)
  assert.equal(part(w, 'left-1').hp, 1200)
}

// Elements: the game's own circle, the same average for every faction, and the two materials.
for (const f of FACTION_IDS) {
  assert.equal(BEATS[toElement(WEAK_TO[f])], toElement(f))
  const w = makeSiegeWalls(f)
  const wall = part(w, 'back-1')
  const gate = part(w, 'war-gate')
  const plain = (e: FactionId) => siegeMultiplier(w, e === 'stone' ? gate : wall, e)
  near(FACTION_IDS.reduce((s, e) => s + plain(e), 0), 4, `${f}: averages 1`)
  assert.equal(plain(WEAK_TO[f]), SIEGE_DAMAGE.weak)
  assert.equal(plain(f), SIEGE_DAMAGE.own)
  assert.equal(siegeMultiplier(w, wall, null), 1)
  near(siegeMultiplier(w, gate, 'flame') / siegeMultiplier(w, wall, 'flame'), SIEGE_DAMAGE.flameOnGate)
  near(siegeMultiplier(w, wall, 'stone') / siegeMultiplier(w, gate, 'stone'), SIEGE_DAMAGE.stoneOnWall)
}

// Fire: burns on after the hit, the same at any frame rate, then goes out; it can bring a part down by itself.
{
  const burnt = [1 / 120, 1 / 30, 0.7, 60].map((dt) => {
    const w = makeSiegeWalls('gale')
    hitWall(w, 'war-gate', 100, 'flame')
    const p = part(w, 'war-gate')
    assert.equal(p.state, 'burning')
    const before = p.hp
    for (let t = 0; t < 6; t += dt) stepWalls(w, dt)
    assert.equal(p.state, 'intact')
    return before - p.hp
  })
  const want = 3000 * SIEGE_STATUS.burn.gate * SIEGE_STATUS.burnTime * SIEGE_DAMAGE.weak * SIEGE_DAMAGE.flameOnGate
  for (const b of burnt) near(b, want)

  const w = makeSiegeWalls('gale')
  hitWall(w, 'war-gate', 2990 / (SIEGE_DAMAGE.weak * SIEGE_DAMAGE.flameOnGate), 'flame')
  assert.equal(w.stage, 1)
  assert.deepEqual(stepWalls(w, 1).map((e) => e.type), ['state', 'breach', 'stage2'])
  assert.deepEqual(stepWalls(w, 1), [])

  const scratch = makeSiegeWalls('gale')
  hitWall(scratch, 'back-1', 1, 'flame')
  assert.equal(part(scratch, 'back-1').state, 'intact', 'a spark sets nothing alight')
}

// Frost: brittle to plain weapons and Stone while it lasts, then melts.
{
  const w = makeSiegeWalls('stone')
  hitWall(w, 'back-1', 100, 'tide')
  const p = part(w, 'back-1')
  assert.equal(p.state, 'frozen')
  assert.equal(siegeMultiplier(w, p, null), SIEGE_DAMAGE.brittle)
  near(siegeMultiplier(w, p, 'stone'), SIEGE_DAMAGE.own * SIEGE_DAMAGE.stoneOnWall * SIEGE_DAMAGE.brittle)
  assert.equal(siegeMultiplier(w, p, 'gale'), SIEGE_DAMAGE.weak)
  assert.deepEqual(stepWalls(w, SIEGE_STATUS.freezeTime), [{ type: 'state', id: 'back-1', from: 'frozen', to: 'intact' }])
}

// Fire and frost undo each other, wind feeds a fire, and nobody's walls take their own element's status.
{
  const w = makeSiegeWalls('stone')
  const p = part(w, 'back-1')
  const look = (e: FactionId) => {
    hitWall(w, 'back-1', 50, e)
    return p.state
  }
  assert.deepEqual([look('flame'), look('tide'), look('tide'), look('flame'), look('flame')], ['burning', 'intact', 'frozen', 'intact', 'burning'])
  stepWalls(w, 4)
  look('gale')
  assert.equal(p.burnLeft, SIEGE_STATUS.burnTime)
  for (const [f, id] of [['flame', 'war-gate'], ['tide', 'back-1']] as const) {
    const own = makeSiegeWalls(f)
    hitWall(own, id, 100, f)
    assert.equal(part(own, id).state, 'intact')
  }
}

// What a blow lands on: the nearest standing part in reach, never a fallen one.
{
  const w = makeSiegeWalls('tide')
  assert.equal(standingPartAt(w, 0, 45, 3)?.id, 'war-gate')
  assert.equal(standingPartAt(w, -20, 44, 3)?.id, 'front-left-2')
  assert.equal(standingPartAt(w, 0, 50, 3), null)
  hitWall(w, 'war-gate', 1e6)
  assert.equal(standingPartAt(w, 0, 45, 3), null)
  hitWall(w, 'back-3', 1e6)
  assert.equal(nearestOpening(w, 0, 60)?.id, 'war-gate')
  assert.equal(nearestOpening(w, 0, -60)?.id, 'back-3')
}

console.log('siege walls: ok')
