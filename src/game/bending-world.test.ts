import assert from 'node:assert/strict'
import { BEND_ORDER, defaultPlan, frameTime, markFrame, type BendMark, type BendMoveId } from './bending-moves.ts'
import {
  SHAPE, burstWall, castMark, clearBendWorld, coverBetween, driveRide, endThing, freezeOn, heightNow, hurtCover, inFrame, isCover, keepOut,
  lineSpikes, meets, newBendWorld, outOfFrame, rideAt, rowSpikes, stepBendWorld, stopMove, tideSwell, type BendBody, type BendThing, type BendWorld,
} from './bending-world.ts'

const DT = 1 / 60
const body = (id: number, side: number, x: number, z: number, yaw: number, o: Partial<BendBody> = {}): BendBody => ({
  id, side, x, z, y: 0, r: 0.55, tall: 1.8, yaw, alive: true, immune: false, frozen: false, ...o,
})
/** you at the middle facing +Z, them `d` metres in front facing back */
const pair = (d: number, side = 0): [BendBody, BendBody] => [body(1, 0, 0, 0, 0), body(2, 1, side, d, Math.PI)]

/** play a whole move of `me` on its own frames; every hit that lands on anyone */
function cast(w: BendWorld, me: BendBody, bodies: BendBody[], id: BendMoveId, more = 1.5, dt = DT): void {
  const p = defaultPlan(id)
  let next = 0
  const end = frameTime(p.frames) / p.rate + more
  for (let t = 0; t < end; t += dt) {
    const frame = 1 + t * 30 * p.rate
    while (next < p.marks.length && p.marks[next][1] <= frame) castMark(w, me, id, p.marks[next++][0], me.yaw, bodies)
    stepBendWorld(w, dt, bodies)
  }
}
const damage = (w: BendWorld, to: number, id?: BendMoveId): number => w.hits.filter((h) => h.to === to && (!id || h.move === id)).reduce((s, h) => s + h.damage, 0)
const kinds = (w: BendWorld): string[] => w.things.filter((t) => t.phase !== 'end').map((t) => t.kind)

// ---- frames of reference ---------------------------------------------------------------------------------------
{
  const f = { x: 3, z: -2, yaw: 0.8 }
  const p = outOfFrame(f, 1.5, 4)
  const q = inFrame(f, p.x, p.z)
  assert.ok(Math.abs(q.across - 1.5) < 1e-9 && Math.abs(q.along - 4) < 1e-9)
  // facing +Z, the fighter's left is +X
  assert.ok(outOfFrame({ x: 0, z: 0, yaw: 0 }, 1, 0).x > 0.99)
}

// ---- every attack reaches a foe where it should, and not where it should not ------------------------------------
{
  const reach: [BendMoveId, number, number, number][] = [
    // move, a distance it must hit at, the damage it should do there (from, to)
    ['splitstone', 2, 16, 35],
    ['slab-shot', 9, 23, 40],
    ['slab-shot', 20, 23, 40],
    ['rock-gauntlets', 1.7, 42, 44],
    ['mountain-spikes', 3.6, 20, 22],
    ['mountain-spikes', 8.4, 20, 22],
    ['water-jet', 7, 25, 46],
    ['ice-spikes', 6, 35, 37],
    ['ice-spikes', 11, 35, 37],
    ['tidal-rush', 6, 33, 35],
    ['tidal-rush', 12, 33, 35],
    ['earth-block', 2.6, 15, 17],
  ]
  for (const [id, d, low, high] of reach) {
    const w = newBendWorld(5)
    const [me, foe] = pair(d)
    cast(w, me, [me, foe], id)
    const got = damage(w, 2)
    assert.ok(got >= low && got <= high, `${id} at ${d} m: ${got.toFixed(1)} damage`)
    assert.equal(damage(w, 1), 0, `${id} never hurts its own side`)
    for (const h of w.hits) assert.ok(Math.abs(Math.hypot(h.dirX, h.dirZ) - 1) < 1e-6 && h.dirZ > 0, `${id} knocks away from the caster`)
    // the same on long frames
    const slow = newBendWorld(5)
    cast(slow, me, [me, foe], id, 1.5, 0.05)
    const again = damage(slow, 2)
    assert.ok(again >= low * 0.7 && again <= high * 1.25, `${id} at 20 frames a second: ${again.toFixed(1)}`)
  }
  // too far, or behind
  for (const [id, d] of [['splitstone', 9], ['rock-gauntlets', 5.6], ['mountain-spikes', 13], ['ice-spikes', 17], ['tidal-rush', 19], ['earth-block', 9]] as [BendMoveId, number][]) {
    const w = newBendWorld(5)
    const [me, foe] = pair(d)
    cast(w, me, [me, foe], id)
    assert.equal(damage(w, 2), 0, `${id} does not reach ${d} m`)
  }
  for (const id of BEND_ORDER) {
    const w = newBendWorld(5)
    const me = body(1, 0, 0, 0, 0)
    const back = body(2, 1, 0, -4.2, 0)
    cast(w, me, [me, back], id)
    // (Frost Nova is the one that goes all round)
    assert.equal(damage(w, 2) > 0, id === 'frost-nova', `${id} does not hit behind`)
  }
  // to the side: a slab passes by, untouched
  const w = newBendWorld(5)
  const [me, foe] = pair(9, 3)
  cast(w, me, [me, foe], 'slab-shot')
  assert.equal(damage(w, 2), 0)
}

// ---- nobody is hit while untouchable; a jump clears what runs along the ground -----------------------------------
{
  for (const id of ['slab-shot', 'ice-spikes', 'tidal-rush', 'mountain-spikes'] as BendMoveId[]) {
    const w = newBendWorld(2)
    const [me, foe] = pair(6)
    foe.immune = true
    cast(w, me, [me, foe], id)
    assert.equal(damage(w, 2), 0, `${id}: untouchable`)
  }
  for (const id of ['ice-spikes', 'mountain-spikes'] as BendMoveId[]) {
    const w = newBendWorld(2)
    const [me, foe] = pair(4)
    foe.y = 1.6
    cast(w, me, [me, foe], id)
    assert.equal(damage(w, 2), 0, `${id}: jumped`)
  }
}

// ---- cover comes first -------------------------------------------------------------------------------------------
{
  /** a wall of `kind` put up by them, right in front of them */
  const wall = (w: BendWorld, by: BendBody, id: 'stone-wall' | 'ice-wall', bodies: BendBody[]): BendThing => {
    castMark(w, by, id, 'rise', by.yaw, bodies)
    for (let i = 0; i < 20; i++) stepBendWorld(w, DT, bodies)
    if (id === 'ice-wall') castMark(w, by, id, 'freeze', by.yaw, bodies)
    stepBendWorld(w, DT, bodies)
    w.hits.length = w.fx.length = 0
    return w.things[0]
  }
  for (const id of ['slab-shot', 'water-jet', 'ice-spikes', 'splitstone', 'mountain-spikes'] as BendMoveId[]) {
    const w = newBendWorld(3)
    const [me, foe] = pair(id === 'splitstone' ? 5.2 : 8)
    const t = wall(w, foe, 'stone-wall', [me, foe])
    assert.ok(isCover(t) && heightNow(t) > 2.5)
    const hp = t.hp
    cast(w, me, [me, foe], id)
    assert.equal(damage(w, 2), 0, `${id}: the wall takes it`)
    assert.ok(t.hp < hp, `${id}: the wall is hurt (${hp} to ${t.hp})`)
  }
  // a stone wall stands up to the tide, a sheet of ice is swept away and the rest goes on weaker
  {
    const w = newBendWorld(3)
    const [me, foe] = pair(8)
    const t = wall(w, foe, 'stone-wall', [me, foe])
    cast(w, me, [me, foe], 'tidal-rush')
    assert.equal(damage(w, 2), 0)
    assert.ok(t.hp > 0 && t.hp < SHAPE.wall.hp)
  }
  {
    const w = newBendWorld(3)
    const [me, foe] = pair(9)
    const t = wall(w, foe, 'ice-wall', [me, foe])
    t.hp = 40
    cast(w, me, [me, foe], 'tidal-rush')
    const got = damage(w, 2)
    assert.ok(got > 5 && got < SHAPE.tide.damage, `through broken ice: ${got}`)
  }
  // enough blows bring a wall down
  {
    const w = newBendWorld(3)
    const [me, foe] = pair(8)
    const t = wall(w, foe, 'stone-wall', [me, foe])
    let n = 0
    while (t.phase !== 'end' && n < 10) {
      cast(w, me, [me, foe], 'slab-shot', 0)
      n++
    }
    assert.ok(n >= 2 && n <= 4, `${n} slabs to break a stone wall`)
    assert.ok(w.fx.some((f) => f.type === 'break' && f.kind === 'wall'))
    assert.equal(isCover(t), false)
  }
  // a fist does not reach through it either
  {
    const w = newBendWorld(3)
    const [me, foe] = pair(3)
    castMark(w, foe, 'stone-wall', 'rise', Math.PI, [])
    w.things[0].z = 1.4
    for (let i = 0; i < 20; i++) stepBendWorld(w, DT, [])
    w.hits.length = 0
    castMark(w, me, 'rock-gauntlets', 'uppercut', 0, [me, foe])
    assert.equal(damage(w, 2), 0)
    assert.ok(w.things[0].hp < SHAPE.wall.hp)
  }
  // walking: pushed out of a wall, on the side one came from; over it is free
  {
    const w = newBendWorld(3)
    const [me, foe] = pair(20)
    const t = wall(w, foe, 'stone-wall', [me, foe])
    const out = keepOut(w, t.x + 0.3, t.z - 0.6, 0, 0.55)!
    assert.ok(out && Math.abs(out.z - (t.z - t.deep - 0.55)) < 1e-6 && Math.abs(out.x - t.x - 0.3) < 1e-6)
    assert.equal(keepOut(w, t.x, t.z - 2, 0, 0.55), null)
    assert.equal(keepOut(w, t.x, t.z, 3, 0.55), null)
    // it stands in the way of sight and shots, but not past its end
    assert.ok(coverBetween(w, 0, 0, 0, 20, 1))
    assert.equal(coverBetween(w, 9, 0, 9, 20, 1), null)
    assert.ok(meets(t, 0, 0, 0, 20, 0) > 0.8)
    assert.equal(coverBetween(w, 0, 0, 0, 20, 5), null)
  }
}

// ---- walls: at most so many, and they do not stand for ever -------------------------------------------------------
{
  const w = newBendWorld(4)
  const [me, foe] = pair(20)
  for (let i = 0; i < 3; i++) {
    castMark(w, me, 'stone-wall', 'rise', i, [me, foe])
    for (let k = 0; k < 30; k++) stepBendWorld(w, DT, [me, foe])
  }
  assert.equal(kinds(w).filter((k) => k === 'wall').length, SHAPE.wall.most)
  for (let t = 0; t < SHAPE.wall.live + 2; t += DT) stepBendWorld(w, DT, [me, foe])
  assert.equal(w.things.length, 0)
  // standing where it comes up: thrown clear
  const up = newBendWorld(4)
  const near = pair(SHAPE.wall.off)
  castMark(up, near[0], 'stone-wall', 'rise', 0, near)
  assert.equal(damage(up, 2), SHAPE.wall.damage)
  assert.ok(up.hits[0].launch > 0)
}

// ---- your own wall is a weapon -----------------------------------------------------------------------------------
{
  for (const id of ['slab-shot', 'rock-gauntlets'] as BendMoveId[]) {
    const w = newBendWorld(6)
    const [me, foe] = pair(8)
    castMark(w, me, 'stone-wall', 'rise', 0, [me, foe])
    for (let i = 0; i < 20; i++) stepBendWorld(w, DT, [me, foe])
    const p = defaultPlan(id)
    for (const [m] of p.marks) {
      castMark(w, me, id, m, 0, [me, foe])
      for (let i = 0; i < 4; i++) stepBendWorld(w, DT, [me, foe])
    }
    for (let i = 0; i < 60; i++) stepBendWorld(w, DT, [me, foe])
    const got = damage(w, 2, 'stone-wall')
    assert.ok(got >= SHAPE.burst.damage && got <= SHAPE.burst.damage * SHAPE.burst.pieces, `${id} into your own wall: ${got}`)
    assert.ok(!kinds(w).includes('wall'))
  }
  const w = newBendWorld(6)
  const [me] = pair(8)
  castMark(w, me, 'stone-wall', 'rise', 0, [me])
  burstWall(w, w.things[0], me, 0)
  assert.equal(w.things.filter((t) => t.kind === 'shard').length, SHAPE.burst.pieces)
}

// ---- what runs along the ground goes under your own wall, and breaks on theirs ------------------------------------
{
  for (const [id, wall] of [['ice-spikes', 'ice-wall'], ['mountain-spikes', 'stone-wall']] as [BendMoveId, BendMoveId][]) {
    const got = [0, 1].map((whose) => {
      const w = newBendWorld(12)
      const [me, foe] = pair(6)
      const by = whose ? foe : me
      for (const [m] of defaultPlan(wall).marks) castMark(w, by, wall, m, by.yaw, [me, foe])
      for (let i = 0; i < 30; i++) stepBendWorld(w, DT, [me, foe])
      w.hits.length = 0
      cast(w, me, [me, foe], id)
      return damage(w, 2, id)
    })
    assert.ok(got[0] >= 20, `${id} under your own ${wall}: ${got[0]}`)
    assert.ok(got[1] < got[0], `${id} against theirs: ${got[1]}`)
  }
}

// ---- the defensive stones ---------------------------------------------------------------------------------------
{
  // Splitstone's wedge takes a slab, and its halves hit harder for it
  const w = newBendWorld(7)
  const [me, foe] = pair(3)
  castMark(w, me, 'splitstone', 'raise', 0, [me, foe])
  for (let i = 0; i < 10; i++) stepBendWorld(w, DT, [me, foe])
  const wedge = w.things[0]
  assert.ok(isCover(wedge))
  assert.ok(Math.abs(wedge.z - SHAPE.wedge.off) < 1e-6)
  assert.ok(coverBetween(w, 0, 6, 0, 0, 1.1))
  hurtCover(w, wedge, 30)
  castMark(w, me, 'splitstone', 'split', 0, [me, foe])
  const halves = w.things.filter((t) => t.kind === 'half')
  assert.equal(halves.length, 2)
  assert.ok(halves[0].vx < 0 && halves[1].vx > 0, 'they part')
  assert.ok(halves.every((h) => h.power > 1))
  assert.ok(!kinds(w).includes('wedge'))
  for (let i = 0; i < 90; i++) stepBendWorld(w, DT, [me])
  assert.ok(halves.every((h) => h.len > SHAPE.half.stop * 0.9 && h.len <= SHAPE.half.stop + 0.3), `they stop after ${halves[0].len.toFixed(2)} m`)

  // Earth Block keeps what it takes and gives half of it back
  const b = newBendWorld(7)
  castMark(b, me, 'earth-block', 'raise', 0, [me])
  for (let i = 0; i < 10; i++) stepBendWorld(b, DT, [me])
  assert.ok(isCover(b.things[0]))
  hurtCover(b, b.things[0], 24)
  const near = body(2, 1, 0, 2.7, Math.PI)
  castMark(b, me, 'earth-block', 'push', 0, [me, near])
  assert.equal(isCover(b.things[0]), false, 'driven forward it is a missile, not cover')
  for (let i = 0; i < 40; i++) stepBendWorld(b, DT, [me, near])
  assert.equal(damage(b, 2), SHAPE.face.damage + 12)
  assert.ok(b.hits[0].knock >= 10)

  // it follows the fighter while it is held, and falls apart when the move is broken off
  const c = newBendWorld(7)
  castMark(c, me, 'earth-block', 'raise', 0, [me])
  const moved = body(1, 0, 5, 5, 1)
  stepBendWorld(c, DT, [moved])
  assert.ok(Math.hypot(c.things[0].x - 5, c.things[0].z - 5) < 1.2)
  stopMove(c, 1, 'earth-block')
  assert.equal(c.things[0].phase, 'end')
}

// ---- spikes: what is drawn is what hits ---------------------------------------------------------------------------
{
  const w = newBendWorld(8)
  const [me, foe] = pair(30)
  castMark(w, me, 'mountain-spikes', 'wave1', 0, [me, foe])
  castMark(w, me, 'mountain-spikes', 'wave2', 0, [me, foe])
  const rows = w.things
  assert.equal(rows.length, 6)
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i].z > rows[i - 1].z && rows[i].high > rows[i - 1].high, 'each row further and taller')
  for (const r of rows) {
    const s = rowSpikes(r)
    assert.ok(s.length >= SHAPE.spikes.count)
    assert.deepEqual(rowSpikes(r), s, 'the same every time')
    for (const k of s) {
      assert.ok(Math.abs(k.across) <= r.half + 0.15 && Math.abs(k.along) <= r.deep + 0.2)
      assert.ok(k.high <= r.high + 1e-9 && k.high > r.high * 0.4)
    }
    assert.ok(Math.max(...s.map((k) => k.high)) > r.high * 0.8)
  }
  // they march: the first is out before the last
  stepBendWorld(w, DT, [me, foe])
  assert.ok(rows[0].pt > 0 && rows[2].pt < 0)
  // one wave strikes a fighter once, however many rows they stand in
  const two = newBendWorld(8)
  const mid = body(2, 1, 0, 3.15, Math.PI)
  castMark(two, me, 'mountain-spikes', 'wave1', 0, [me, mid])
  for (let i = 0; i < 40; i++) stepBendWorld(two, DT, [me, mid])
  assert.equal(two.hits.length, 1)

  const ice = newBendWorld(9)
  castMark(ice, me, 'ice-spikes', 'wave1', 0, [me])
  const line = lineSpikes(ice.things[0])
  assert.deepEqual(lineSpikes(ice.things[0]), line)
  for (const k of line) assert.ok(k.along >= 0 && k.along <= SHAPE.iceline.range + 0.6 && Math.abs(k.across) < SHAPE.iceline.half + 0.1)
  let front = 0
  for (let i = 0; i < 60; i++) {
    stepBendWorld(ice, DT, [me])
    assert.ok(ice.things[0].len >= front)
    front = ice.things[0].len
  }
  assert.ok(Math.abs(front - SHAPE.iceline.range) < 1e-6)
  assert.equal(ice.things[0].phase, 'live', 'it stands')
  for (let i = 0; i < 200; i++) stepBendWorld(ice, DT, [me])
  assert.equal(ice.things.length, 0, 'and melts')
}

// ---- the jet, the ride, the tide, the prison ----------------------------------------------------------------------
{
  const w = newBendWorld(10)
  const [me, foe] = pair(6)
  castMark(w, me, 'water-jet', 'gather', 0, [me, foe])
  assert.deepEqual(kinds(w), ['pull'])
  castMark(w, me, 'water-jet', 'jet', 0, [me, foe])
  assert.deepEqual(kinds(w), ['jet'])
  for (let i = 0; i < 14; i++) stepBendWorld(w, DT, [me, foe])
  const jet = w.things.find((t) => t.kind === 'jet')!
  assert.ok(jet.len > 4 && jet.len < 5.4, `the jet ends at the foe: ${jet.len.toFixed(2)}`)
  castMark(w, me, 'water-jet', 'jetoff', 0, [me, foe])
  const n = w.hits.length
  for (let i = 0; i < 30; i++) stepBendWorld(w, DT, [me, foe])
  assert.equal(w.hits.length, n)

  // the ride: a ram once, a shock on landing, nothing left behind
  const r = newBendWorld(10)
  const rider = body(1, 0, 0, 0, 0)
  const foe2 = body(2, 1, 0, 3, Math.PI)
  castMark(r, rider, 'stone-ride', 'ride', 0, [rider, foe2])
  for (let i = 0; i < 40; i++) {
    rider.z += SHAPE.ride.speed * DT
    rider.y = 0.4
    driveRide(r, 1, 0, SHAPE.ride.speed)
    stepBendWorld(r, DT, [rider, foe2])
  }
  assert.equal(damage(r, 2), SHAPE.ride.damage)
  castMark(r, rider, 'stone-ride', 'down', 0, [rider, foe2])
  for (let i = 0; i < 60; i++) stepBendWorld(r, DT, [rider])
  assert.equal(r.things.length, 0)
  const p = defaultPlan('stone-ride')
  const [go, brake, down] = (['go', 'brake', 'down'] as BendMark[]).map((m) => markFrame(p, m))
  assert.equal(rideAt(go - 5, go, brake, down).speed, 0)
  assert.equal(rideAt(go + 12, go, brake, down).speed, 1)
  assert.ok(rideAt(go + 12, go, brake, down).lift > 0.35)
  assert.ok(rideAt(down, go, brake, down).speed < 0.01 && rideAt(down, go, brake, down).lift < 0.05)

  // the tide sweeps a slab away and is tired by it
  const s = newBendWorld(10)
  const [a, b] = pair(14)
  castMark(s, a, 'tidal-rush', 'gather', 0, [a, b])
  assert.deepEqual(kinds(s), ['orb'])
  castMark(s, a, 'tidal-rush', 'surge', 0, [a, b])
  assert.deepEqual(kinds(s), ['tide'])
  castMark(s, b, 'slab-shot', 'rise', Math.PI, [a, b])
  castMark(s, b, 'slab-shot', 'launch', Math.PI, [a, b])
  const tide = s.things.find((t) => t.kind === 'tide')!
  assert.equal(tideSwell(tide), 0)
  for (let i = 0; i < 25; i++) stepBendWorld(s, DT, [a, b])
  assert.ok(tide.power < 0.7)
  assert.ok(!kinds(s).includes('slab'))
  assert.equal(damage(s, 1), 0)

  // frozen: a hard blow shatters the ice and hurts more; a Break-Free throws the foe back
  const f = newBendWorld(10)
  const [me3, foe3] = pair(1.8)
  foe3.frozen = true
  freezeOn(f, foe3, 1, 0)
  assert.ok(f.things.some((t) => t.kind === 'prison' && t.on === 2))
  castMark(f, me3, 'rock-gauntlets', 'hammer', 0, [me3, foe3])
  const blow = f.hits.find((h) => h.kind === 'gauntlets')!
  assert.ok(blow.shatter && Math.abs(blow.damage - SHAPE.hammer.damage * SHAPE.prison.shatter) < 1e-9)
  assert.ok(f.things.every((t) => t.kind !== 'prison' || t.phase === 'end'))
  const g = newBendWorld(10)
  freezeOn(g, me3, 2, 1)
  castMark(g, me3, 'break-free', 'burst', 0, [me3, body(2, 1, 0, 1.8, Math.PI)])
  assert.equal(damage(g, 2), SHAPE.free.damage)
  assert.equal(damage(g, 1), 0)
}

// ---- tidy up ----------------------------------------------------------------------------------------------------
{
  for (const id of BEND_ORDER) {
    const w = newBendWorld(11)
    const [me, foe] = pair(9)
    cast(w, me, [me, foe], id, 12)
    assert.equal(w.things.length, 0, `${id}: nothing stays behind for ever`)
    assert.ok(w.fx.length > 0, `${id}: something to see and hear`)
    // cut short at any mark, nothing carried is left hanging
    const p = defaultPlan(id)
    for (let k = 1; k <= p.marks.length; k++) {
      const c = newBendWorld(11)
      for (const [m] of p.marks.slice(0, k)) castMark(c, me, id, m, 0, [me])
      stopMove(c, 1, id)
      for (let t = 0; t < 12; t += DT) stepBendWorld(c, DT, [me])
      assert.equal(c.things.length, 0, `${id} cut after ${p.marks[k - 1][0]}: ${kinds(c)}`)
    }
  }
  const w = newBendWorld(1)
  const [me] = pair(3)
  castMark(w, me, 'stone-wall', 'rise', 0, [me])
  endThing(w.things[0])
  clearBendWorld(w)
  assert.equal(w.things.length + w.hits.length + w.fx.length, 0)
}

console.log('bending-world: all good')
