// The siege queue and rooms: first on a clock the test winds by hand, then on a real port with real WebSockets.

import assert from 'node:assert/strict'
import { WebSocket } from 'ws'
import { CLOSE, NET, secureBelow } from '../../src/net/protocol.ts'
import type { Clock, Peer } from '../link.ts'
import type { PartyConnection } from '../party.ts'
import {
  BAND, QUEUE, SIEGE_PROTOCOL, SIEGE_ROOM, STAND_IN, SiegeQueue, SiegeRoom, TROPHIES, bandAfter, parseQueue, parseSiege, standInSim, trophyChange,
  type QueueServerMsg, type SiegeCommand, type SiegeOver, type SiegeRole, type SiegeRoomOptions, type SiegeServerMsg, type SiegeSim, type StandInState,
} from './index.ts'
import { startSiegeServer } from './node.ts'
import SiegeLobbyParty from './party-lobby.ts'
import SiegeParty from './party-room.ts'

class HandClock implements Clock {
  t = 1000
  private jobs = new Set<{ ms: number; at: number; fn: () => void }>()
  now(): number {
    return this.t
  }
  every(ms: number, fn: () => void): () => void {
    const j = { ms, at: this.t + ms, fn }
    this.jobs.add(j)
    return () => void this.jobs.delete(j)
  }
  get idle(): boolean {
    return this.jobs.size === 0
  }
  /** `pages` ping once a second, as real ones do. */
  run(seconds: number, ...pages: Page<{ t: string }>[]): void {
    const end = this.t + seconds * 1000
    let ping = this.t
    while (this.t < end) {
      this.t = Math.max(this.t, Math.min(end, ...[...this.jobs].map((j) => j.at)))
      for (const j of [...this.jobs]) if (this.jobs.has(j) && j.at <= this.t) {
        j.at += j.ms
        j.fn()
      }
      if (this.t - ping >= 1000) {
        ping = this.t
        for (const p of pages) if (!p.shut) p.say({ t: 'ping', c: 1 })
      }
    }
  }
}

interface Host { open(p: Peer): void; message(p: Peer, raw: unknown): void; closed(p: Peer): void }

class Page<M extends { t: string }> implements Peer {
  got: M[] = []
  shut = 0
  private readonly host: Host
  constructor(host: Host) {
    this.host = host
    host.open(this)
  }
  send(text: string): void {
    assert.equal(this.shut, 0)
    this.got.push(JSON.parse(text) as M)
  }
  close(code: number): void {
    this.shut = code
  }
  say(m: object): void {
    this.host.message(this, JSON.stringify(m))
  }
  /** the cable is pulled */
  cut(): void {
    this.shut = 1006
    this.host.closed(this)
  }
  all<K extends M['t']>(t: K): (M & { t: K })[] {
    return this.got.filter((m) => m.t === t) as (M & { t: K })[]
  }
  last<K extends M['t']>(t: K): M & { t: K } {
    const m = this.all(t).at(-1)
    assert.ok(m, `never heard '${t}'`)
    return m
  }
}

const who = (role: SiegeRole, trophies = 500) => ({ v: SIEGE_PROTOCOL, role, name: role === 'attack' ? 'Ren' : 'Aya', faction: role === 'attack' ? 'flame' : 'stone', trophies })

// ---- trophies --------------------------------------------------------------------------------------------------------
{
  assert.equal(bandAfter(0), BAND.start)
  assert.equal(bandAfter(BAND.every - 0.01), BAND.start)
  assert.equal(bandAfter(BAND.every), BAND.start + BAND.step)
  assert.equal(bandAfter(1e6), BAND.most)
  assert.deepEqual(trophyChange(500, 500), { win: TROPHIES.even, lose: TROPHIES.even })
  assert.ok(trophyChange(300, 500).win > trophyChange(500, 300).win)
  assert.equal(trophyChange(0, 5000).win, TROPHIES.most)
  assert.equal(trophyChange(5000, 0).win, TROPHIES.least)
  assert.equal(trophyChange(10, 4).lose, 4)
}

// ---- what a page may send ---------------------------------------------------------------------------------------------
{
  const q = parseQueue(JSON.stringify({ t: 'queue', ...who('attack', -5), name: '<b>Ren</b>' }))
  assert.ok(q?.t === 'queue' && q.trophies === 0 && !q.name.includes('<'))
  for (const bad of [null, '{', '[]', JSON.stringify({ t: 'queue', ...who('attack'), role: 'watch' }), JSON.stringify({ t: 'queue', ...who('attack'), faction: 'toString' }), JSON.stringify({ t: 'queue', ...who('attack'), trophies: '9' }), 'x'.repeat(NET.maxMessage + 1)]) assert.equal(parseQueue(bad), null)
  const order = (c: unknown, s: unknown = 1): unknown => parseSiege(JSON.stringify({ t: 'command', s, c }))
  assert.deepEqual(order({ command: 'attack-wall', target: 'left', squads: ['squad-1'], x: 1, junk: 1 }), { t: 'command', s: 1, c: { command: 'attack-wall', target: 'left', squads: ['squad-1'], x: 1 } })
  for (const bad of [null, {}, { command: '' }, { command: 'a', squads: 'x' }, { command: 'a', squads: Array(99).fill('q') }, { command: 'a', lane: 3 }, { command: 'a', x: 'far' }]) assert.equal(order(bad), null)
  assert.equal(order({ command: 'a' }, 0), null)
  assert.equal(order({ command: 'a' }, 1.5), null)
}

// ---- the queue --------------------------------------------------------------------------------------------------------
{
  const clock = new HandClock()
  const queue = new SiegeQueue({ clock, rand: secureBelow })
  const page = (role: SiegeRole, trophies?: number): Page<QueueServerMsg> => {
    const p = new Page<QueueServerMsg>(queue)
    p.say({ t: 'queue', ...who(role, trophies) })
    return p
  }
  // two attackers never meet; a defender gets the nearer of them, and both the same room
  const far = page('attack', 420)
  const near = page('attack', 490)
  assert.equal(queue.waiting('attack'), 2)
  assert.equal(far.last('queued').band, BAND.start)
  const def = page('defend', 500)
  const m = def.last('matched')
  assert.equal(m.role, 'defend')
  assert.deepEqual(m.rival, { name: 'Ren', faction: 'flame', trophies: 490 })
  assert.equal(near.last('matched').room, m.room)
  assert.equal(near.last('matched').rival.trophies, 500)
  assert.equal(near.shut, CLOSE.bye)
  assert.equal(queue.waiting(), 1)

  // too far apart at first; the band widens until they meet
  const strong = page('defend', 420 + 250)
  assert.equal(strong.all('matched').length, 0)
  clock.run(2 * BAND.every - 1, far, strong)
  assert.equal(strong.all('matched').length, 0)
  assert.equal(strong.last('queued').band, BAND.start + BAND.step)
  clock.run(1.5, far, strong)
  assert.equal(strong.last('matched').room, far.last('matched').room)
  assert.equal(queue.waiting(), 0)

  // nobody near enough: the computer
  const alone = page('attack', 100)
  const other = page('defend', 5000)
  clock.run(QUEUE.aiAfter - 0.5, alone, other)
  assert.equal(alone.all('ai').length, 0)
  clock.run(1, alone, other)
  assert.deepEqual(alone.last('ai'), { t: 'ai', role: 'attack', why: 'no-rival' })
  assert.equal(other.last('ai').role, 'defend')
  assert.equal(alone.all('matched').length, 0)

  // one who hung up is nobody's rival, a silent one is dropped, an old page is told
  page('attack').cut()
  assert.equal(page('defend').all('matched').length, 0)
  clock.run(QUEUE.silent + 1)
  assert.equal(queue.waiting(), 0)
  const old = new Page<QueueServerMsg>(queue)
  old.say({ t: 'queue', ...who('attack'), v: 0 })
  assert.equal(old.last('refused').why, 'version')
  assert.equal(old.shut, CLOSE.refused)
  assert.ok(clock.idle, 'an empty queue does not tick')
}

// ---- a room ----------------------------------------------------------------------------------------------------------
type RoomPage = Page<SiegeServerMsg>
function room(more: Partial<SiegeRoomOptions> = {}) {
  const clock = new HandClock()
  const results: SiegeOver[] = []
  let done = 0
  const r = new SiegeRoom('TEST', { clock, rand: secureBelow, onDone: () => done++, onResult: (o) => results.push(o), ...more })
  const join = (role: SiegeRole, token = '', trophies = 500): RoomPage => {
    const p: RoomPage = new Page<SiegeServerMsg>(r)
    p.say({ t: 'hello', ...who(role, trophies), token, loadout: { role } })
    return p
  }
  return { clock, r, results, join, done: () => done }
}
const state = (p: RoomPage): StandInState => p.last('snap').state as StandInState
const events = (p: RoomPage) => p.all('snap').flatMap((s) => s.ev)
const order = (p: RoomPage, s: number, c: SiegeCommand): void => p.say({ t: 'command', s, c })

{
  const { clock, r, results, join, done } = room()
  const a = join('attack', '', 480)
  assert.equal(a.last('roster').phase, 'waiting')
  order(a, 1, { command: 'attack-wall', target: 'middle' })
  assert.equal(a.last('ack').why, 'not-now')
  const twin = join('attack')
  assert.equal(twin.last('refused').why, 'full')
  const d = join('defend', '', 520)
  assert.equal(r.phase, 'playing')
  assert.deepEqual(d.last('roster').seats.map((s) => [s.role, s.name, s.on]), [['attack', 'Ren', true], ['defend', 'Aya', true]])

  // orders reach both sides, each side has its own, and what they do is the server's
  order(a, 2, { command: 'attack-wall', target: 'middle' })
  assert.equal(a.last('ack').why, null)
  order(d, 1, { command: 'attack-wall', target: 'left' })
  assert.equal(d.last('ack').why, 'bad-request')
  clock.run(1, a, d)
  assert.deepEqual(events(d), [{ k: 'command', by: 'attack', c: { command: 'attack-wall', target: 'middle' } }])
  assert.ok(state(d).walls.middle < STAND_IN.wall)
  order(d, 2, { command: 'volley', target: 'squad-1' })
  clock.run(0.2, a, d)
  assert.ok(events(a).some((e) => e.k === 'sim' && (e.e as { type: string }).type === 'volley'))
  assert.equal(state(a).squads[0].soldiers, STAND_IN.squad - STAND_IN.volley)
  // an order heard already is not carried out again
  const acks = d.all('ack').length
  order(d, 2, { command: 'volley', target: 'squad-1' })
  assert.equal(d.all('ack').length, acks)

  // a lost connection: all stands still, the seat is kept, and it goes on after a breath
  const at = a.last('snap').at
  const token = d.last('welcome').token
  d.cut()
  clock.run(5, a)
  assert.equal(a.last('snap').at, at)
  assert.equal(a.last('snap').hold?.who, 'defend')
  order(a, 3, { command: 'regroup' })
  assert.equal(a.last('ack').why, 'not-now')
  assert.equal(join('defend', 'made-up').last('refused').why, 'gone')
  const d2 = join('defend', token)
  assert.ok(d2.last('welcome').resumed)
  assert.equal(d2.last('welcome').ack, 2)
  clock.run(2, a, d2)
  assert.ok(a.last('snap').at > at && a.last('snap').hold === null)

  // the breach, the core, the result: the same for both, once
  clock.run(60, a, d2)
  assert.equal(r.phase, 'over')
  const over = a.last('over')
  assert.deepEqual(over, d2.last('over'))
  assert.equal(over.winner, 'attack')
  assert.equal(over.why, 'siege')
  assert.deepEqual(over.trophies, { attack: { change: 32, total: 512 }, defend: { change: -32, total: 488 } })
  assert.equal(results.length, 1)
  assert.equal(state(d2).core, 0)
  order(a, 9, { command: 'regroup' })
  assert.equal(a.last('ack').why, 'not-now')
  // who comes back late still hears it
  d2.cut()
  assert.deepEqual(join('defend', token).last('over'), over)
  a.say({ t: 'leave' })
  clock.run(SIEGE_ROOM.over + 1)
  assert.equal(done(), 1)
  assert.ok(clock.idle, 'a finished room does not tick')
}
{
  // the walls hold until the time is up
  const { clock, join } = room()
  const [a, d] = [join('attack'), join('defend')]
  clock.run(STAND_IN.seconds + 1, a, d)
  assert.equal(a.last('over').winner, 'defend')
}
{
  // away too long loses, however often they come back in between
  const { clock, join, results } = room()
  const [a, d] = [join('attack'), join('defend')]
  const token = a.last('welcome').token
  let on = a
  for (let i = 0; i < 40 && !results.length; i++) {
    on.cut()
    clock.run(0.5, d)
    if (!results.length) on = join('attack', token)
    clock.run(0.1, d, on)
  }
  assert.equal(d.last('over').winner, 'defend')
  assert.equal(d.last('over').why, 'forfeit')
}
{
  // both away: nobody wins and no trophies move
  const { clock, join, results } = room()
  join('attack').cut()
  const [a, d] = [join('attack'), join('defend')]
  assert.equal(a.last('refused').why, 'full')
  clock.run(SIEGE_ROOM.arrive + 0.5, d)
  assert.equal(d.last('ai').why, 'no-show')
  assert.equal(results.length, 0)
  const two = room()
  const [b, e] = [two.join('attack'), two.join('defend')]
  b.cut()
  e.cut()
  two.clock.run(NET.grace + 1)
  assert.equal(two.results[0].winner, null)
  assert.equal(two.results[0].why, 'void')
  assert.equal(two.results[0].trophies.attack.change, 0)
}
{
  // leaving: before the siege the other one gets the computer, in it the win
  const one = room()
  const a = one.join('attack')
  a.say({ t: 'leave' })
  assert.equal(one.done(), 1)
  const { join, done } = room()
  const [b, d] = [join('attack'), join('defend')]
  const token = b.last('welcome').token
  b.say({ t: 'leave' })
  assert.equal(d.last('over').why, 'left')
  assert.equal(d.last('over').winner, 'defend')
  assert.equal(join('attack', token).last('refused').why, 'gone')
  d.say({ t: 'leave' })
  assert.equal(done(), 1)
}
{
  // a connection that says nothing, and one that says too much
  const { clock, r, join, done } = room()
  const mute: RoomPage = new Page<SiegeServerMsg>(r)
  clock.run(SIEGE_ROOM.hello + 0.5)
  assert.equal(mute.shut, CLOSE.silent)
  assert.equal(done(), 1)
  assert.equal(join('attack').shut, CLOSE.bye)
  const two = room()
  const loud = two.join('attack')
  for (let i = 0; i < 300 && !loud.shut; i++) loud.say({ t: 'ping', c: i })
  assert.equal(loud.shut, CLOSE.flood)
}
{
  // another simulation: it gets both loadouts, shows each side its own view, and may break without taking the room down
  let broken = false
  const errors: unknown[] = []
  let loadouts: unknown[] = []
  const { clock, join } = room({
    onError: (e) => errors.push(e),
    makeSim: ({ sides }): SiegeSim => {
      loadouts = [sides.attack.loadout, sides.defend.loadout]
      return {
        command: () => null,
        step: () => {
          if (broken) throw new Error('broken')
          return []
        },
        snapshot: (role) => ({ for: role }),
        outcome: () => null,
      }
    },
  })
  const [a, d] = [join('attack'), join('defend')]
  assert.deepEqual(loadouts, [{ role: 'attack' }, { role: 'defend' }])
  assert.deepEqual([a.last('snap').state, d.last('snap').state], [{ for: 'attack' }, { for: 'defend' }])
  broken = true
  clock.run(0.2, a, d)
  assert.equal(errors.length, 1)
  assert.equal(a.last('over').why, 'void')
  const sad = room({ makeSim: () => { throw new Error('no') } })
  sad.join('attack')
  assert.equal(sad.join('defend').last('over').why, 'void')
  // a simulation that never ends is ended
  const long = room({ makeSim: () => ({ ...standInSim(), outcome: () => null }) })
  const [e, f] = [long.join('attack'), long.join('defend')]
  long.clock.run(SIEGE_ROOM.longest + 1, e, f)
  assert.equal(e.last('over').why, 'time')
}

// ---- PartyKit ----------------------------------------------------------------------------------------------------------
{
  const conn = (id: string) => {
    const got: { t: string; room?: string }[] = []
    const c: PartyConnection = { id, send: (s) => void got.push(JSON.parse(s)), close: () => {} }
    return { c, got }
  }
  const lobby = new SiegeLobbyParty()
  const [a, d] = [conn('a'), conn('d')]
  for (const [p, role] of [[a, 'attack'], [d, 'defend']] as const) {
    lobby.onConnect(p.c)
    lobby.onMessage(JSON.stringify({ t: 'queue', ...who(role) }), p.c)
  }
  const code = a.got.at(-1)!.room!
  assert.equal(d.got.at(-1)!.room, code)
  const party = new SiegeParty({ id: code })
  const [b, e] = [conn('b'), conn('e')]
  for (const [p, role] of [[b, 'attack'], [e, 'defend']] as const) {
    party.onConnect(p.c)
    party.onMessage(JSON.stringify({ t: 'hello', ...who(role), token: '' }), p.c)
  }
  assert.ok(b.got.some((m) => m.t === 'snap'))
  for (const p of [b, e]) {
    party.onMessage(JSON.stringify({ t: 'leave' }), p.c)
    party.onClose(p.c)
  }
}

// ---- two clients on a real server: matched, orders and events both ways, one result ---------------------------------------
{
  const server = await startSiegeServer({ port: 0, host: '127.0.0.1', pace: 4, aiAfter: 1 })
  const base = `ws://127.0.0.1:${server.port}/parties`
  type Msg = QueueServerMsg | SiegeServerMsg
  const dial = async (path: string, hello: object) => {
    const ws = new WebSocket(`${base}/${path}`)
    const got: Msg[] = []
    ws.on('message', (m) => void got.push(JSON.parse(m.toString()) as Msg))
    await new Promise((ok, bad) => ws.once('open', ok).once('error', bad))
    const say = (m: object): void => ws.send(JSON.stringify(m))
    say(hello)
    const hear = async <K extends Msg['t']>(t: K, fits: (m: Msg & { t: K }) => boolean = () => true): Promise<Msg & { t: K }> => {
      const end = Date.now() + 15000
      for (;;) {
        const m = got.find((e) => e.t === t && fits(e as Msg & { t: K }))
        if (m) return m as Msg & { t: K }
        assert.ok(Date.now() < end, `waited for '${t}'`)
        await new Promise((r) => setTimeout(r, 10))
      }
    }
    return { ws, say, hear }
  }
  try {
    const [qa, qd] = [await dial('siegelobby/all', { t: 'queue', ...who('attack') }), await dial('siegelobby/all', { t: 'queue', ...who('defend') })]
    const code = (await qa.hear('matched')).room
    assert.equal((await qd.hear('matched')).room, code)
    const a = await dial(`siege/${code}`, { t: 'hello', ...who('attack'), token: '' })
    const d = await dial(`siege/${code}`, { t: 'hello', ...who('defend'), token: '' })
    await a.hear('snap')
    a.say({ t: 'command', s: 1, c: { command: 'attack-wall', target: 'right' } })
    await d.hear('snap', (s) => s.ev.some((e) => e.k === 'command' && e.by === 'attack'))
    d.say({ t: 'command', s: 1, c: { command: 'volley', target: 'squad-2' } })
    await a.hear('snap', (s) => s.ev.some((e) => e.k === 'command' && e.by === 'defend'))
    await d.hear('snap', (s) => s.ev.some((e) => e.k === 'sim' && (e.e as { type: string }).type === 'breach'))
    // (a ping each second would come from a page; this siege is shorter than `silent`)
    const over = await a.hear('over')
    assert.equal(over.winner, 'attack')
    assert.deepEqual(await d.hear('over'), over)
    assert.equal(server.host.rooms.size, 1)

    const alone = await dial('siegelobby/all', { t: 'queue', ...who('defend') })
    assert.equal((await alone.hear('ai')).why, 'no-rival')
    await assert.rejects(dial('main/ABCDEF', {}))
  } finally {
    await server.close()
  }
}

console.log('siege rooms: ok')
