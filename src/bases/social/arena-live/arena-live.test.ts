// Visitors of one hangout on a channel in memory, fighting with the page's own duel client in the duel server's own
// rooms (sped up): challenge to rematch, two at a time and six, watching, walking out, and what must not get in.
import assert from 'node:assert/strict'
import { DuelRoom } from '../../../../server/duel-room.ts'
import { wallClock, type Peer } from '../../../../server/link.ts'
import { DuelClient, type Socket } from '../../../net/client.ts'
import type { SnapMsg } from '../../../net/protocol.ts'
import { toElement, type FactionId } from '../../core/index.ts'
import { followDuel, type StartDuel } from './duel-link.ts'
import { ArenaLive, LIVE, type LiveChannel, type LiveMatch, type LivePlayer } from './live.ts'
import { parseLive, readSnap, type LiveMsg } from './messages.ts'
import { LIVE_PAY, newLedger, normalizeLedger, payLive, teamWinner, type LiveReward } from './rewards.ts'

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
async function until(what: string, f: () => unknown, seconds = 20): Promise<void> {
  const end = Date.now() + seconds * 1000
  while (!f()) {
    if (Date.now() > end) throw new Error(`waited ${seconds} s for: ${what}`)
    await sleep(5)
  }
}

// ---- the duel server, in memory ---------------------------------------------------------------------------------------

const rooms = new Map<string, DuelRoom>()

function roomSocket(url: string): Socket {
  const code = url.split('/').pop()!
  let room = rooms.get(code)
  if (!room) {
    const made: DuelRoom = new DuelRoom(code, { clock: wallClock, rand: (n) => Math.floor(Math.random() * n), pace: 6, onDone: () => void rooms.delete(code) })
    rooms.set(code, (room = made))
  }
  const at = room
  let up = true
  const end = (c: number): void => {
    if (!up) return
    up = false
    s.readyState = 3
    queueMicrotask(() => {
      at.closed(peer)
      s.onclose?.({ code: c })
    })
  }
  const peer: Peer = { send: (data) => void queueMicrotask(() => s.onmessage?.({ data })), close: end }
  const s: Socket = { readyState: 0, send: (m) => at.message(peer, m), close: (c = 1000) => end(c), onopen: null, onmessage: null, onclose: null, onerror: null }
  setTimeout(() => {
    if (!up) return
    s.readyState = 1
    at.open(peer)
    s.onopen?.()
  })
  return s
}

// ---- the visitors -----------------------------------------------------------------------------------------------------

class Hangout {
  readonly pages = new Map<string, Visitor>()
  /** everything said, for the tests */
  readonly log: { from: string; to: string | null; m: LiveMsg }[] = []
  send(from: string, to: string | null, m: LiveMsg): void {
    this.log.push({ from, to, m })
    const text = JSON.stringify(m)
    for (const p of [...this.pages.values()]) if (p.me.id !== from && (to === null || to === p.me.id)) queueMicrotask(() => p.got?.(from, JSON.parse(text)))
  }
}

class Visitor {
  readonly me: LivePlayer
  readonly live: ArenaLive
  readonly paid: LiveReward[] = []
  got: ((from: string, m: unknown) => void) | null = null
  client: DuelClient | null = null
  /** fights back; otherwise stands there and takes it */
  brave = false
  duels = 0
  ahead = 0
  free = true
  private readonly h: Hangout
  private readonly beat: ReturnType<typeof setInterval>
  constructor(h: Hangout, id: string, faction: FactionId, brave = false, noShow = false) {
    this.h = h
    this.me = { id, name: id.toUpperCase(), faction, level: 10 }
    this.brave = brave
    h.pages.set(id, this)
    const channel: LiveChannel = {
      me: this.me,
      others: () => [...h.pages.values()].filter((p) => p !== this).map((p) => p.me),
      send: (to, m) => h.send(id, to, m),
      listen: (got) => ((this.got = got), () => (this.got = null)),
    }
    const startDuel: StartDuel = (job) => {
      this.duels++
      if (noShow) return { close: () => {} }
      this.client = new DuelClient({ server: 'mem:', name: job.me.name, el: toElement(job.me.faction), socket: roomSocket })
      return followDuel(this.client, job, () => this.client?.leave())
    }
    this.live = new ArenaLive({ channel, startDuel, onReward: (r) => this.paid.push(r), free: () => this.free, now: () => performance.now() + this.ahead, day: () => 'today' })
    let i = 0
    this.beat = setInterval(() => {
      if (++i % 10 === 0) this.live.tick()
      const v = this.client?.state === 'playing' ? this.client.view() : null
      if (!v || !this.brave || v.snap.ph !== 'fight') return
      const [a, b] = [v.f[this.client!.seat], v.f[1 - this.client!.seat]]
      const d = Math.hypot(b.x - a.x, b.z - a.z) || 1
      const held = this.client!.input.held
      held.x = d > 1.5 ? (b.x - a.x) / d : 0
      held.z = d > 1.5 ? (b.z - a.z) / d : 0
      if (d < 1.9) this.client!.input.punch()
    }, 16)
  }
  get mine(): LiveMatch {
    return this.live.mine!
  }
  go(): void {
    clearInterval(this.beat)
    this.h.pages.delete(this.me.id)
    this.live.destroy()
    this.client?.leave()
  }
}

// ---- rules ------------------------------------------------------------------------------------------------------------

function rules(): void {
  const l = (w: 0 | 1 | 2, a = 0, b = 0) => ({ w, wins: [a, b] as [number, number] })
  assert.equal(teamWinner([l(1, 1, 2)]), 1)
  assert.equal(teamWinner([l(0, 2, 1), l(1, 0, 2)]), 1, 'one duel each: rounds decide')
  assert.equal(teamWinner([l(0, 2, 0), l(1, 0, 2)]), 2)
  assert.equal(teamWinner([l(0, 2, 1), l(0, 2, 1), l(1, 0, 2)]), 0)

  let ledger = newLedger()
  const pay = (day: string, foe: string) => {
    const p = payLive(ledger, day, { matchId: 'm', size: '1v1', outcome: 'win', foes: [{ id: foe, level: 999 }] })
    ledger = normalizeLedger(JSON.parse(JSON.stringify(p.ledger)))
    return p.reward
  }
  for (let i = 0; i < LIVE_PAY.perFoe; i++) assert.equal(pay('a', 'x').points, 15)
  assert.deepEqual([pay('a', 'x').points, pay('a', 'x').capped, pay('a', 'y').points, pay('b', 'x').points], [0, true, 15, 15])
  assert.equal(pay('b', '__proto__').points, 15)
  assert.equal(pay('b', 'z').activity.foeLevel, 50)
  assert.deepEqual(normalizeLedger({ day: 3, foes: { a: 'x', b: 2 } }), { day: '', foes: { b: 2 } })
}

function wire(): void {
  const bad: unknown[] = [
    null, 'x', [], {}, { t: 'ask' }, { t: 'yes' }, { t: 'yes', id: 'x'.repeat(65) },
    { t: 'ask', id: 'm', size: '2v2', rounds: 3, teams: [['a', 'b'], ['a', 'c']] }, { t: 'ask', id: 'm', size: '1v1', rounds: 2, teams: [['a'], ['b']] },
    { t: 'ask', id: 'm', size: 'training', rounds: 3, teams: [['a'], ['b']] }, { t: 'go', id: 'm', n: 0 }, { t: 'open', id: 'm', n: 1, code: '../x' },
    { t: 'done', id: 'm', n: 1, lane: 3, r: null }, { t: 'done', id: 'm', n: 1, lane: 0, r: { w: 7, wins: [0, 0] } }, { t: 'done', id: 'm', n: 1, lane: 0 },
    { t: 'snap', id: 'm', n: 1, lane: 0, s: { ms: 1, f: [{}], th: [], ev: [] } }, { t: 'snap', id: 'm', n: 1, lane: 0, s: { ms: 1, f: [{}, null], th: [], ev: [] } },
  ]
  for (const m of bad) assert.equal(parseLive(m), null, JSON.stringify(m))
  const s = readSnap({ ms: 1, f: [{ x: 1e300, hp: 'x' }, {}], th: [{ k: 'iceline', len: Infinity, el: 'mud' }, { len: 1e12 }], ev: [null, { k: 'nope' }, { k: 'hit', x: NaN, by: 9 }] })!
  assert.deepEqual([s.f[0].x, s.f[0].hp, s.th[0].len, s.th[0].el, s.th[1].len, s.ev.length], [400, 0, 0, 'earth', 400, 1])
}

// ---- two visitors: challenge, fight, watched, rematch -------------------------------------------------------------------

async function oneOnOne(): Promise<void> {
  const h = new Hangout()
  const ann = new Visitor(h, 'ann', 'stone', true)
  const ben = new Visitor(h, 'ben', 'tide')
  const cat = new Visitor(h, 'cat', 'gale')
  assert.equal(ann.live.challenge('1v1', 1, [], ['nobody']), false)
  assert.equal(ann.live.challenge('1v1', 1, [], ['ann']), false)

  // no thanks; then peace for a while; then yes
  assert.ok(ann.live.challenge('1v1', 1, [], ['ben']))
  await until('ben to be asked', () => ben.live.asked.length)
  assert.equal(cat.live.asked.length, 0)
  ben.live.decline(ben.live.asked[0].id)
  await until('ann to hear no', () => !ann.live.mine)
  assert.match(ann.live.notice, /BEN declined/)
  assert.equal(cat.live.matches.size, 0)
  ann.live.challenge('1v1', 1, [], ['ben'])
  await until('ben to be left in peace', () => !ann.live.mine)
  ben.ahead += LIVE.peace
  ann.live.challenge('1v1', 1, [], ['ben'])
  await until('ben to be asked again', () => ben.live.asked.length)
  ben.live.accept(ben.live.asked[0].id)
  await until('both to fight', () => ann.live.fighting && ben.live.fighting)

  // cat watches, and cannot butt in; the room's code went to ben alone
  const id = ann.mine.id
  assert.deepEqual(h.log.filter((l) => l.m.t === 'open').map((l) => l.to), ['ben'])
  h.send('cat', null, { t: 'done', id, n: 1, lane: 0, r: { w: 1, wins: [0, 1] } })
  h.send('cat', null, { t: 'go', id, n: 2 })
  assert.ok(cat.live.watch(id, 0))
  await until('cat to see the fight', () => cat.live.watching?.picture.latest?.ph === 'fight')
  const seen = cat.live.watching!.picture.latest as SnapMsg
  assert.deepEqual([Object.keys(seen.cd).length, seen.ack], [0, 0])
  assert.ok(cat.live.watching!.full > 100)
  // somebody who comes in now learns of it, and may watch too
  const dan = new Visitor(h, 'dan', 'flame')
  await until('dan to know', () => dan.live.matches.get(id)?.phase === 'playing')
  assert.equal(ann.mine.phase, 'playing')

  await until('the end', () => [ann, ben, cat, dan].every((p) => p.live.matches.get(id)?.phase === 'over'), 60)
  for (const p of [ann, ben, cat, dan]) assert.equal(p.live.matches.get(id)!.winner, 0)
  assert.deepEqual([ann.paid.map((r) => [r.outcome, r.points]), ben.paid.map((r) => [r.outcome, r.points]), cat.paid], [[['win', 15]], [['loss', 4]], []])
  assert.deepEqual(ann.paid[0].activity, { kind: 'duel', size: '1v1', foeLevel: 10, won: true })

  // again: only once both want it, in a new room, still watched
  ann.live.rematch()
  await sleep(60)
  assert.equal(ann.mine.phase, 'over')
  ben.live.rematch()
  await until('the rematch', () => ann.live.fighting && ben.live.fighting)
  assert.equal(ann.mine.n, 2)
  await until('cat to see it as well', () => cat.live.watching?.picture.latest)

  // ben walks out: ann has won, ben gets nothing
  ben.live.leave()
  await until('ann to have won', () => ann.mine.phase === 'over')
  assert.deepEqual([ann.mine.winner, ann.paid.length, ben.paid.length, ann.live.canRematch(ann.mine), ben.live.mine], [0, 2, 1, false, null])
  for (const p of [ann, ben, cat, dan]) p.go()
}

/** The duel's own screen has a button to give up as well. */
async function givesUp(): Promise<void> {
  const h = new Hangout()
  const [ann, ben] = [new Visitor(h, 'ann', 'flame'), new Visitor(h, 'ben', 'gale')]
  ann.live.challenge('1v1', 3, [], ['ben'])
  await until('asked', () => ben.live.asked.length)
  ben.live.accept(ben.live.asked[0].id)
  await until('both to fight', () => ann.live.fighting && ben.live.fighting)
  ann.client!.leave()
  await until('the end', () => ann.mine.phase === 'over' && ben.mine.phase === 'over')
  assert.deepEqual([ann.mine.winner, ben.mine.winner, ann.paid.length, ben.paid[0].outcome], [1, 1, 0, 'win'])
  ann.go()
  ben.go()
}

// ---- six visitors -------------------------------------------------------------------------------------------------------

async function threeOnThree(): Promise<void> {
  const h = new Hangout()
  const v = ['stone', 'tide', 'flame', 'gale', 'stone', 'tide'].map((f, i) => new Visitor(h, `p${i}`, f as FactionId, i === 0 || i === 1 || i === 5))
  assert.ok(v[0].live.challenge('3v3', 1, ['p1', 'p2'], ['p3', 'p4', 'p5']))
  await until('all to be asked', () => v.slice(1).every((p) => p.live.asked.length))
  for (const p of v.slice(1, 5)) p.live.accept(p.live.asked[0].id)
  await sleep(30)
  assert.equal(v[0].mine.phase, 'asking')
  v[5].live.accept(v[5].live.asked[0].id)
  await until('three duels', () => v.every((p) => p.live.fighting))
  // whoever is done can watch the others
  await until('one to be done and watch', () => v.some((p) => p.live.wordGiven && p.live.watch(p.mine.id, p.mine.lanes.findIndex((l) => !l))), 60)
  await until('the end', () => v.every((p) => p.mine.phase === 'over'), 60)
  assert.deepEqual(v.map((p) => p.mine.lanes.map((l) => l!.w)), v.map(() => [0, 0, 1]))
  assert.deepEqual(v.map((p) => p.paid[0].outcome), ['win', 'win', 'win', 'loss', 'loss', 'loss'])
  assert.equal(v[0].paid[0].points, 36)
  for (const p of v) p.go()
}

// ---- what goes wrong ---------------------------------------------------------------------------------------------------

async function trouble(): Promise<void> {
  const h = new Hangout()
  const ann = new Visitor(h, 'ann', 'stone')
  const ben = new Visitor(h, 'ben', 'tide')
  const cat = new Visitor(h, 'cat', 'gale', false, true)

  // busy; taken back; run out; gone
  ben.free = false
  ann.live.challenge('1v1', 1, [], ['ben'])
  await until('busy', () => !ann.live.mine)
  assert.match(ann.live.notice, /busy/)
  ben.free = true
  ann.live.challenge('1v1', 1, [], ['ben'])
  await until('asked', () => ben.live.asked.length)
  // (nobody else can start it, or speak for ben)
  const id = ann.mine.id
  h.send('cat', null, { t: 'yes', id })
  h.send('cat', null, { t: 'go', id, n: 1 })
  // (nor can the challenger, before ben said yes)
  h.send('ann', 'ben', { t: 'go', id, n: 1 })
  await sleep(20)
  assert.deepEqual([ann.mine.phase, ben.live.matches.get(id)!.phase, ben.duels], ['asking', 'asking', 0])
  ann.live.leave()
  await until('taken back', () => !ben.live.asked.length)
  ann.live.challenge('1v1', 1, [], ['ben'])
  await until('asked', () => ben.live.asked.length)
  ann.ahead += LIVE.ask + 1
  ben.ahead += LIVE.ask + 1
  await until('it to run out', () => !ann.live.mine && !ben.live.asked.length)

  // cat says yes and never comes: ann need not wait for ever, and nobody is paid
  ann.live.challenge('1v1', 1, [], ['cat'])
  await until('asked', () => cat.live.asked.length)
  cat.live.accept(cat.live.asked[0].id)
  await until('ann to wait', () => ann.duels === 1)
  ann.ahead += LIVE.arrive + 1
  await until('ann to be let go', () => ann.mine.phase === 'over')
  assert.deepEqual([ann.mine.winner, ann.paid.length], [0, 0])
  ann.live.leave()
  cat.live.leave()

  // two words against each other: nobody's duel (seen from outside)
  const eve = new Visitor(h, 'eve', 'flame')
  eve.got!('ann', { t: 'live', id: 'q', size: '1v1', rounds: 1, teams: [['ann'], ['ben']], n: 1, lanes: [null] })
  eve.got!('ann', { t: 'done', id: 'q', n: 1, lane: 0, r: { w: 0, wins: [1, 0] } })
  assert.equal(eve.live.matches.get('q')!.phase, 'playing')
  eve.got!('ben', { t: 'done', id: 'q', n: 1, lane: 0, r: { w: 1, wins: [0, 1] } })
  assert.equal(eve.live.matches.get('q')!.winner, 2)
  // one word, and then silence
  eve.got!('ben', { t: 'live', id: 'r', size: '1v1', rounds: 1, teams: [['ben'], ['ann']], n: 1, lanes: [null] })
  eve.got!('ben', { t: 'done', id: 'r', n: 1, lane: 0, r: { w: 1, wins: [0, 1] } })
  eve.ahead += LIVE.word + 1
  await until('one word to do', () => eve.live.matches.get('r')!.winner === 1)
  for (const p of [ann, ben, cat, eve]) p.go()
}

rules()
wire()
await oneOnOne()
await givesUp()
await threeOnThree()
await trouble()
await until('every room to be closed', () => rooms.size === 0)
console.log('arena-live: ok')
