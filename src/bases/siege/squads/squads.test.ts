import assert from 'node:assert/strict'
import { crowdPose, type CrowdClip, type CrowdLook } from '../../../game/army.ts'
import { BODY } from '../../../game/bodies.ts'
import { REACT, downTime } from '../../../game/react.ts'
import { resolveCircle } from '../../../game/sim.ts'
import { SQUAD, slotPoint } from '../../../game/squad.ts'
import { REACTION } from '../../../combat/hit-reactions/config.ts'
import { makeRng } from '../../core/index.ts'
import {
  SQUADS, SiegeSquads, assignSlots, leaderOf, moodOf, moraleCap, placeOf, simpleSteering, slotOf, slotSpot, soldierLook, yukaSteering,
  type Blow, type Soldier, type Spot, type Squad, type SquadSpec, type Steering, type YukaLib,
} from './index.ts'

const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env
const VERBOSE = !!env.VERBOSE
const DT = 1 / 60
const spec = (o: Partial<SquadSpec> = {}): SquadSpec => ({ side: 'attack', faction: 'stone', size: 6, x: 0, z: 0, ...o })
const run = (w: SiegeSquads, seconds: number, each?: (t: number) => void, dt = DT): void => {
  for (let t = 0; t < seconds; t += dt) {
    w.step(dt)
    each?.(t)
  }
}
/** how deep the deepest two bodies are inside each other (m) */
const overlap = (list: readonly Soldier[]): number => {
  let worst = 0
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) worst = Math.max(worst, list[i].radius + list[j].radius - Math.hypot(list[i].x - list[j].x, list[i].z - list[j].z))
  return worst
}
/** how far each follower is from their slot (m) */
const offs = (q: Squad): number[] => {
  const l = q.members[0]
  return q.members.slice(1).map((s, i) => {
    const p = placeOf(q, l, q.slots[i + 1], { x: 0, z: 0, hx: 0, hz: 0 })
    return Math.hypot(s.x - p.x, s.z - p.z)
  })
}
const finite = (list: readonly Soldier[]): boolean => list.every((s) => Number.isFinite(s.x + s.z + s.vx + s.vz + s.yaw + s.pace))

// ---- slots ----

for (let rank = 0; rank < 6; rank++) {
  // the same wedge and line, on the same sides, as the game's own squads
  for (const spread of [0, 0.4, 1]) {
    const a = slotSpot(3, -7, 0.6, 0.8, slotOf(rank, spread, 0), { x: 0, z: 0 })
    const b = slotPoint(3, -7, 0.6, 0.8, rank, spread)
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 1e-9, `rank ${rank} stands where squad.ts puts it`)
  }
}
{
  // no two slots so close that the soldiers in them would keep pushing each other away
  for (const [spread, narrow] of [[0, 0], [1, 0], [0, 1]]) {
    const slots = Array.from({ length: SQUADS.maxSize }, (_, r) => slotOf(r, spread, narrow))
    for (let i = 0; i < slots.length; i++)
      for (let j = i + 1; j < slots.length; j++) assert.ok(Math.hypot(slots[i].right - slots[j].right, slots[i].back - slots[j].back) >= SQUADS.steer.room, `slots ${i} and ${j}`)
  }
  // a column fits the room the siege field keeps clear (1.6 m to either side)
  for (let r = 0; r < SQUADS.maxSize; r++) assert.ok(Math.abs(slotOf(r, 0, 1).right) + SQUADS.radius <= 1.6)
}

// ---- who takes which slot ----

const cost = (a: readonly Spot[], b: readonly Spot[], take: readonly number[]): number => a.reduce((sum, p, i) => sum + (p.x - b[take[i]].x) ** 2 + (p.z - b[take[i]].z) ** 2, 0)
const orders = (n: number): number[][] => (n === 0 ? [[]] : orders(n - 1).flatMap((o) => Array.from({ length: n }, (_, k) => [...o.slice(0, k), n - 1, ...o.slice(k)])))
{
  assert.deepEqual(assignSlots([], []), [])
  assert.deepEqual(assignSlots([{ x: 1, z: 1 }], [{ x: 9, z: 9 }]), [0])
  // standing on each other's slots: everyone stays where they are
  assert.deepEqual(assignSlots([{ x: 5, z: 0 }, { x: 0, z: 0 }, { x: 2, z: 2 }], [{ x: 0, z: 0 }, { x: 2, z: 2 }, { x: 5, z: 0 }]), [2, 0, 1])

  const rng = makeRng(5)
  const all = orders(5)
  let ours = 0
  let best = 0
  for (let k = 0; k < 200; k++) {
    const men = Array.from({ length: 5 }, () => ({ x: rng() * 12, z: rng() * 12 }))
    const slots = Array.from({ length: 5 }, () => ({ x: rng() * 12, z: rng() * 12 }))
    const take = assignSlots(men, slots)
    assert.deepEqual([...take].sort(), [0, 1, 2, 3, 4], 'every slot is taken once')
    assert.deepEqual(assignSlots(men, slots), take, 'the same every time')
    ours += cost(men, slots, take)
    best += Math.min(...all.map((o) => cost(men, slots, o)))
    // nobody walks into anybody: of any two, who is further to one side also ends up further to that side
    for (let i = 0; i < 5; i++)
      for (let j = i + 1; j < 5; j++) {
        const [a, b, c, d] = [men[i], men[j], slots[take[i]], slots[take[j]]]
        assert.ok((a.x - b.x) * (c.x - d.x) + (a.z - b.z) * (c.z - d.z) >= -1e-6, 'no two trade places')
      }
  }
  assert.ok(ours <= best * 1.05, `within 5% of the best there is (${(ours / best).toFixed(3)})`)
}

// ---- moving, with each steering driver ----

const drivers: (() => Steering)[] = [simpleSteering]
{
  // Yuka is not a dependency yet: it is tested where it is installed, or where YUKA points to its yuka.module.js
  const from = env.YUKA ?? 'yuka'
  try {
    const lib = (await import(from)) as YukaLib
    drivers.push(() => yukaSteering(lib))
  } catch (e) {
    if (env.YUKA) throw e
  }
}

for (const driver of drivers) {
  const name = driver().name
  const say = (what: string): string => `${name}: ${what}`

  // straight ahead: every shape settles and keeps its slots all the way
  for (const shape of ['wedge', 'line', 'column'] as const) {
    const w = new SiegeSquads({}, driver())
    const q = w.add(spec({ shape }))
    // (the wedge opens near the end of a longer route, so only look before that)
    w.march(q, [{ x: 0, z: 40 }, { x: 0, z: 90 }])
    let worst = 0
    run(w, 12, (t) => {
      if (t > 1.5) worst = Math.max(worst, ...offs(q))
      assert.ok(overlap(w.soldiers) < 0.02, say('nobody inside anybody'))
    })
    assert.ok(worst < 0.4, say(`${shape} keeps its slots while marching (${worst.toFixed(2)} m)`))
    assert.ok(q.members[0].z > 35, say('and gets on'))
    assert.ok(q.members.every((s) => s.pace > 3 && Math.abs(s.yaw) < 0.1), say('walking the way they face'))
  }

  // round corners: out of shape for a moment at most, and back in it
  {
    const w = new SiegeSquads({}, driver())
    const q = w.add(spec())
    w.march(q, [{ x: 0, z: 25 }, { x: 25, z: 25 }, { x: 25, z: 55 }, { x: 0, z: 70 }], { yaw: 0 })
    let sum = 0
    let n = 0
    let worst = 0
    run(w, 60, () => {
      assert.ok(overlap(w.soldiers) < 0.02, say('nobody inside anybody in a bend'))
      if (q.arrived) return
      for (const d of offs(q)) {
        sum += d
        n++
        worst = Math.max(worst, d)
      }
    })
    assert.ok(q.arrived, say('arrives'))
    if (VERBOSE) console.log(say(`bends: mean ${(sum / n).toFixed(2)}, worst ${worst.toFixed(2)} m from the slot`))
    assert.ok(sum / n < 0.5 && worst < 3, say(`holds together in bends (mean ${(sum / n).toFixed(2)}, worst ${worst.toFixed(2)} m)`))
    assert.ok(Math.hypot(q.members[0].x, q.members[0].z - 70) < 0.1, say('the leader stands on the goal'))
    assert.ok(Math.max(...offs(q)) < 0.1, say('everyone stands in their slot'))
    assert.ok(q.spread > 0.95, say('in a line at the end'))
    assert.ok(w.soldiers.every((s) => s.pace < 0.05 && Math.abs(s.yaw) < 0.05), say('at rest, facing the way they were told'))
  }

  // through a gap that a wedge does not fit
  {
    const walls = Array.from({ length: 40 }, (_, i) => ({ x: (i < 20 ? -1 : 1) * (2.6 + (i % 20)), z: 30, r: 1 }))
    const w = new SiegeSquads({
      collide(s) {
        const p = resolveCircle(s.x, s.z, s.radius, walls, 1000)
        s.x = p.x
        s.z = p.z
      },
    }, driver())
    const q = w.add(spec())
    w.march(q, [{ x: 0, z: 18, width: 3.2 }, { x: 0, z: 40, width: 3.2 }, { x: 0, z: 60 }])
    let widest = 0
    run(w, 25, () => {
      for (const s of q.members) if (Math.abs(s.z - 30) < 1) widest = Math.max(widest, Math.abs(s.x))
    })
    assert.ok(q.arrived && q.members.every((s) => s.z > 50), say('everyone gets through the breach'))
    assert.ok(widest < 1.2, say('in a column'))
    assert.ok(q.narrow < 0.05, say('and opens out again behind it'))
  }

  // a winding road with only 1.6 m of room to either side of its middle: the column stays on it
  {
    const w = new SiegeSquads({}, driver())
    const q = w.add(spec({ shape: 'column' }))
    const road = [{ x: 0, z: 0 }, { x: 0, z: 20 }, { x: 18, z: 30 }, { x: 18, z: 50 }, { x: -5, z: 65 }]
    w.march(q, road.slice(1))
    const toLeg = (s: Spot, a: Spot, b: Spot): number => {
      const [dx, dz] = [b.x - a.x, b.z - a.z]
      const t = Math.max(0, Math.min(1, ((s.x - a.x) * dx + (s.z - a.z) * dz) / (dx * dx + dz * dz)))
      return Math.hypot(s.x - a.x - dx * t, s.z - a.z - dz * t)
    }
    let out = 0
    let worst = 0
    run(w, 40, (t) => {
      if (t < 4 || q.arrived) return
      worst = Math.max(worst, ...offs(q))
      for (const s of q.members) out = Math.max(out, Math.min(...road.slice(1).map((b, i) => toLeg(s, road[i], b))))
    })
    assert.ok(q.arrived && out + SQUADS.radius < 2, say(`a column stays on a winding road (${out.toFixed(2)} m from its middle)`))
    assert.ok(worst < 1, say(`and in file (${worst.toFixed(2)} m)`))
  }

  // two squads that meet head on, four that want the same place, and everyone on one spot
  {
    const w = new SiegeSquads({}, driver())
    const a = w.add(spec())
    const b = w.add(spec({ side: 'defend', faction: 'gale', z: 50, yaw: Math.PI }))
    w.march(a, [{ x: 0, z: 50 }])
    w.march(b, [{ x: 0, z: 0 }])
    let worst = 0
    run(w, 40, () => (worst = Math.max(worst, overlap(w.soldiers))))
    assert.ok(worst < 0.1, say(`two squads pass without overlap (${worst.toFixed(3)} m)`))
    assert.ok(a.arrived && b.arrived, say('and both get there'))
  }
  {
    const w = new SiegeSquads({}, driver())
    for (let i = 0; i < 4; i++) w.holdAt(w.add(spec({ x: 20 * Math.cos(i * 1.57), z: 20 * Math.sin(i * 1.57) })), 0, 0)
    let worst = 0
    run(w, 20, (t) => {
      if (t > 10) worst = Math.max(worst, overlap(w.soldiers))
    })
    assert.ok(worst < 0.15 && finite(w.soldiers), say(`a crowd for one spot does not stack (${worst.toFixed(3)} m)`))
    for (const s of w.soldiers) s.x = s.z = 0
    run(w, 3)
    assert.ok(finite(w.soldiers) && overlap(w.soldiers) < 0.15, say('and comes apart even from one single point'))
  }

  // the same at 30, 60 and 120 frames a second, and after a frame that took half a second
  {
    const at = [30, 60, 120, 2].map((fps) => {
      const w = new SiegeSquads({}, driver())
      const q = w.add(spec())
      w.march(q, [{ x: 0, z: 20 }, { x: 15, z: 45 }])
      run(w, 20, undefined, 1 / fps)
      return q
    })
    for (const q of at) assert.ok(q.arrived && Math.max(...offs(q)) < 0.1, say('any frame rate gets there in shape'))
  }

  // an about-turn: whoever is nearest leads, nobody walks round the others
  {
    const w = new SiegeSquads({}, driver())
    const q = w.add(spec())
    w.march(q, [{ x: 0, z: 30 }])
    run(w, 4)
    const old = q.members[0]
    w.march(q, [{ x: 0, z: -30 }])
    assert.ok(q.members[0] !== old && q.members[0].rank === 0, say('a new leader at the other end'))
    run(w, 3)
    assert.ok(Math.max(...offs(q)) < 0.4, say('back in shape'))
  }

  // hit on the march: stopped, then catching up; the leader waits
  {
    const w = new SiegeSquads({}, driver())
    const q = w.add(spec())
    w.march(q, [{ x: 0, z: 120 }])
    run(w, 3)
    const s = q.members[3]
    const r = w.hit(s.id, { damage: 20, knock: 25, fromX: s.x, fromZ: s.z + 3, faction: 'flame' })
    assert.ok(r?.floored)
    const z = s.z
    run(w, 0.5)
    assert.ok(s.z < z - 1 && s.pace === 0, say('thrown back, not walking'))
    run(w, 11)
    assert.ok(s.downT < 0 && offs(q)[2] < 0.5, say('up again and back in the slot'))
  }
}

// ---- hits ----

const blow = (s: Soldier, o: Partial<Blow> = {}): Blow => ({ damage: 5, knock: 4, fromX: s.x, fromZ: s.z + 2, faction: 'flame', ...o })
{
  const w = new SiegeSquads()
  const q = w.add(spec())
  const s = q.members[0]
  // a jab: a flinch, and they walk on
  let r = w.hit(s.id, blow(s))
  assert.equal(r?.tier, 'light')
  assert.equal(s.hitSideV, 'front')
  assert.equal(s.reaction.blow?.essence, 'flame')
  assert.equal(s.stunT, 0)
  assert.equal(s.hp, 95)
  w.step(0.05)
  assert.equal(s.reaction.phase, 'recoil')
  // a heavy one: a stagger, once
  r = w.hit(s.id, blow(s, { damage: 25, fromZ: s.z - 2 }))
  assert.ok(r?.staggered && r.tier === 'medium')
  assert.equal(s.hitSideV, 'back')
  assert.ok(s.stunT > 0.7)
  assert.equal(w.hit(s.id, blow(s, { damage: 25 }))?.staggered, false, 'not again right away')
  // off their feet: down for the game's own time, not to be hit while getting up
  const t = q.members[1]
  r = w.hit(t.id, blow(t, { knock: REACT.down.knock }))
  assert.ok(r?.floored && r.tier === 'down')
  run(w, REACTION.rise.from + 0.05)
  assert.equal(t.reaction.phase, 'rise')
  assert.equal(w.hit(t.id, blow(t)), null, 'cannot be hit while getting up')
  const look = soldierLook(t, 0, 0, {} as CrowdLook)
  const dur = { idle: 1, walk: 1, run: 1, sprint: 1, punch: 1, hit: 1, stumble: 1, death: 1 } as unknown as Record<CrowdClip, number>
  assert.equal(crowdPose(look, dur).clip, 'death', 'the crowd shows the fall')
  run(w, downTime())
  assert.equal(t.downT, -1)
  assert.equal(t.reaction.phase, 'ready')
  // unknown, and dead already
  assert.equal(w.hit(999, blow(t)), null)
  assert.ok(w.hit(t.id, blow(t, { damage: 500 }))?.killed)
  assert.equal(w.hit(t.id, blow(t)), null)
}

// ---- the fallen, the leader, morale ----

const kill = (w: SiegeSquads, s: Soldier): void => void w.hit(s.id, blow(s, { damage: 1e4 }))
{
  const w = new SiegeSquads()
  const q = w.add(spec())
  const lead = q.members[0]
  kill(w, lead)
  assert.equal(q.members.length, 5)
  assert.ok(leaderOf(q) !== lead && leaderOf(q)?.rank === 0, 'someone else leads')
  assert.deepEqual(q.members.map((s) => s.rank), [0, 1, 2, 3, 4], 'the gap is closed')
  assert.equal(q.slots.length, 5)
  assert.ok(q.morale < 0.8 && moodOf(q) === 'steady')
  assert.ok(!w.soldiers.includes(lead) && w.soldier(lead.id) === lead, 'the body is no obstacle but still there')
  run(w, BODY.stay + BODY.sink + 0.1)
  assert.equal(w.soldier(lead.id), null)
  assert.equal(q.fallen.length, 0)
  assert.ok(Math.max(...offs(q)) < 0.1)
  // morale never comes back all the way
  run(w, 60)
  assert.ok(Math.abs(q.morale - moraleCap(q)) < 1e-9 && q.morale < 1)
  for (const s of [...q.members]) kill(w, s)
  run(w, BODY.stay + BODY.sink + 0.1)
  assert.equal(w.squads.length, 0, 'an empty squad is gone')
  assert.equal(w.soldiers.length, 0)
}
{
  // broken: back the way it came, round the corner, until it has rallied; then on again
  const w = new SiegeSquads()
  const q = w.add(spec())
  w.march(q, [{ x: 0, z: 30 }, { x: 40, z: 30 }], { yaw: 0 })
  while (q.members[0].x < 15) w.step(DT)
  while (!q.broken) kill(w, q.members[0])
  assert.equal(moodOf(q), 'broken')
  assert.ok(q.members.length >= 2, 'before they are all dead')
  let corner = Infinity
  let homeAt = Infinity
  run(w, 14, () => {
    const l = q.members[0]
    corner = Math.min(corner, Math.hypot(l.x, l.z - 30))
    homeAt = Math.min(homeAt, Math.hypot(l.x, l.z))
  })
  assert.ok(corner < 2.5, 'by the road')
  assert.ok(homeAt < 5 || !q.broken, 'home')
  run(w, 60)
  assert.equal(q.broken, false)
  assert.ok(q.arrived && Math.hypot(q.members[0].x - 40, q.members[0].z - 30) < 0.1, 'and then on to where it was sent')
}
{
  // an order to a broken squad waits; a lone soldier is a squad too
  const w = new SiegeSquads()
  const q = w.add(spec({ size: 4 }))
  q.morale = 0.26
  w.hit(q.members[0].id, blow(q.members[0]))
  assert.ok(q.broken)
  w.march(q, [{ x: 0, z: 20 }])
  run(w, 1)
  assert.ok(q.broken && q.members[0].z < 5)
  run(w, 30)
  assert.ok(!q.broken && q.arrived && q.members[0].z > 19)
  const one = w.add(spec({ size: 1, x: 30 }))
  w.march(one, [{ x: 30, z: 10 }])
  run(w, 10)
  assert.ok(one.arrived)
  assert.equal(w.add(spec({ size: 40 })).members.length, SQUADS.maxSize)
  w.remove(q)
  assert.ok(!w.squads.includes(q) && w.soldiers.every((s) => s.squad !== q.id))
  assert.equal(SQUADS.maxSize, SQUAD.maxSize)
}

// ---- cost ----
{
  const w = new SiegeSquads()
  for (let i = 0; i < 20; i++) w.march(w.add(spec({ x: (i % 5) * 14, z: Math.floor(i / 5) * 14 })), [{ x: (i % 5) * 14, z: 200 }])
  run(w, 2)
  const from = performance.now()
  run(w, 10)
  const ms = (performance.now() - from) / 600
  assert.ok(ms < 2, `120 soldiers take ${ms.toFixed(3)} ms a step`)
  if (VERBOSE) console.log(`120 soldiers: ${ms.toFixed(3)} ms a step`)
}

console.log(`siege squads: ok (${drivers.map((d) => d().name).join(', ')})`)
