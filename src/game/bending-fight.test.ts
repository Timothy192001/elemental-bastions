import assert from 'node:assert/strict'
import { BENDING, planBook, press, type BendCtx } from './bending.ts'
import { BEND_KITS, BEND_MOVES, BEND_ORDER, FREE_DASH, canCharge, clipAt, defaultPlan, markDelay, planTime, type BendMoveId } from './bending-moves.ts'
import { FULL_CHARGE, chargeElement } from './hold-charge.ts'
import { SHAPE, elOf, freezeOn, newBendWorld, stepBendWorld, type BendHit, type BendWorld } from './bending-world.ts'
import { FIGHT, aimYaw, blowStop, carryFighter, hopRide, newBendFighter, newCarry, resetBendFighter, shoved, stepFighter, takeBlow, turnTo, type BendFighter } from './bending-fight.ts'
import { SIM, newSim, newWish, simCtx, stepSim, type SimWish } from './bending-sim.ts'

const DT = 1 / 60
const ok: BendCtx = { grounded: true, stun: 0, live: true }

/** play one fighter for `sec` seconds, moved by nothing but their moves */
function run(w: BendWorld, f: BendFighter, sec: number, o: { wish?: [number, number]; foe?: { x: number; z: number }; dt?: number; each?: (t: number) => void } = {}): void {
  const dt = o.dt ?? DT
  const c = newCarry()
  for (let t = 0; t < sec - 1e-9; t += dt) {
    const foe = o.foe ?? { x: 0, z: 9 }
    stepFighter(w, f, dt, ok, Math.atan2(foe.x - f.body.x, foe.z - f.body.z), [f.body])
    carryFighter(w, f, dt, o.wish?.[0] ?? 0, o.wish?.[1] ?? 0, foe, c)
    f.body.x += c.vx * dt
    f.body.z += c.vz * dt
    if (c.y >= 0) f.body.y = c.y
    else f.body.y = 0
    stepBendWorld(w, dt, [f.body])
    o.each?.(t)
  }
}

// ---- turning and aiming ----------------------------------------------------------------------------------------
{
  assert.ok(Math.abs(turnTo(3, -3, 1) - (3 + (Math.PI * 2 - 6))) < 1e-9, 'the short way round')
  assert.equal(turnTo(0, 2, 0.5), 0.5)
  // a slab is thrown ahead of someone who walks, a punch is not
  const foe = { x: 0, z: 10, vx: 5, vz: 0 }
  assert.ok(aimYaw('slab-shot', 0, 0, foe, 1) > 0.15)
  assert.equal(aimYaw('slab-shot', 0, 0, foe, 0), 0)
  assert.equal(aimYaw('rock-gauntlets', 0, 0, foe, 1), 0)
}

// ---- where a move takes the body --------------------------------------------------------------------------------
{
  // the dodge: the same way out at any frame rate, to the side asked for
  for (const dt of [1 / 120, 1 / 60, 1 / 30, 1 / 20]) {
    const w = newBendWorld(1)
    const f = newBendFighter(1, 0)
    press(f.state, 'dodge', 1, 0)
    run(w, f, 1.2, { dt })
    assert.ok(Math.abs(f.body.x - FIGHT.dodge) < 0.55, `dodge at ${Math.round(1 / dt)} fps: ${f.body.x.toFixed(2)} m`)
    assert.ok(Math.abs(f.body.z) < 0.05)
  }
  // rooted moves stay put whatever the stick says, and every move does with the stick at rest, but for the clip's own
  // small steps; the others walk on at their share of the pace while the arms work (the same at any frame rate)
  for (const id of ['splitstone', 'stone-wall', 'slab-shot', 'earth-block', 'mountain-spikes', 'water-jet', 'ice-wall', 'ice-spikes'] as BendMoveId[]) {
    const share = BEND_MOVES[id].stride ?? 0
    const time = markDelay(defaultPlan(id), defaultPlan(id).marks[0][0]) + 0.3
    const go = (wish: [number, number], dt: number): BendFighter => {
      const f = newBendFighter(1, 0)
      press(f.state, id)
      run(newBendWorld(1), f, time, { wish, dt })
      return f
    }
    const still = go([0, 0], DT)
    assert.ok(Math.hypot(still.body.x, still.body.z) < 0.05 && still.legs === 0, `${id} keeps its feet`)
    for (const dt of [1 / 120, 1 / 30]) {
      const f = go([1, 0], dt)
      if (!share) assert.ok(Math.hypot(f.body.x, f.body.z) < 0.05 && f.legs === 0, `${id} is rooted`)
      else {
        const full = share * FIGHT.walk * time
        assert.ok(f.body.x > full * 0.6 && f.body.x < full, `${id} walks on: ${f.body.x.toFixed(2)} of ${full.toFixed(2)} m`)
        assert.ok(f.legs > 0.9, `${id}: the legs have taken over`)
      }
    }
  }
  // ... but only until the step that throws the tide, and never while frozen
  {
    const f = newBendFighter(1, 0)
    press(f.state, 'tidal-rush')
    run(newBendWorld(1), f, markDelay(defaultPlan('tidal-rush'), 'lunge') + 0.4, { wish: [1, 0] })
    assert.ok(Math.abs(f.walkX) < 0.1 && f.legs < 0.1)
  }
  // the gauntlets step in, but never through the foe
  for (const [d, low, high] of [[4, 1.4, 1.75], [2, 0.6, 0.75], [1.2, 0, 0.01]]) {
    const w = newBendWorld(1)
    const f = newBendFighter(1, 0)
    press(f.state, 'rock-gauntlets')
    run(w, f, 1.4, { foe: { x: 0, z: d } })
    assert.ok(f.body.z >= low && f.body.z <= high, `gauntlets from ${d} m: stepped ${f.body.z.toFixed(2)}`)
  }
  {
    const w = newBendWorld(1)
    const f = newBendFighter(1, 0)
    press(f.state, 'tidal-rush')
    run(w, f, 2)
    assert.ok(f.body.z > SHAPE.tide.step * 0.9 && f.body.z < SHAPE.tide.step * 1.15, `tidal rush: ${f.body.z.toFixed(2)}`)
  }
  // the ride goes where it is steered, floats, hops, and puts the rider down again
  {
    const w = newBendWorld(1)
    const f = newBendFighter(1, 0)
    press(f.state, 'stone-ride')
    let top = 0
    let lift = 0
    run(w, f, planTime(defaultPlan('stone-ride')), {
      wish: [1, 0],
      each: (t) => {
        if (t > 0.95 && t < 1) hopRide(f)
        if (t < 0.9) lift = Math.max(lift, f.body.y)
        top = Math.max(top, f.body.y)
      },
    })
    assert.ok(f.body.x > 5, `steered to the side: ${f.body.x.toFixed(1)}`)
    assert.ok(Math.hypot(f.body.x, f.body.z) > 8 && Math.hypot(f.body.x, f.body.z) < 14)
    assert.ok(lift > SHAPE.ride.lift * 0.9 && lift < SHAPE.ride.lift + 0.02)
    assert.ok(top > 1.2 && top < 1.9, `hop to ${top.toFixed(2)} m`)
    assert.equal(f.body.y, 0)
    assert.equal(w.things.filter((t) => t.kind === 'ride' && t.phase !== 'end').length, 0)
  }
}

// ---- blows ------------------------------------------------------------------------------------------------------
{
  const blow = (o: Partial<BendHit> = {}): BendHit => ({
    move: 'slab-shot', kind: 'slab', el: 'earth', by: 2, to: 1, damage: 24, knock: 11, dirX: 0, dirZ: -1, launch: 0, chill: 0, soak: false, shatter: false, heavy: true, x: 0, y: 1, z: 0, fromX: 0, fromZ: 5, ...o,
  })
  // a hard blow breaks a water move, and what it held falls apart
  const w = newBendWorld(1)
  const f = newBendFighter(1, 0)
  press(f.state, 'tidal-rush')
  run(w, f, 0.4)
  assert.ok(w.things.some((t) => t.kind === 'orb' && t.phase !== 'end'))
  const e = takeBlow(w, f, blow(), 1)
  assert.equal(e.broke, 'tidal-rush')
  assert.ok(e.stagger && e.push === 1)
  assert.ok(!w.things.some((t) => t.kind === 'orb' && t.phase !== 'end'))
  // stone's armour holds
  resetBendFighter(f)
  press(f.state, 'splitstone')
  run(w, f, markDelay(defaultPlan('splitstone'), 'raise') + 0.05)
  const g = takeBlow(w, f, blow(), 1)
  assert.equal(g.broke, null)
  assert.ok(!g.stagger && g.push < 0.5)
  // the third chill closes the ice; a Break-Free opens it; so does time
  resetBendFighter(f)
  w.things.length = 0
  for (let i = 0; i < 3; i++) {
    const r = takeBlow(w, f, blow({ move: 'ice-spikes', kind: 'iceline', el: 'water', damage: 12, chill: 1, heavy: false }), 1)
    assert.equal(r.froze, i === 2)
  }
  assert.ok(f.body.frozen)
  assert.equal(w.things.filter((t) => t.kind === 'prison').length, 1)
  press(f.state, 'break-free')
  run(w, f, 1.6)
  assert.equal(f.body.frozen, false)
  assert.equal(w.things.length, 0)
  resetBendFighter(f)
  f.state.frozen = BENDING.held.freeze
  freezeOn(w, f.body, 2, 1)
  run(w, f, BENDING.held.freeze + 1)
  assert.equal(w.things.length, 0, 'melted')
}

// ---- a whole duel -----------------------------------------------------------------------------------------------
{
  // Balance runs swap sides between rounds. Neither slot gets the player's sprint boost.
  const sim = newSim(1)
  const sprint = { ...newWish(), sprint: true, z: 1 }
  for (let i = 0; i < 60; i++) stepSim(sim, DT, [sprint, sprint])
  for (const f of sim.fighters) assert.ok(Math.abs(f.vz - 6.9) < 0.001)
}

{
  // two who only throw: the same seed gives the same fight, and somebody wins
  const fight = (seed: number): string => {
    const sim = newSim(seed)
    const wish: [SimWish, SimWish] = [newWish(), newWish()]
    let n = 0
    while (sim.winner < 0) {
      wish[0].press = n % 40 === 0 ? BEND_ORDER[(n / 40) % 8] : null
      wish[1].press = n % 50 === 0 ? BEND_ORDER[8 + ((n / 50) % 4)] : null
      wish[0].x = Math.sin(n / 90)
      wish[1].z = Math.cos(n / 70)
      stepSim(sim, DT, wish)
      n++
    }
    assert.ok(sim.casts.length > 10)
    for (const f of sim.fighters) {
      assert.ok(Math.hypot(f.body.x, f.body.z) <= SIM.ring + 1e-6)
      assert.ok(Number.isFinite(f.body.x + f.body.z + f.body.y + f.hp))
      assert.ok(f.state.stamina >= 0 && f.state.stamina <= BENDING.stamina.max)
    }
    return `${sim.winner} ${sim.time.toFixed(2)} ${sim.blows.length} ${sim.fighters.map((f) => f.hp.toFixed(1)).join(' ')}`
  }
  assert.equal(fight(3), fight(3))
  // a move under way takes the feet; after it lets go, walking works again
  const sim = newSim(1)
  const wish: [SimWish, SimWish] = [newWish(), newWish()]
  wish[0].press = 'stone-wall'
  stepSim(sim, DT, wish)
  wish[0].press = null
  wish[0].z = 1
  const z0 = sim.fighters[0].body.z
  for (let i = 0; i < 30; i++) stepSim(sim, DT, wish)
  assert.ok(Math.abs(sim.fighters[0].body.z - z0) < 0.02)
  for (let i = 0; i < 90; i++) stepSim(sim, DT, wish)
  assert.ok(sim.fighters[0].body.z - z0 > 2)
  assert.equal(simCtx(sim.fighters[0]).live, true)
  assert.ok(BEND_MOVES['stone-wall'].cost > 0)
}

// ---- many blows at once throw nobody across the field ----------------------------------------------------------------
{
  const speed = (v: { x: number; z: number }): number => Math.hypot(v.x, v.z)
  // one hard blow counts in full, on its own and against somebody coming the other way
  assert.deepEqual(shoved(0, 0, 0, 1, SHAPE.tide.knock), { x: 0, z: SHAPE.tide.knock })
  assert.deepEqual(shoved(0, -4, 0, 1, SHAPE.slab.knock), { x: 0, z: SHAPE.slab.knock - 4 })
  // a burst wall's six stones
  let v = { x: 0, z: 0 }
  for (let i = 0; i < SHAPE.burst.pieces; i++) v = shoved(v.x, v.z, Math.sin((i - 2.5) * 0.1), Math.cos((i - 2.5) * 0.1), SHAPE.burst.knock)
  assert.ok(speed(v) <= FIGHT.shove + 1e-9 && speed(v) > FIGHT.shove * 0.95, `${speed(v)} m/s`)
  // ... and little stones do not slow down somebody a wave carries
  assert.ok(speed(shoved(0, SHAPE.tide.knock, 1, 0, 2)) >= SHAPE.tide.knock - 1e-9)
}

// ---- how long a blow stops the world: by how hard it is, never long
{
  assert.ok(blowStop(4, false) < 0.03 && blowStop(16, false) > 0.045 && blowStop(16, false) < 0.06)
  assert.ok(blowStop(SHAPE.kick.damage, true) > 0.1 && blowStop(500, true) <= 0.12)
}

// ---- the four new moves: the Flying Kick, the Water Spout and the Break-Free to the side -------------------------
{
  /** two fighters `far` apart: the first does `id`; what it hits, and where both are at the end */
  const duel = (id: BendMoveId, far: number, o: { wall?: boolean; walk?: number; sec?: number } = {}) => {
    const w = newBendWorld(3)
    const a = newBendFighter(1, 0)
    const b = newBendFighter(2, 1)
    b.body.z = far
    b.body.yaw = Math.PI
    if (o.wall) {
      press(b.state, 'stone-wall')
      for (let t = 0; t < 1.6; t += DT) {
        stepFighter(w, b, DT, ok, Math.PI, [a.body, b.body])
        stepBendWorld(w, DT, [a.body, b.body])
      }
      w.hits.length = 0
    }
    press(a.state, id)
    const c = newCarry()
    const hits: BendHit[] = []
    const safe: number[] = []
    for (let t = 0; t < (o.sec ?? 2.5); t += DT) {
      stepFighter(w, a, DT, ok, Math.atan2(b.body.x - a.body.x, b.body.z - a.body.z), [a.body, b.body])
      carryFighter(w, a, DT, 0, 0, { x: b.body.x, z: b.body.z }, c)
      a.body.x += c.vx * DT
      a.body.z += c.vz * DT
      b.body.x += (o.walk ?? 0) * DT
      stepBendWorld(w, DT, [a.body, b.body])
      if (a.body.immune) safe.push(t)
      hits.push(...w.hits.filter((h) => h.move === id))
      w.hits.length = 0
    }
    return { a, b, hits, safe, w }
  }
  // the kick closes in and lands once, near and at the end of its reach, not beyond; in the air nothing touches it
  for (const far of [1.4, 2.8, 4.2]) {
    const r = duel('stone-kick', far)
    assert.equal(r.hits.length, 1, `the kick lands from ${far} m`)
    assert.ok(r.hits[0].damage === SHAPE.kick.damage && r.hits[0].dirZ > 0.95 && r.hits[0].launch > 0)
    assert.ok(far - r.a.body.z > 0.7, `it does not end up inside them (${(far - r.a.body.z).toFixed(2)} m)`)
    assert.ok(r.safe.length * DT > 0.12 && r.safe.length * DT < 0.35, `out of reach for ${(r.safe.length * DT).toFixed(2)} s`)
  }
  assert.equal(duel('stone-kick', 6.5).hits.length, 0, 'too far away')
  // the spout comes up under who stands still, behind their own wall too, and misses who walks on
  for (const far of [2, 5, 8.5]) assert.equal(duel('water-spout', far).hits.length, 1, `the spout finds them at ${far} m`)
  const up = duel('water-spout', 5, { wall: true })
  assert.equal(up.hits.length, 1, 'no wall helps against it')
  assert.ok(up.hits[0].launch > 6 && up.hits[0].soak)
  assert.equal(duel('water-spout', 5, { walk: 5 }).hits.length, 0, 'walking on does')
  assert.equal(up.w.things.filter((t) => t.kind === 'spout').length, 0, 'and it is gone again')

  // out of the ice to the side that is held, the other clip for the other side; no way held: the burst on the spot
  const free = { ...defaultPlan('break-free'), dash: FREE_DASH }
  for (const side of [1, -1, 0]) {
    const w = newBendWorld(1)
    const f = newBendFighter(1, 0, { ...planBook(), 'break-free': free })
    freezeOn(w, f.body, 2, 1)
    f.state.frozen = 2
    press(f.state, 'break-free', side, 0)
    const names = new Set<string>()
    const c = newCarry()
    let burst = 0
    for (let t = 0; t < 1.4; t += DT) {
      stepFighter(w, f, DT, ok, 0, [f.body])
      carryFighter(w, f, DT, 0, 0, { x: 0, z: 9 }, c)
      f.body.x += c.vx * DT
      f.body.z += c.vz * DT
      stepBendWorld(w, DT, [f.body])
      if (f.state.id && f.state.plan) names.add(clipAt(f.state.plan, f.state.frame, f.state.mirrored).clip)
      burst += w.fx.filter((e) => e.type === 'burst').length
      w.fx.length = 0
    }
    assert.ok(burst >= 1, 'the ice bursts')
    assert.equal(f.state.frozen, 0)
    if (side) {
      assert.ok(f.body.x * side > 1.5, `it leaps ${f.body.x.toFixed(2)} m to the side held`)
      assert.deepEqual([...names], [side > 0 ? 'Break_Free_Dash' : 'Break_Free_Dash~mirror'])
    } else assert.ok(Math.abs(f.body.x) < 0.3 && ![...names].some((n) => /Dash/.test(n)))
  }
}

// ---- a charged move (hold-charge.ts) ----------------------------------------------------------------------------
{
  /** one throw at a foe who stands `at` metres ahead: what it did, and the biggest thing it made */
  const thrown = (id: BendMoveId, charge: number, at: number): { most: number; sum: number; size: number; shocks: number } => {
    const w = newBendWorld(5)
    const f = newBendFighter(1, 0)
    const foe = newBendFighter(2, 1)
    foe.body.z = at
    const bodies = [f.body, foe.body]
    press(f.state, id, 0, 0, charge)
    const out = { most: 0, sum: 0, size: 0, shocks: 0 }
    const c = newCarry()
    for (let t = 0; t < 4.5; t += DT) {
      stepFighter(w, f, DT, ok, 0, bodies)
      carryFighter(w, f, DT, 0, 0, foe.body, c)
      f.body.z = Math.min(at - 1, f.body.z + c.vz * DT)
      for (const e of w.fx) if (e.move === 'ground-pound') out.shocks++
      w.fx.length = 0
      stepBendWorld(w, DT, bodies)
      for (const thing of w.things) if (thing.by === 1) out.size = Math.max(out.size, thing.boost?.size ?? 1)
      for (const h of w.hits.splice(0)) {
        if (h.to !== 2 || h.move === 'ground-pound') continue
        out.most = Math.max(out.most, h.damage)
        out.sum += h.damage
      }
    }
    return out
  }
  for (const kit of ['earth', 'water', 'fire', 'air'] as const) {
    let struck = 0
    for (const id of BEND_KITS[kit].order) {
      if (!canCharge(id)) continue
      const el = chargeElement(elOf(id))
      const at = [2.4, 4.5, 8, 12].find((d) => thrown(id, 0, d).most > 0)
      if (at === undefined) continue
      struck++
      const [tap, half, full] = [0, 0.5, 1].map((k) => thrown(id, k, at))
      assert.equal(tap.shocks, 0, `${id}: a tap is the move as it always was`)
      assert.ok(half.shocks > 0 && full.shocks > 0, `${id}: a charge sends out a shock`)
      assert.ok(half.most > tap.most * 1.2 && full.most > half.most * 1.1, `${id}: ${tap.most} < ${half.most} < ${full.most}`)
      const k = full.most / tap.most
      assert.ok(k > FULL_CHARGE[el].damage * 0.8 && k < FULL_CHARGE[el].damage * 1.35, `${id}: x${k.toFixed(2)} at a full charge`)
      if (full.size > 1) assert.ok(Math.abs(full.size - FULL_CHARGE[el].size) < 1e-9, `${id}: x${full.size} as big`)
    }
    assert.ok(struck >= 6, `${kit}: only ${struck} moves reached the foe`)
  }
  // the next move, and a follow-up, are not charged by the one before
  const f = newBendFighter(1, 0)
  press(f.state, 'slab-shot', 0, 0, 1)
  run(newBendWorld(1), f, 0.1)
  assert.equal(f.state.charge, 1)
  resetBendFighter(f)
  press(f.state, 'slab-shot')
  run(newBendWorld(1), f, 0.1)
  assert.equal(f.state.charge, 0)
}

console.log('bending-fight: all good')
