// The authoritative match: what a page may and may not bring about, tick by tick. No sockets, no clock.

import assert from 'node:assert/strict'
import { COMBO_LAST, COMBOS } from '../src/game/combo.ts'
import { BENDING } from '../src/game/bending.ts'
import { FIGHT } from '../src/game/bending-fight.ts'
import { DUEL } from '../src/game/duel.ts'
import type { InputFrame, NetElement, NetEvent, Seat } from '../src/net/protocol.ts'
import { DT, DuelMatch, type MatchSide } from './duel-match.ts'

const frame = (s: number, o: Partial<InputFrame> = {}): InputFrame => ({ s, x: 0, z: 0, sp: false, g: false, ...o })

/** A match with two pages: `say` queues one frame, `run` lets time pass and returns what happened. */
function table(a: NetElement | MatchSide = 'earth', b: NetElement | MatchSide = 'water', rounds: 1 | 3 | 5 = 3) {
  const side = (s: NetElement | MatchSide): MatchSide => (typeof s === 'string' ? { el: s } : s)
  const m = new DuelMatch({ sides: [side(a), side(b)], rounds, seed: 7 })
  const n = [0, 0]
  const say = (i: Seat, o: Partial<InputFrame> = {}): void => m.input(i, [frame(++n[i], o)])
  const run = (seconds: number, each?: () => void): NetEvent[] => {
    const all: NetEvent[] = []
    for (let t = 0; t < seconds - 1e-9 && m.winner === null; t += DT) {
      each?.()
      m.step()
      all.push(...m.events.splice(0))
    }
    return all
  }
  const body = (i: Seat) => m.sim.fighters[i].body
  const place = (i: Seat, x: number, z = 0): void => void Object.assign(body(i), { x, z })
  return { m, say, run, body, place }
}
const kinds = (ev: NetEvent[], k: NetEvent['k'], by?: Seat): NetEvent[] => ev.filter((e) => e.k === k && (by === undefined || !('by' in e) || e.by === by))

{
  // nobody moves before Hajime; then a stick is a walk at the game's own speed, however often the page sends it
  const { m, say, run, body } = table()
  const ev = run(DUEL.intro + DT, () => say(0, { z: 1, m: 'slab-shot' }))
  assert.deepEqual(ev, [{ k: 'hajime', round: 1 }])
  assert.equal(body(0).z, 0)
  assert.ok(m.ack(0) > 0, 'frames are answered all the same')
  const flood = (): void => { for (let i = 0; i < 12; i++) say(0, { z: 1 }) }
  run(1, flood)
  assert.ok(body(0).z > FIGHT.walk * 0.7 && body(0).z <= FIGHT.walk * 1.01, `${body(0).z} m in a second`)
  // silence: they stop
  const at = body(0).z
  run(2)
  assert.ok(body(0).z - at < FIGHT.walk * 0.9)
  const still = body(0).z
  run(1)
  assert.ok(Math.abs(body(0).z - still) < 1e-6)
}
{
  // old frames do not count twice
  const { m, run } = table()
  run(DUEL.intro + DT)
  m.input(0, [frame(5, { p: true }), frame(5, { p: true }), frame(3, { p: true })])
  assert.equal(kinds(run(1.5), 'punch', 0).length, 1)
  assert.equal(m.ack(0), 5)
}
for (const el of ['earth', 'water', 'fire', 'air'] as const) {
  // Punch held down: the element's whole chain in order, a bigger blow at the end, then from the front again
  const { m, say, run } = table(el, 'earth')
  run(DUEL.intro + DT)
  const steps = (kinds(run(6, () => say(0, { p: true })), 'punch', 0) as (NetEvent & { k: 'punch' })[]).map((e) => e.n)
  assert.deepEqual(steps.slice(0, COMBO_LAST + 2), [0, 1, 2, 3, 4, 0], `${el}: ${steps}`)
  // let go for a while: it starts again with the first
  run(1.5)
  say(0, { p: true })
  assert.deepEqual((kinds(run(0.5), 'punch', 0) as (NetEvent & { k: 'punch' })[]).map((e) => e.n), [0])
  assert.ok(m.sim.fighters[1].hp > 0)
}
{
  // a move: cast, it lands, the health goes; the same button at once is refused (its cool-down)
  const { m, say, run, place } = table('earth', 'fire')
  run(DUEL.intro + DT)
  place(0, -3)
  place(1, 3)
  say(0, { m: 'slab-shot' })
  const ev = run(0.3)
  assert.ok((m.snapshot(0, 0, [], [0, 0], null).cd['slab-shot'] ?? 0) > 0)
  assert.deepEqual(m.snapshot(1, 0, [], [0, 0], null).cd, {}, 'the other one is not told')
  ev.push(...run(1.3))
  assert.equal(kinds(ev, 'cast', 0).length, 1)
  const hit = kinds(ev, 'hit', 0)[0] as NetEvent & { k: 'hit' }
  assert.ok(hit && hit.id === 'slab-shot' && hit.dmg > 5 && hit.guard === null)
  assert.ok(m.sim.fighters[1].hp < FIGHT.health)
  m.sim.fighters[0].state.cd['slab-shot'] = 3
  say(0, { m: 'slab-shot' })
  const no = run(0.8)
  assert.deepEqual(no.filter((e) => e.k === 'cast' || e.k === 'deny'), [{ k: 'deny', by: 0, why: 'cooldown' }])
  assert.equal(m.snapshot(1, 0, no, [0, 0], null).ev.some((e) => e.k === 'deny'), false)
}
{
  // moves of another element are nothing at all
  const { say, run } = table('fire', 'air')
  run(DUEL.intro + DT)
  say(0, { m: 'slab-shot', st: 'ice' })
  assert.deepEqual(run(1), [])
}
{
  // Block: most of it is stopped; from the first moment on it is thrown off altogether
  const blow = (guardFor: number): NetEvent & { k: 'hit' } => {
    const { m, say, run, place } = table('earth', 'earth')
    run(DUEL.intro + DT)
    place(0, -0.8)
    place(1, 0.8)
    assert.equal(kinds(run(guardFor, () => say(1, { g: true })), 'guard', 1).length, 1)
    say(0, { p: true })
    const ev = run(0.5, () => say(1, { g: true }))
    assert.ok(Math.abs(FIGHT.health - m.sim.fighters[1].hp - (ev.find((e) => e.k === 'hit') as NetEvent & { k: 'hit' }).dmg) < 0.01)
    return kinds(ev, 'hit', 0)[0] as NetEvent & { k: 'hit' }
  }
  const late = blow(0.5)
  assert.equal(late.guard, 'block')
  assert.ok(Math.abs(late.dmg - FIGHT.punch.damage * COMBOS.earth[0].damage * BENDING.guard.damage) < 0.01, `${late.dmg}`)
  const crisp = blow(0.05)
  assert.equal(crisp.guard, 'parry')
  assert.equal(crisp.dmg, 0)
}
{
  // a wall stops a slab; its button again sends it off
  const { m, say, run, place } = table('earth', 'water')
  run(DUEL.intro + DT)
  place(0, -4)
  place(1, 4)
  say(1, { m: 'ice-wall' })
  let ev = run(1.2)
  assert.deepEqual(kinds(ev, 'wall', 1), [{ k: 'wall', by: 1, id: 'ice-wall', sent: false }])
  assert.ok(m.snapshot(0, 0, [], [0, 0], null).th.some((t) => t.k === 'icewall' && t.by === 1))
  say(0, { m: 'slab-shot' })
  ev = run(1.5)
  assert.equal(kinds(ev, 'cast', 0).length, 1)
  assert.equal(kinds(ev, 'hit', 0).length, 0)
  assert.equal(m.sim.fighters[1].hp, FIGHT.health)
}
{
  const { say, run, place } = table('earth', 'water')
  run(DUEL.intro + DT)
  place(0, -4)
  place(1, 4)
  say(0, { m: 'stone-wall' })
  run(1.4)
  say(0, { m: 'stone-wall' })
  assert.deepEqual(kinds(run(1.5), 'wall', 0), [{ k: 'wall', by: 0, id: 'stone-wall', sent: true }])
}
{
  // the three stages: jump, a boost up, a flip the way of the stick and no fourth; then the ground pound
  const { m, say, run, place } = table('fire', 'earth')
  run(DUEL.intro + DT)
  place(0, -1)
  place(1, 1)
  say(0, { j: true })
  let ev = run(0.25)
  assert.equal(kinds(ev, 'jump', 0).length, 1)
  say(0, { j: true, x: -1 })
  const low = m.sim.fighters[0].body.y
  ev = run(0.2)
  assert.equal(kinds(ev, 'boost', 0).length, 1)
  assert.equal(kinds(ev, 'flip', 0).length, 0)
  assert.ok(m.sim.fighters[0].body.y > low + 0.8)
  say(0, { j: true, x: -1 })
  ev = run(0.1)
  assert.deepEqual(kinds(ev, 'flip', 0), [{ k: 'flip', by: 0, dir: 'back' }])
  say(0, { j: true })
  ev = run(0.1)
  assert.equal(kinds(ev, 'flip', 0).length + kinds(ev, 'boost', 0).length, 0)
  const was = m.sim.fighters[0].state.stamina
  place(1, -1) // (close by: the stick carried him back)
  say(0, { p: true })
  ev = run(0.6)
  assert.equal(kinds(ev, 'pound', 0).length, 1)
  assert.ok(m.sim.fighters[0].state.stamina < was)
  const hit = kinds(ev, 'hit', 0)[0] as NetEvent & { k: 'hit' }
  assert.ok(hit?.id === 'ground-pound' && hit.dmg > 15)
}
{
  // nobody bends another's element, and a boost alone is enough to pound from
  const { say, run, place } = table('earth', 'water')
  run(DUEL.intro + DT)
  place(0, -4)
  place(1, 4)
  say(0, { m: 'ice-wall' })
  say(1, { m: 'slab-shot' })
  assert.equal(kinds(run(1), 'cast').length, 0)
  say(0, { j: true })
  run(0.25)
  say(0, { j: true })
  run(0.1)
  say(0, { p: true })
  assert.equal(kinds(run(0.6), 'pound', 0).length, 1)
}
{
  // a round ends at no health, the next starts whole; two of three win the match
  const { m, run } = table()
  run(DUEL.intro + 1)
  m.sim.fighters[1].hp = 0
  let ev = run(DT * 2)
  assert.deepEqual(kinds(ev, 'round'), [{ k: 'round', w: 0, wins: [1, 0] }])
  ev = run(DUEL.outro + DUEL.intro + 0.1)
  assert.deepEqual(kinds(ev, 'hajime'), [{ k: 'hajime', round: 2 }])
  assert.equal(m.sim.fighters[1].hp, FIGHT.health)
  m.sim.fighters[1].hp = 0
  run(DUEL.outro + 0.2)
  assert.equal(m.winner, 0)
}
{
  // time up: the healthier one has it. Two who never touch each other do not play for ever: nobody wins
  const a = table('earth', 'fire', 1)
  a.run(DUEL.intro + 1)
  a.m.sim.fighters[0].hp -= 10
  a.run(200)
  assert.equal(a.m.winner, 1)
  const b = table('earth', 'fire', 1)
  b.run(1000)
  assert.equal(b.m.winner, 2)
}
{
  // two bots play whole matches of every pairing, by the rules, to a result
  const els: NetElement[] = ['earth', 'fire', 'water', 'air']
  for (const a of els) for (const b of els) {
    const { m, run } = table({ el: a, bot: 'samurai' }, { el: b, bot: 'samurai' }, 1)
    const ev = run(400)
    assert.ok(m.winner !== null, `${a} v ${b}`)
    assert.ok(kinds(ev, 'hit').length > 3 && kinds(ev, 'deny').length === 0)
    for (const f of m.sim.fighters) assert.ok(Number.isFinite(f.body.x + f.body.z + f.body.y + f.hp))
    assert.ok(JSON.stringify(m.snapshot(0, 0, [], [0, 0], null)).length < 6000)
  }
}

console.log('duel match: walking, moves, cool-downs, block, parry, walls, flip, pound, rounds, bots ok')
