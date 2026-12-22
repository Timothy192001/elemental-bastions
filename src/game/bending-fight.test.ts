import assert from 'node:assert/strict'
import { BENDING, press, type BendCtx } from './bending.ts'
import { BEND_MOVES, BEND_ORDER, defaultPlan, markDelay, planTime, type BendMoveId } from './bending-moves.ts'
import { SHAPE, freezeOn, newBendWorld, stepBendWorld, type BendHit, type BendWorld } from './bending-world.ts'
import { FIGHT, aimYaw, carryFighter, hopRide, newBendFighter, newCarry, resetBendFighter, shoved, stepFighter, takeBlow, turnTo, type BendFighter } from './bending-fight.ts'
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

console.log('bending-fight: all good')
