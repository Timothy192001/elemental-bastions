// The whole thing: a real server on a real port, and the page's own client code (`src/net/client.ts`) on real
// WebSockets, two and more at a time. The rooms' time runs faster than the clock so that a match does not take minutes.

import assert from 'node:assert/strict'
import { WebSocket as PlainSocket } from 'ws'
import { FIGHT } from '../src/game/bending-fight.ts'
import { DuelClient, type DuelClientOptions, type Socket } from '../src/net/client.ts'
import type { DuelView } from '../src/net/interpolate.ts'
import type { NetElement, NetEvent, SnapMsg } from '../src/net/protocol.ts'
import { startDuelServer } from './node.ts'
import DuelParty, { type PartyConnection } from './party.ts'
import LobbyParty from './party-lobby.ts'

const PACE = 4
const BOT_AFTER = 1
const server = await startDuelServer({ port: 0, host: '127.0.0.1', pace: PACE, botAfter: BOT_AFTER })
const url = `ws://127.0.0.1:${server.port}`

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
async function until<T>(what: string, f: () => T | null | undefined | false, seconds = 10): Promise<T> {
  const end = Date.now() + seconds * 1000
  for (;;) {
    const v = f()
    if (v) return v
    if (Date.now() > end) throw new Error(`waited ${seconds} s for: ${what}`)
    await sleep(5)
  }
}

/** A person at a page: the client, what it saw, and a hand on its network cable. */
class Player {
  readonly c: DuelClient
  readonly events: NetEvent[] = []
  view: DuelView | null = null
  socket: Socket | null = null
  offline = false
  private readonly loop: ReturnType<typeof setInterval>
  act: ((v: DuelView, p: Player) => void) | null = null
  constructor(name: string, el: NetElement, more: Partial<DuelClientOptions> = {}) {
    this.c = new DuelClient({
      server: url, name, el, ...more,
      socket: (u) => (this.socket = new WebSocket(this.offline ? 'ws://127.0.0.1:1' : u) as unknown as Socket),
    })
    // its picture, 60 times a second
    this.loop = setInterval(() => {
      const v = this.c.view()
      if (!v) return
      this.view = v
      this.events.push(...v.ev)
      this.act?.(v, this)
    }, 16)
  }
  me(): SnapMsg['f'][0] {
    return this.view!.f[this.c.seat]
  }
  foe(): SnapMsg['f'][0] {
    return this.view!.f[1 - this.c.seat]
  }
  saw<K extends NetEvent['k']>(k: K): (NetEvent & { k: K })[] {
    return this.events.filter((e) => e.k === k) as (NetEvent & { k: K })[]
  }
  quit(): void {
    clearInterval(this.loop)
    this.act = null
    this.c.onchange = null
    this.c.leave()
  }
}

/** Walks up to the foe and lets go with everything it has. */
const brawler = (moves: readonly Parameters<DuelClient['input']['move']>[0][]) => {
  let i = 0
  let next = 0
  return (v: DuelView, p: Player): void => {
    const h = p.c.input.held
    const dx = p.foe().x - p.me().x
    const dz = p.foe().z - p.me().z
    const d = Math.hypot(dx, dz)
    const go = v.snap.ph === 'fight' && d > 1.7 ? 1 : 0
    h.x = (dx / (d || 1)) * go
    h.z = (dz / (d || 1)) * go
    if (v.snap.ph !== 'fight' || Date.now() < next) return
    next = Date.now() + 60
    if (d < 1.9 && i % 3) p.c.input.punch()
    else p.c.input.move(moves[i % moves.length])
    i++
  }
}

// ---- a private duel from the invitation to the rematch: join, sync, block, damage, a win, a lost connection ----------

async function friends(): Promise<void> {
  const a = new Player('Ann', 'earth')
  const b = new Player('Ben', 'water')
  const code = a.c.createRoom(1)
  await until('the room to be open', () => a.c.state === 'waiting')
  assert.match(code, /^[A-Z2-9]{6}$/)
  b.c.joinRoom(code)
  await until('both in the match', () => a.c.state === 'playing' && b.c.state === 'playing')
  assert.deepEqual([a.c.seat, b.c.seat], [0, 1])
  assert.deepEqual(b.c.roster?.seats.map((s) => [s.name, s.el, s.bot]), [['Ann', 'earth', false], ['Ben', 'water', false]])
  await until('Hajime', () => a.saw('hajime').length && b.saw('hajime').length)
  assert.equal(a.me().hp, FIGHT.health)

  // Ann runs to the side: Ben sees her go, and where she stops both agree
  const from = b.foe().z
  a.c.input.held.z = 1
  a.c.input.held.sprint = true
  await until('Ben to see Ann run', () => b.foe().z > from + 2)
  a.c.input.held.z = 0
  a.c.input.held.sprint = false
  await until('Ann to stand', () => Math.hypot(a.me().vx, a.me().vz) < 0.05 && Math.hypot(b.foe().vx, b.foe().vz) < 0.05)
  await sleep(150)
  assert.ok(Math.abs(a.me().z - b.foe().z) < 0.05 && Math.abs(a.me().x - b.foe().x) < 0.05)
  assert.ok(Math.abs(Math.atan2(b.me().x - b.foe().x, b.me().z - b.foe().z) - b.foe().yaw) < 0.2, 'she faces him')

  // Ben changes his stance and blocks: Ann sees both; her slab is caught
  b.c.input.stance = 'ice'
  b.c.input.held.guard = true
  await until('Ann to see the guard and the stance', () => a.foe().g && a.foe().stance === 'ice')
  a.c.input.move('slab-shot')
  const caught = await until('the slab to land', () => a.saw('hit').find((h) => h.id === 'slab-shot'))
  assert.equal(caught.guard, 'block')
  assert.ok(caught.dmg > 0 && caught.dmg < 6)
  b.c.input.held.guard = false
  await until('the guard to drop', () => !a.foe().g)

  // ... and without the guard it costs him: the same damage, the same health on both pages
  a.events.length = b.events.length = 0
  await until('the slab to be ready', () => !a.view!.snap.cd['slab-shot'])
  a.c.input.move('slab-shot')
  const hit = await until('the slab to land', () => b.saw('hit').find((h) => h.id === 'slab-shot'))
  assert.ok(hit.guard === null && hit.dmg > caught.dmg * 3)
  await until('Ann to know', () => a.saw('hit').length)
  await sleep(100)
  assert.equal(a.foe().hp, b.me().hp)
  assert.ok(b.me().hp < FIGHT.health - 6)

  // a wall, a jump, a boost and a flip, seen from the other side
  b.c.input.move('ice-wall')
  await until('Ann to see the wall', () => a.saw('wall').some((w) => w.by === 1) && a.view!.th.some((t) => t.k === 'icewall'))
  await until('the wall move to be over', () => !b.me().m)
  b.c.input.jump()
  await until('Ben to be in the air', () => b.me().y > 0.3)
  b.c.input.jump()
  await until('Ann to see the boost', () => a.saw('boost').some((f) => f.by === 1))
  b.c.input.jump()
  await until('Ann to see the flip', () => a.saw('flip').some((f) => f.by === 1))

  // ping, both ways
  await until('a ping', () => a.c.ping >= 0 && b.c.ping >= 0)
  assert.ok(a.c.ping < 200 && a.c.input.delay > 0)

  // the connection breaks in the middle: Ben waits, Ann comes back to the same fight by herself
  const hp = b.me().hp
  a.offline = true
  a.socket!.close()
  await until('Ann to notice', () => a.c.state === 'reconnecting')
  const hold = await until('Ben to be told', () => b.c.view()?.snap.hold)
  assert.equal(hold.who, 0)
  assert.equal(b.c.roster?.seats[0].on, false)
  await sleep(300)
  a.offline = false
  a.c.wake()
  await until('Ann to be back', () => a.c.state === 'playing')
  await until('the fight to go on', () => b.view?.snap.hold === null && a.view?.snap.hold === null)
  assert.equal(a.c.seat, 0)
  assert.equal(b.me().hp, hp)

  // Ann fights to the end
  a.act = brawler(['slab-shot', 'splitstone', 'rock-gauntlets', 'mountain-spikes', 'stone-kick'])
  await until('a winner', () => a.c.over && b.c.over, 60)
  assert.deepEqual([a.c.over!.w, a.c.over!.why, a.c.over!.wins], [0, 'rounds', [1, 0]])
  assert.deepEqual(a.c.over, b.c.over)
  assert.ok(a.c.over!.stats[0].damage >= FIGHT.health - 1 && a.c.over!.stats[1].blocked >= 1)
  assert.equal(a.foe().hp, 0)
  a.act = null

  // once more, and this time Ben walks out
  a.c.rematch()
  await until('Ben to be asked', () => b.c.again[0])
  b.c.rematch()
  await until('the rematch', () => a.c.state === 'playing' && b.c.state === 'playing' && a.me().hp === FIGHT.health)
  await until('input to count in the rematch', () => a.c.input.unanswered < 12 && a.view!.snap.ack > 0)
  b.quit()
  await until('Ann to win by it', () => a.c.over)
  assert.deepEqual([a.c.over!.w, a.c.over!.why], [0, 'left'])
  a.quit()
  await until('the room to close', () => !server.rooms.has(code))
}

// ---- quick matches: two people find each other; one alone gets a bot; a reload keeps the seat ------------------------

async function quick(): Promise<void> {
{
  const a = new Player('Cat', 'fire')
  const b = new Player('Dan', 'air')
  a.c.quickMatch()
  await until('Cat to be in the queue', () => a.c.botAt > 0)
  b.c.quickMatch()
  await until('the match', () => a.c.state === 'playing' && b.c.state === 'playing')
  assert.equal(a.c.code, b.c.code)
  assert.equal(a.c.mode, 'quick')
  assert.ok(a.c.roster!.seats.every((s) => !s.bot))
  // (both fight: it goes to somebody)
  a.act = brawler(['fire-jabs', 'fire-ball', 'fire-roundhouse', 'fire-arc'])
  b.act = brawler(['air-push', 'air-blade', 'air-crescent', 'air-volley'])
  await until('a round', () => a.saw('round').length && b.saw('round').length, 60)
  assert.deepEqual(a.saw('round')[0], b.saw('round')[0])
  assert.ok(a.saw('hit').some((h) => h.by === 0) && a.saw('hit').some((h) => h.by === 1))
  a.quit()
  b.quit()
}
{
  const kept = new Map<string, string>()
  const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) }
  const a = new Player('Eve', 'water', { store })
  const t = Date.now()
  a.c.quickMatch()
  await until('the bot', () => a.c.state === 'playing')
  assert.ok(Date.now() - t >= BOT_AFTER * 1000)
  assert.deepEqual(a.c.roster!.seats.map((s) => s.bot), [false, true])
  await until('the bot to do something', () => a.saw('cast').some((e) => e.by === 1), 20)
  // the page is reloaded: a new client with the same tab storage
  a.c.onchange = null
  const again = new Player('Eve', 'water', { store })
  assert.equal(again.c.resume('OTHER2'), false)
  assert.equal(again.c.resume(), true)
  await until('Eve to be back in the same fight', () => again.c.state === 'playing' && again.view)
  assert.ok(again.view!.snap.ph !== 'intro' || again.view!.snap.round > 1)
  await until('the old page to be told', () => a.c.state === 'failed')
  assert.equal(a.c.trouble, 'replaced')
  await until('input to count after the reload', () => again.view!.snap.ack > 0 && again.c.input.unanswered < 12)
  a.quit()
  // (the old page's leaving forgets the seat in this shared store; the fight goes on)
  again.quit()
}
}

// ---- what does not work out, and who does not get in ----------------------------------------------------------------

async function trouble(): Promise<void> {
  const a = new Player('Fay', 'air')
  a.c.joinRoom('ZZZZ99')
  await until('no such room', () => a.c.state === 'failed')
  assert.equal(a.c.trouble, 'no-room')
  a.quit()
  // no server at all: a few tries, then the truth
  let t = 0
  const b = new DuelClient({ server: 'ws://127.0.0.1:1', name: 'Gil', el: 'air', now: () => (t += 1500) })
  b.quickMatch()
  await until('to give up', () => b.state === 'failed')
  assert.equal(b.trouble, 'offline')

  // not a page of ours: a wrong address, a message far too long
  const gone = new PlainSocket(`${url}/parties/other/x`)
  gone.on('error', () => {})
  await until('404', () => gone.readyState === gone.CLOSED)
  const long = new PlainSocket(`${url}/parties/main/ABCD23`)
  long.on('error', () => {})
  let code = 0
  long.on('close', (c) => (code = c))
  await until('to be open', () => long.readyState === long.OPEN)
  long.send('x'.repeat(5000))
  await until('to be closed', () => code)
  assert.equal(code, 1009)
  const health = (await (await fetch(`http://127.0.0.1:${server.port}/health`)).json()) as { ok: boolean }
  assert.equal(health.ok, true)

  const strict = await startDuelServer({ port: 0, host: '127.0.0.1', origins: ['https://good.example'] })
  const open = async (origin: string): Promise<boolean> => {
    const ws = new PlainSocket(`ws://127.0.0.1:${strict.port}/parties/lobby/queue`, { origin })
    ws.on('error', () => {})
    await until('an answer', () => ws.readyState === ws.OPEN || ws.readyState === ws.CLOSED)
    const ok = ws.readyState === ws.OPEN
    ws.terminate()
    return ok
  }
  assert.deepEqual([await open('https://good.example'), await open('https://bad.example')], [true, false])
  await strict.close()
}

// ---- the same rooms behind PartyKit's interface -----------------------------------------------------------------------

async function partykit(): Promise<void> {
  const parties = new Map<string, DuelParty>()
  const lobby = new LobbyParty()
  let n = 0
  /** A socket that ends in a PartyKit server object instead of on the network. */
  const socket = (u: string): Socket => {
    const [, party, id] = /\/parties\/(\w+)\/(\w+)$/.exec(u)!
    const to = party === 'lobby' ? lobby : parties.get(id) ?? parties.set(id, new DuelParty({ id })).get(id)!
    let up = true
    const end = (code: number): void => {
      if (!up) return
      up = false
      s.readyState = 3
      queueMicrotask(() => {
        to.onClose(conn)
        s.onclose?.({ code })
      })
    }
    const conn: PartyConnection = { id: String(n++), send: (data) => void queueMicrotask(() => s.onmessage?.({ data })), close: (code = 1000) => end(code) }
    const s: Socket = { readyState: 0, send: (m) => to.onMessage(m, conn), close: (code = 1000) => end(code), onopen: null, onmessage: null, onclose: null, onerror: null }
    setTimeout(() => {
      s.readyState = 1
      to.onConnect(conn)
      s.onopen?.()
    })
    return s
  }
  const make = (name: string, el: NetElement): DuelClient => new DuelClient({ server: 'party:', name, el, socket })
  const a = make('Hal', 'earth')
  const b = make('Ida', 'fire')
  a.quickMatch()
  b.quickMatch()
  await until('a match on PartyKit', () => a.state === 'playing' && b.state === 'playing')
  a.leave()
  await until('the win', () => b.over)
  assert.equal(b.over!.why, 'left')
  b.leave()
  const c = make('Jun', 'air')
  const d = make('Kay', 'air')
  const code = c.createRoom()
  await until('the room', () => c.state === 'waiting')
  d.joinRoom(code)
  await until('the friends', () => c.state === 'playing' && d.state === 'playing')
  c.leave()
  d.leave()
}

// (the four have nothing to do with each other; only the quick matches share the queue, so those come one by one)
await Promise.all([friends(), quick(), trouble(), partykit()])
await server.close()
console.log('online 1v1: private duel, block, damage, win, reconnect, rematch, quick match, bot, reload, PartyKit ok')
// (a test that hangs on an open connection is a test that failed)
setTimeout(() => {
  console.error('something is still running')
  process.exit(1)
}, 3000).unref()
