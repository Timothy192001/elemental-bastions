// Trial 2: Water <-> Ice, Block, the walls' second stage, and the Ground Pound; and the double jump's flips (move.ts).
import assert from 'node:assert/strict'
import { BENDING, guarding, hudState, launchNow, newBend, press, resetBend, stepBend, type BendCtx } from './bending.ts'
import { BEND_KITS, BEND_MOVES, WALL_MOVES, defaultPlan, familyMoves, inStance, kitFor, markDelay, stanceOf, stancesOf, type BendMoveId } from './bending-moves.ts'
import { FIRE_AIR_FOLLOW, isFireAir } from './bending-fireair-moves.ts'
import { SHAPE, castMark, groundPound, isCover, newBendWorld, readyWalls, stepBendWorld, type BendBody, type BendHit, type BendWorld } from './bending-world.ts'
import { FIGHT, askedMove, guardCovers, newBendFighter, stepFighter, takeBlow, type BendFighter } from './bending-fight.ts'
import { newSim, newWish, stepSim } from './bending-sim.ts'
import { flipOf } from './move.ts'

const DT = 1 / 60
const ok: BendCtx = { grounded: true, stun: 0, live: true }

/** Two fighters `d` metres apart, face to face. */
function duel(d: number): { w: BendWorld; a: BendFighter; b: BendFighter; bodies: BendBody[] } {
  const a = newBendFighter(1, 0)
  const b = newBendFighter(2, 1)
  b.body.z = d
  b.body.yaw = Math.PI
  return { w: newBendWorld(7), a, b, bodies: [a.body, b.body] }
}

/** `sec` seconds of `a` acting and `b` standing there; the blows that fell. `ctx`: what `a` holds. */
function run(s: ReturnType<typeof duel>, sec: number, ctx: Partial<BendCtx> = {}, each?: (t: number) => void): BendHit[] {
  const hits: BendHit[] = []
  for (let t = 0; t < sec; t += DT) {
    each?.(t)
    stepFighter(s.w, s.a, DT, { ...ok, ...ctx }, Math.atan2(s.b.body.x - s.a.body.x, s.b.body.z - s.a.body.z), s.bodies)
    stepBendWorld(s.w, DT, s.bodies)
    hits.push(...s.w.hits)
    s.w.hits.length = s.w.fx.length = 0
  }
  return hits
}

// ---- 1. the stance: a move of the other one takes it along, and it lasts into the next round ---------------------
{
  const s = newBend()
  assert.equal(s.stance, 'water')
  press(s, 'ice-spikes')
  stepBend(s, DT, ok, 0)
  assert.equal(s.id, 'ice-spikes')
  assert.equal(hudState(s, ok).stance, 'ice')
  resetBend(s)
  assert.equal(s.stance, 'ice')
  press(s, 'slab-shot')
  stepBend(s, DT, ok, 0)
  assert.equal(s.stance, 'ice', 'Earth has no say in it')
  press(s, 'frost-nova')
  s.stance = 'water'
  for (let i = 0; i < 20; i++) stepBend(s, DT, ok, 0)
  assert.equal(s.stance, 'water', 'a move that waited does not turn it back')
  // held, the button that tears free does so in either stance
  const held = newBend()
  held.frozen = 1
  assert.equal(askedMove(held, ok, ['tidal-rush'], false), 'break-free')
  assert.equal(askedMove(held, ok, ['ice-prison'], false), 'break-free')
}

for (const el of ['water', 'fire', 'air'] as const) {
  // every bender has two stances on the same buttons, one family of moves in each
  const kit = BEND_KITS[kitFor(el)]
  const [one, two] = stancesOf(kit)
  assert.equal(familyMoves(two).length, 4)
  for (const [i, id] of familyMoves(one).entries()) {
    assert.equal(stanceOf(id), one)
    const other = inStance(id, two)
    assert.equal(other, familyMoves(two)[i] ?? null)
    if (other) assert.equal(inStance(other, one), id)
  }
  if (el !== 'water') for (const id of kit.order.slice(0, 9)) assert.ok(stanceOf(id) === null && inStance(id, two) === id, id)
  const s = newBend()
  s.stance = one
  press(s, familyMoves(two)[0])
  assert.equal(s.stance, two)
  if (el !== 'water') {
    press(s, kit.order[0])
    assert.equal(s.stance, two)
  }
  // held, the fourth of either tears free
  const held = newBend()
  held.frozen = 1
  for (const st of [one, two]) assert.equal(askedMove(held, ok, [familyMoves(st)[3]], false), 'break-free')
}

// ---- 2. what the four new moves do -------------------------------------------------------------------------------
{
  // the whip: one lash over the whole front, toward its owner, and nothing behind
  const whip = duel(4)
  press(whip.a.state, 'water-whip')
  const lash = run(whip, 1)
  assert.equal(lash.length, 1)
  assert.ok(lash[0].dirZ < -0.99 && lash[0].knock > 0, 'it pulls them in')
  assert.ok(lash[0].soak)
  const far = duel(SHAPE.whip.range + 1)
  press(far.a.state, 'water-whip')
  assert.equal(run(far, 1).length, 0)

  // the prison holds whoever stays where the frost came up, and not whoever walked off it
  for (const walks of [false, true]) {
    const s = duel(5)
    press(s.a.state, 'ice-prison')
    let froze = false
    const plan = defaultPlan('ice-prison')
    for (const h of run(s, 1.6, {}, (t) => {
      if (walks && t > markDelay(plan, 'swirl')) s.b.body.x += 5 * DT
    })) froze ||= takeBlow(s.w, s.b, h, 0).froze
    assert.equal(froze, !walks, walks ? 'they walked off it' : 'held fast')
  }

  // the wall of water closes up again, and stays water
  const w = duel(8)
  press(w.a.state, 'water-wall')
  run(w, 0.8)
  const t = w.w.things.find((o) => o.move === 'water-wall')!
  assert.ok(isCover(t))
  t.hp = 20
  run(w, 1)
  assert.ok(t.hp > 30 && t.hp <= t.maxHp)
}

/** What a wall sent off does to whom it meets. */
function shoveOf(id: BendMoveId): number {
  if (!isFireAir(id)) return SHAPE.shove[id]!.damage
  for (const acts of Object.values(FIRE_AIR_FOLLOW[id]!.acts)) for (const a of acts!) if (a.do === 'drive') return a.damage
  throw new Error(`${id} is not sent off`)
}

// ---- 3. two-stage walls: once to raise it, again to send it at them ----------------------------------------------
for (const id of WALL_MOVES) {
  // at once (the follow-up's window), and long after, with the move itself still cooling down
  for (const wait of [markDelay(defaultPlan(id), isFireAir(id) ? 'b1' : 'rise') + 0.4, 2.2]) {
    const s = duel(8)
    press(s.a.state, id)
    const before = run(s, wait)
    assert.equal(before.filter((h) => h.move === id).length, 0, `${id}: the first press hurts nobody`)
    const still = s.w.things.find((o) => o.move === id && isCover(o))!
    assert.ok(still, `${id} stands`)
    if (wait > 2) {
      assert.deepEqual(readyWalls(s.w, 1), [id])
      assert.ok(launchNow(s.a.state, id, { ...ok, walls: readyWalls(s.w, 1) }))
      const cooling = s.a.state.cd[id]
      assert.ok(cooling > 0)
      press(s.a.state, id)
      run(s, DT * 2)
      assert.ok(s.a.state.follow && s.a.state.cd[id] <= cooling, `${id}: sent off while it cools, and no new wait for it`)
    } else press(s.a.state, id)
    const hits = run(s, 2)
    assert.equal(hits.length, 1, `${id}: one blow`)
    assert.equal(hits[0].damage, shoveOf(id))
    assert.ok(hits[0].dirZ > 0.99, 'and away from the caster')
    assert.equal(readyWalls(s.w, 1).length, 0, `${id} is gone`)
  }
  // with no wall up, the button in its cooldown does nothing
  const s = newBend()
  s.cd[id] = 1
  press(s, id)
  stepBend(s, DT, { ...ok, walls: [] }, 0)
  assert.equal(s.id, null)
}
{
  // it goes for the foe from where it stands, whichever way it faces; cover in the way takes it
  const s = duel(9)
  press(s.a.state, 'stone-wall')
  run(s, 1.6)
  s.b.body.x = 5
  castMark(s.w, s.b.body, 'stone-wall', 'rise', Math.PI, s.bodies)
  run(s, 0.6)
  s.b.body.x = 6
  s.b.body.z = 4
  press(s.a.state, 'stone-wall')
  assert.equal(run(s, 2).length, 1, 'round their wall, at them')
  const c = duel(9)
  castMark(c.w, c.b.body, 'stone-wall', 'rise', Math.PI, c.bodies)
  press(c.a.state, 'stone-wall')
  run(c, 1.6)
  const theirs = c.w.things.find((o) => o.by === 2)!
  const hp = theirs.hp
  press(c.a.state, 'stone-wall')
  assert.equal(run(c, 2).length, 0, 'their wall takes it')
  assert.ok(theirs.hp < hp)
}

// ---- 4. Block ----------------------------------------------------------------------------------------------------
const slab: BendHit = {
  move: 'slab-shot', kind: 'slab', el: 'earth', by: 2, to: 1, damage: 30, knock: 12, dirX: 0, dirZ: -1, launch: 3, chill: 0, soak: false, shatter: false, heavy: true,
  x: 0, y: 1, z: 0.4, fromX: 0, fromZ: 8,
}
{
  const s = duel(8)
  run(s, 0.5, { guard: true })
  const st = s.a.state
  assert.ok(guarding(st) && !st.crisp)
  const had = st.stamina
  assert.ok(had < BENDING.stamina.max, 'holding it costs')
  const e = takeBlow(s.w, s.a, slab, 1)
  assert.deepEqual([e.guard, e.stagger, e.take], ['block', false, BENDING.guard.damage])
  assert.ok(st.stamina < had - 10)
  // from behind, or out of the ground, it is no help
  assert.equal(takeBlow(s.w, s.a, { ...slab, move: 'fire-thunder', el: 'fire', under: true }, 1).guard, null)
  assert.ok(!guardCovers(s.a, 0, -5) && !guardCovers(s.a, 0, 5, 'ice-prison') && guardCovers(s.a, 0, 5))
  assert.equal(takeBlow(s.w, s.a, { ...slab, fromZ: -8 }, 1).guard, null)
  // ice on the guard does not chill
  takeBlow(s.w, s.a, { ...slab, move: 'ice-spikes', chill: 3, damage: 2 }, 1)
  assert.equal(st.chill + st.frozen, 0)
  // out of stamina it breaks, and stays down for a while
  st.stamina = 4
  const b = takeBlow(s.w, s.a, slab, 1)
  assert.deepEqual([b.guard, b.stagger], ['break', true])
  run(s, 0.3, { guard: true })
  assert.ok(!guarding(st))
}
{
  // raised at the last moment it throws the blow off; let go and raised again at once it does not
  const s = duel(8)
  run(s, 0.05, { guard: true })
  const e = takeBlow(s.w, s.a, slab, 1)
  assert.deepEqual([e.guard, e.take, e.push], ['parry', 0, 0])
  run(s, 0.1)
  run(s, 0.05, { guard: true })
  assert.equal(takeBlow(s.w, s.a, slab, 1).guard, 'block')
  // a move pressed goes off out of the guard
  press(s.a.state, 'dodge')
  run(s, 0.05, { guard: true })
  assert.ok(s.a.state.id === 'dodge' && !guarding(s.a.state))
  // not in the air, not in the ice
  const t = duel(8)
  run(t, 0.1, { guard: true, grounded: false })
  assert.ok(!guarding(t.a.state))
}
{
  // in a whole duel: a guarded punch hurts a little, an open one the whole
  const lost = [false, true].map((guard) => {
    const sim = newSim(3)
    sim.fighters[0].body.x = -0.8
    sim.fighters[1].body.x = 0.8
    const hit = newWish()
    const keep = newWish()
    keep.guard = guard
    for (let t = 0; t < 1.2; t += DT) {
      hit.punch = t > 0.6 && t < 0.62
      stepSim(sim, DT, [hit, keep])
    }
    return FIGHT.health - sim.fighters[1].hp
  })
  assert.ok(lost[1] > 0 && lost[1] < lost[0] * 0.4, `${lost}`)
}
{
  // riding costs stamina, and it comes back only on the ground
  const s = newBend()
  for (let t = 0; t < 1; t += DT) stepBend(s, DT, { ...ok, grounded: false, riding: true }, 0)
  assert.ok(Math.abs(BENDING.stamina.max - s.stamina - BENDING.ride) < 0.5)
}

// ---- 5. the Ground Pound -----------------------------------------------------------------------------------------
for (const [el, ice] of [['earth', false], ['water', false], ['water', true], ['fire', false], ['fire', true], ['air', false], ['air', true]] as const) {
  const at = (d: number, y = 0): BendHit[] => {
    const s = duel(d)
    s.a.body.el = el
    s.b.body.y = y
    groundPound(s.w, s.a.body, s.bodies, ice)
    return s.w.hits.slice()
  }
  assert.deepEqual([at(1.5), at(4), at(7), at(4, 2)].map((h) => h.length), [1, 1, 0, 0], `${el}: near, in the ring, out of it, in the air`)
  assert.ok(at(1.5)[0].damage > at(4)[0].damage && at(1.5)[0].move === 'ground-pound')
  assert.deepEqual([at(4)[0].soak, at(4)[0].chill], [el === 'water', el === 'water' && ice ? 1 : 0])
  assert.equal(at(1.5)[0].el, el)
}

// ---- 6. the flips ------------------------------------------------------------------------------------------------
assert.deepEqual([[0, 0], [1, 0], [-1, 0], [0, -1], [0, 1], [0.7, 0.7], [0.3, -0.9], [-0.9, 0.3], [0.1, 0.1]].map(([f, r]) => flipOf(f, r)),
  ['front', 'front', 'back', 'left', 'right', 'front', 'left', 'back', 'front'])

// every wall has its second stage, and nothing else shares its numbers
assert.deepEqual(Object.keys(SHAPE.shove).sort(), WALL_MOVES.filter((id) => !isFireAir(id)).sort())
for (const id of WALL_MOVES) assert.ok(shoveOf(id) > 10)
for (const id of WALL_MOVES as BendMoveId[]) assert.ok(BEND_MOVES[id].note.includes('again'), `${id} says so`)

console.log('bending-stances: all good')
