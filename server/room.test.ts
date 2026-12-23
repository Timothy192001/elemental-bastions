// Rooms and the queue on a clock the test winds by hand: who gets in, who gets a bot, and what a dropped connection costs.

import assert from 'node:assert/strict'
import { CLOSE, NET, PROTOCOL, secureBelow, type LobbyServerMsg, type NetElement, type RoomMode, type ServerMsg } from '../src/net/protocol.ts'
import { DUEL } from '../src/game/duel.ts'
import { DuelRoom, ROOM } from './duel-room.ts'
import { Matchmaker, QUICK_CODE } from './matchmaker.ts'
import type { Clock, Peer } from './link.ts'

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
  run(seconds: number, each?: () => void): void {
    const end = this.t + seconds * 1000
    let ping = this.t
    while (this.t < end) {
      const next = Math.min(end, ...[...this.jobs].map((j) => j.at))
      this.t = Math.max(this.t, next)
      for (const j of [...this.jobs]) if (this.jobs.has(j) && j.at <= this.t) {
        j.at += j.ms
        j.fn()
      }
      if (each && this.t - ping >= 1000) {
        ping = this.t
        each()
      }
    }
  }
}

interface Host { open(p: Peer): void; message(p: Peer, raw: unknown): void; closed(p: Peer): void }

/** A page's connection: what it was told, and how it was closed. */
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
    if (!this.shut) this.host.message(this, JSON.stringify(m))
  }
  ping(): void {
    this.say({ t: 'ping', c: 1, r: 30 })
  }
  /** the line goes dead */
  cut(): void {
    this.shut = 1006
    this.host.closed(this)
  }
  last<K extends M['t']>(t: K): (M & { t: K }) | undefined {
    return this.got.filter((m) => m.t === t).pop() as (M & { t: K }) | undefined
  }
}
type RoomPage = Page<ServerMsg>

function room(mode: RoomMode = 'friend') {
  const clock = new HandClock()
  const s = { done: false }
  const r = new DuelRoom('ABCD23', { clock, rand: secureBelow, onDone: () => (s.done = true) })
  const pages: RoomPage[] = []
  const join = (o: { el?: NetElement; create?: boolean; token?: string; v?: number; mode?: RoomMode } = {}): RoomPage => {
    const p: RoomPage = new Page<ServerMsg>(r)
    pages.push(p)
    p.say({ t: 'hello', v: o.v ?? PROTOCOL, name: `P${pages.length}`, el: o.el ?? 'earth', mode: o.mode ?? mode, create: o.create ?? false, rounds: 1, token: o.token ?? '' })
    return p
  }
  const run = (seconds: number): void => clock.run(seconds, () => pages.forEach((p) => p.ping()))
  return { clock, r, join, run, s }
}
const token = (p: RoomPage): string => p.last('welcome')!.token

{
  // a friend's room: the wrong code, the right one, a third person, an old page
  const { join, s } = room()
  const lost = join()
  assert.equal(lost.last('refused')?.why, 'no-room')
  assert.equal(lost.shut, CLOSE.refused)
  assert.ok(s.done, 'an empty room does not stay')
  const t = room()
  const a = t.join({ create: true })
  assert.equal(a.last('roster')?.phase, 'waiting')
  assert.equal(t.join({ create: true }).last('refused')?.why, 'taken')
  assert.equal(t.join({ v: PROTOCOL + 1 }).last('refused')?.why, 'version')
  t.run(30)
  assert.equal(t.r.phase, 'waiting', 'no bot walks in on friends')
  const b = t.join({ el: 'water' })
  assert.equal(t.r.phase, 'playing')
  assert.deepEqual(b.last('roster')?.seats.map((x) => [x.name, x.el, x.bot, x.on]), [['P1', 'earth', false, true], ['P4', 'water', false, true]])
  assert.equal(t.join().last('refused')?.why, 'full')
  t.run(DUEL.intro + 0.5)
  assert.equal(a.last('snap')?.ph, 'fight')
  assert.equal(a.last('snap')?.ping[0], 30)
  const n = b.got.filter((m) => m.t === 'snap').length
  t.run(2)
  assert.ok(Math.abs(b.got.filter((m) => m.t === 'snap').length - n - 2 * NET.snapHz) <= 2)
}
{
  // the one who invites goes off to send the link, the friend is quicker: it begins when both are there
  const { r, join, run } = room()
  const a = join({ create: true })
  a.cut()
  run(120)
  const b = join()
  assert.equal(r.phase, 'waiting')
  assert.equal(b.last('roster')?.seats[0].on, false)
  const a2 = join({ create: true, token: token(a) })
  assert.equal(a2.last('welcome')?.resumed, true)
  assert.equal(r.phase, 'playing')
}
{
  // away in a fight: it stands still; back: it goes on where it was; the absences add up to a defeat
  const { r, join, run } = room()
  const a = join({ create: true })
  const b = join({ el: 'fire' })
  run(DUEL.intro + 2)
  a.cut()
  const t = r.match!.sim.time
  run(12)
  assert.equal(r.match!.sim.time, t)
  assert.deepEqual(b.last('snap')?.hold, { who: 0, left: 8 })
  const a2 = join({ token: token(a) })
  assert.deepEqual([a2.last('welcome')?.seat, a2.last('welcome')?.resumed], [0, true])
  run(ROOM.breath + 1)
  assert.ok(r.match!.sim.time > t && !b.last('snap')?.hold)
  a2.cut()
  run(NET.grace - 12 - 1)
  assert.equal(r.phase, 'playing')
  run(1.5)
  assert.deepEqual([b.last('over')?.w, b.last('over')?.why], [1, 'forfeit'])
}
{
  // a second tab with the same seat: the first one is told, and does not end the match by closing
  const { r, join, run } = room()
  const a = join({ create: true })
  join()
  run(3)
  const a2 = join({ token: token(a) })
  assert.equal(a.shut, CLOSE.replaced)
  r.closed(a)
  run(ROOM.breath + 0.5)
  assert.equal(a2.last('snap')?.hold, null)
}
{
  // leaving is losing; then the other one leaves too and the room is gone, its clock stopped
  const { clock, join, run, s } = room()
  const a = join({ create: true })
  const b = join()
  run(3)
  a.say({ t: 'leave' })
  assert.deepEqual([b.last('over')?.w, b.last('over')?.why], [1, 'left'])
  assert.equal(b.last('roster')?.seats[0].on, false)
  b.say({ t: 'rematch' })
  run(2)
  b.say({ t: 'leave' })
  assert.ok(s.done && clock.idle)
}
{
  // both gone: nobody wins, nothing stays behind
  const { clock, join, run, s } = room()
  const a = join({ create: true })
  const b = join()
  run(3)
  a.cut()
  b.cut()
  run(NET.grace + 1)
  assert.ok(s.done && clock.idle)
}
{
  // a rematch, when both want one: a new match, and input goes on counting
  const { r, join, run } = room()
  const a = join({ create: true })
  const b = join()
  a.say({ t: 'input', f: [{ s: 500, x: 0, z: 0 }] })
  run(DUEL.intro + 1)
  r.match!.sim.fighters[0].hp = 0
  run(DUEL.outro + 0.5)
  assert.deepEqual([a.last('over')?.w, a.last('over')?.why, r.phase], [1, 'rounds', 'over'])
  a.say({ t: 'rematch' })
  assert.deepEqual(b.last('rematch')?.want, [true, false])
  b.say({ t: 'rematch' })
  assert.equal(r.phase, 'playing')
  run(0.2)
  assert.equal(a.last('snap')?.ack, 500)
}
{
  // a quick match whose other half never comes; one whose first half has gone again
  const { r, join, run } = room('quick')
  const a = join({ create: true })
  run(ROOM.arrive - 1)
  assert.equal(r.phase, 'waiting')
  run(1.5)
  assert.equal(r.phase, 'playing')
  assert.equal(a.last('roster')?.seats[1].bot, true)
  const t = room('quick')
  t.join({ create: true }).cut()
  t.run(2)
  const b = t.join({ create: true })
  t.run(ROOM.arrive + 0.5)
  assert.deepEqual([b.last('welcome')?.seat, t.r.phase, b.last('roster')?.seats[1].bot], [0, 'playing', true])
  assert.equal(room('quick').join({ token: 'old' }).last('refused')?.why, 'gone')
}
{
  // connections that say nothing, and ones that never stop talking
  const { clock, r } = room()
  const mute: RoomPage = new Page<ServerMsg>(r)
  clock.run(ROOM.hello + 0.5)
  assert.equal(mute.shut, CLOSE.silent)
  const t = room()
  const a = t.join({ create: true })
  const b = t.join()
  t.clock.run(ROOM.silent + 1, () => b.ping())
  assert.equal(a.shut, CLOSE.silent, 'a line that has gone dead without closing')
  assert.equal(b.last('snap')?.hold?.who, 0)
  for (let i = 0; i < 400; i++) b.say({ t: 'input', f: [] })
  assert.equal(b.shut, CLOSE.flood)
  // rubbish is ignored
  const u = room()
  const c = u.join({ create: true })
  for (const x of ['', '{', null, 5, '{"t":"input","f":[{"s":1}]}', '{"t":"over","w":0}']) u.r.message(c, x)
  assert.equal(c.shut, 0)
}

// ---- the queue

{
  const clock = new HandClock()
  const q = new Matchmaker({ clock, rand: secureBelow })
  const join = (name: string): Page<LobbyServerMsg> => {
    const p = new Page<LobbyServerMsg>(q)
    p.say({ t: 'queue', v: PROTOCOL, name, el: 'air' })
    return p
  }
  const a = join('Ann')
  assert.equal(a.last('queued')?.wait, 10)
  clock.run(4)
  const b = join('Ben')
  const m = a.last('matched')!
  assert.deepEqual([m.mode, m.foe, m.room.length], ['quick', 'Ben', QUICK_CODE])
  assert.deepEqual(b.last('matched'), { ...m, foe: 'Ann' })
  assert.equal(a.shut, CLOSE.bye)
  assert.ok(clock.idle, 'an empty queue costs nothing')
  // alone: a bot after ten seconds, and not before
  const c = join('Cat')
  clock.run(9.5)
  assert.equal(c.last('matched'), undefined)
  clock.run(0.7)
  assert.equal(c.last('matched')?.mode, 'bot')
  // somebody who went away is not matched
  const d = join('Dan')
  d.cut()
  const e = join('Eve')
  assert.equal(e.last('matched'), undefined)
  assert.equal(q.waiting, 1)
}

console.log('duel room: seats, friends, forfeits, reconnects, rematch, bots, queue ok')
