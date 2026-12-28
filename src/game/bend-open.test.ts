import assert from 'node:assert/strict'
import { OPEN, bodyPace, nextElement, openPace, pickMark, stepClear, stopsAt, turnStance, type Mark } from './bend-open.ts'
import { FIGHT } from './bending-fight.ts'
import { BEND_KITS, BEND_MOVES, defaultPlan, familyMoves, stancesOf, type BendKitId } from './bending-moves.ts'
import { castMark, isCover, newBendWorld, stepBendWorld, type BendBody } from './bending-world.ts'

function at(id: number, x: number, z: number, more: Partial<Mark> = {}): Mark {
  return { id, x, z, r: 0.5, ...more }
}

// ---- whom a move goes for ----
{
  // looking down +Z: the one nearest the middle of the view, not merely the nearest
  assert.equal(pickMark([at(1, 5, 8), at(2, 0.5, 11)], 0, 0, 0), 2)
  // nobody in front: nobody
  assert.equal(pickMark([at(1, 0, -12)], 0, 0, 0), -1)
  // ... but one right beside you counts, wherever the camera looks
  assert.equal(pickMark([at(1, 3, 0.2)], 0, 0, 0), 1)
  assert.equal(pickMark([at(1, 0, OPEN.range + 2)], 0, 0, 0), -1, 'too far')
  // the last one is kept while two are much alike
  const two = [at(1, 1, 10), at(2, -1, 10)]
  assert.equal(pickMark(two, 0, 0, 0, 1), 1)
  assert.equal(pickMark(two, 0, 0, 0, 2), 2)
  // a gate only when there is no fighter about
  const gate = at(9, 0, 8, { r: 1, thing: true })
  assert.equal(pickMark([gate, at(1, 2, 9)], 0, 0, 0), 1)
  assert.equal(pickMark([gate], 0, 0, 0), 9)
  // the view turned: the other side
  assert.equal(pickMark([at(1, 10, 0)], 0, 0, Math.PI / 2), 1)
}

// ---- how fast ----
{
  assert.equal(openPace(false, 1), FIGHT.walk, 'walking is Trial 2\'s walk')
  assert.equal(openPace(true, 0), FIGHT.sprint, 'a sprint in a fight is Trial 2\'s sprint')
  assert.equal(openPace(true, 1), OPEN.road)
  for (const clear of [0, 0.5, 1]) {
    const previous = 6.9 + (9.2 - 6.9) * clear
    assert.ok(Math.abs(openPace(true, clear) / previous - 1.4) < 1e-6)
    assert.equal(openPace(false, clear), 5.2)
  }
  assert.ok(bodyPace(3) >= 0.85 && bodyPace(20) <= 1.2 && bodyPace(7.3) === 1)
  let c = 0
  for (let i = 0; i < 120; i++) c = stepClear(c, Infinity, true, 1 / 60)
  assert.equal(c, 1, 'the road opens')
  for (let i = 0; i < 30; i++) c = stepClear(c, 5, true, 1 / 60)
  assert.equal(c, 0, 'and closes at once when a foe is near')
}

// ---- sides of an element ----
{
  for (const kit of ['earth', 'water', 'fire', 'air'] as BendKitId[]) {
    const sides = stancesOf(BEND_KITS[kit])
    const a = turnStance(kit, sides[0], false)
    assert.deepEqual(a, { kit, stance: sides[1] })
    assert.deepEqual(turnStance(kit, a.stance, false), { kit, stance: sides[0] }, `${kit}: two sides and back, never another element`)
  }
  let s = { kit: 'earth' as BendKitId, stance: stancesOf(BEND_KITS.earth)[0] }
  const seen = new Set<string>()
  for (let i = 0; i < 8; i++) {
    seen.add(s.kit + s.stance)
    s = turnStance(s.kit, s.stance, true)
  }
  assert.equal(seen.size, 8, 'the Harmonist goes through all four')
  assert.equal(nextElement('earth', stancesOf(BEND_KITS.earth)[1], 1).kit, 'water')
  assert.equal(nextElement('earth', stancesOf(BEND_KITS.earth)[1], -1).kit, 'air')
}

// ---- every bender's moves are of their own element ----
{
  const own: Record<BendKitId, string[]> = { earth: ['earth', 'stone'], water: ['water', 'ice'], fire: ['fist', 'kick', 'blaze', 'spark'], air: ['gust', 'wind', 'storm', 'sky'] }
  for (const kit of Object.keys(own) as BendKitId[]) {
    assert.deepEqual([...BEND_KITS[kit].families].filter((f) => !own[kit].includes(f)), [], `${kit}'s families`)
    for (const id of BEND_KITS[kit].order) assert.ok(id === 'dodge' || own[kit].includes(BEND_MOVES[id].family), `${kit}: ${id}`)
    for (const f of BEND_KITS[kit].families) assert.ok(familyMoves(f).every((m) => BEND_KITS[kit].order.includes(m)), `${kit}: all of ${f}`)
  }
}

// ---- many foes, and walls of the world ----
{
  const body = (id: number, side: number, x: number, z: number): BendBody => ({ id, side, x, z, y: 0, r: 0.5, tall: 1.8, yaw: 0, alive: true, immune: false, frozen: false })
  const run = (wall: boolean): { to: number; damage: number }[] => {
    const w = newBendWorld()
    w.open = { mark: 3, solid: (_k, _h, _x, z) => wall && z > 5 && z < 6 }
    const me = body(1, 0, 0, 0)
    const all = [me, body(2, 1, 6, 6), body(3, 1, 0, 9)]
    for (const m of defaultPlan('slab-shot').marks) castMark(w, me, 'slab-shot', m[0], 0, all)
    for (let i = 0; i < 180; i++) stepBendWorld(w, 1 / 60, all)
    return w.hits.map((h) => ({ to: h.to, damage: h.damage }))
  }
  const open = run(false)
  assert.ok(open.length > 0 && open.every((h) => h.to === 3), 'the slab goes for the marked one')
  assert.equal(run(true).length, 0, 'and stops at a wall in between')
  // the wall of a mover far out on a wide map stays: there is no ring round them
  const w = newBendWorld()
  w.open = { mark: -1, solid: () => false }
  const far = body(1, 0, 400, 300)
  for (const m of defaultPlan('stone-wall').marks) castMark(w, far, 'stone-wall', m[0], 0, [far])
  for (let i = 0; i < 60; i++) stepBendWorld(w, 1 / 60, [far])
  assert.ok(w.things.some((t) => isCover(t)), 'a wall stands far from the middle of the map')
  assert.ok(stopsAt('slab', 0.4, 0.3) && !stopsAt('spikes', 0.4, 3))
}
console.log('bend-open ok')
