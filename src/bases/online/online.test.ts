// Online sieges: the smooth picture, orders and their answers, the 20 seconds, and all of it against a small server.

import assert from 'node:assert/strict'
import type { Socket } from '../../net/client.ts'
import { CLOSE, NET } from '../../net/protocol.ts'
import { makeRng } from '../core/index.ts'
import { ORDERS, OrderBuffer, SYNC, SiegeBuffer, SiegeClient, SiegeSeat, type ShotSnap, type SiegeClientMsg, type SiegeSnap, type SquadSnap } from './index.ts'

const VERBOSE = !!(globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.VERBOSE

type Snap = SiegeSnap<string, { k: string }>
const squad = (id: number, x: number, z: number, vx = 0, vz = 0, yaw = 0): SquadSnap => ({ id, x, y: 0, z, vx, vz, yaw, n: 6, hp: 100, shield: 0 })
const snap = (ms: number, squads: SquadSnap[], shots: ShotSnap[] = [], ev: Snap['ev'] = []): Snap => ({ t: 'snap', ms, ack: 0, squads, shots, state: `s${ms}`, ev })
const near = (a: number, b: number, tol: number, what: string): void => assert(Math.abs(a - b) <= tol, `${what}: ${a} is not ${b} (within ${tol})`)

// ---- squads move smoothly -----------------------------------------------------------------------------------------

/** A squad walks a circle at 3 m/s; snapshots come `hz` times a second, late by `lag(ms)`. The biggest step and jolt of the picture. */
function walk(hz: number, lag: (ms: number) => number, seconds = 12): { step: number; jolt: number; off: number } {
  const V = 3
  const R = 12
  const pos = (ms: number): SquadSnap => {
    const a = ((ms / 1000) * V) / R
    return squad(1, R * Math.sin(a), R * Math.cos(a), V * Math.cos(a), -V * Math.sin(a), a + Math.PI / 2)
  }
  const buf = new SiegeBuffer()
  const mail: { at: number; s: Snap }[] = []
  let arrive = 0
  for (let ms = 0; ms < seconds * 1000; ms += 1000 / hz) {
    arrive = Math.max(arrive, ms + lag(ms)) // (a socket keeps the order)
    mail.push({ at: arrive, s: snap(ms, [pos(ms)]) })
  }
  let px = NaN, pz = 0, pvx = 0, pvz = 0, step = 0, jolt = 0, off = 0
  const F = 1000 / 60
  for (let now = 0, f = 0; now < seconds * 1000; now += F, f++) {
    while (mail.length && mail[0].at <= now) buf.push(mail.shift()!.s, now)
    const v = buf.view(now)
    if (!v) continue
    const o = v.squads[0]
    if (now > 1000) {
      const vx = (o.x - px) / (F / 1000)
      const vz = (o.z - pz) / (F / 1000)
      step = Math.max(step, Math.hypot(vx, vz))
      if (now > 1100) jolt = Math.max(jolt, Math.hypot(vx - pvx, vz - pvz))
      off = Math.max(off, Math.abs(Math.hypot(o.x, o.z) - R))
      pvx = vx
      pvz = vz
    }
    px = o.x
    pz = o.z
  }
  return { step, jolt, off }
}

{
  const steady = walk(20, () => 40)
  assert(steady.step < 3.3 && steady.jolt < 0.15 && steady.off < 0.02, `steady: ${JSON.stringify(steady)}`)
  const slow = walk(10, () => 40)
  assert(slow.step < 3.5 && slow.jolt < 0.25 && slow.off < 0.05, `ten a second: ${JSON.stringify(slow)}`)
  const rng = makeRng(7)
  const shaky = walk(20, () => 40 + rng() * 90)
  assert(shaky.step < 4.2 && shaky.jolt < 0.8, `shaky: ${JSON.stringify(shaky)}`)
  // nothing for 0.7 s, then all of it at once: it slows down, and glides back (no leap: that would be 100 m/s)
  if (VERBOSE) console.log({ steady, slow, shaky })
  const stall = walk(20, (ms) => (ms > 5000 && ms < 5700 ? 5740 - ms : 40))
  if (VERBOSE) console.log({ stall })
  assert(stall.step < 20 && stall.off < 0.6, `stall: ${JSON.stringify(stall)}`)
}

// a squad that stops does not run past its place and come back
{
  const buf = new SiegeBuffer()
  for (let i = 0; i <= 10; i++) buf.push(snap(i * 100, [squad(1, Math.min(i, 5) * 0.3, 0, i < 5 ? 3 : 0)]), i * 100)
  let last = -1
  for (let now = 700; now < 1400; now += 10) {
    const x = buf.view(now)!.squads[0].x
    assert(x >= last - 1e-9 && x <= 1.5 + 1e-9, `stops at ${x}`)
    last = x
  }
}

// no news: it stands still in the end; turns take the short way; what was put elsewhere does not slide; who is gone is gone
{
  const buf = new SiegeBuffer()
  assert.equal(buf.view(0), null)
  buf.push(snap(0, [squad(1, 0, 0, 4)]), 0)
  buf.view(0)
  for (let now = 16; now < 3000; now += 16) buf.view(now)
  const v = buf.view(3000)!
  assert(v.late)
  near(v.squads[0].x, (4 * SYNC.coast) / 2000, 1e-6, 'coasts to a stop')
  equalZero(v.squads[0].vx)

  buf.clear()
  assert.equal(buf.view(3000), null)
  buf.push(snap(0, [squad(1, 0, 0, 0, 0, 3), squad(2, 0, 0), squad(3, 5, 5)]), 0)
  buf.push(snap(100, [squad(1, 0, 0, 0, 0, -3), squad(2, 60, 0)]), 100)
  buf.view(0)
  const mid = buf.view(50 + buf.delay)!
  assert.equal(mid.squads.length, 3)
  near(Math.abs(mid.squads[0].yaw), Math.PI, 0.02, 'over the back')
  assert.equal(mid.squads[1].x, 0)
  const object = mid.squads[0]
  const end = buf.view(110 + buf.delay)!
  assert.equal(end.squads.length, 2)
  assert.equal(end.squads[1].x, 60)
  assert(end.squads[0] === object, 'a squad keeps its object')
}
function equalZero(v: number): void {
  assert(v === 0, String(v))
}

// ---- shots and what happened --------------------------------------------------------------------------------------

{
  // A lob fired at 130 ms, between two snapshots, down again at 1130 ms.
  const G = 10
  const lob = (ms: number): ShotSnap => {
    const t = (ms - 130) / 1000
    return { id: 9, kind: 'stone', x: 20 * t, y: 8 + 5 * t - (G * t * t) / 2, z: 0, vx: 20, vy: 5 - G * t, vz: 0, g: G, born: 130, left: 1 - t }
  }
  const buf = new SiegeBuffer<string, { k: string }>()
  const told: string[] = []
  let shown = 0
  let first = NaN
  let shotAtLand = false
  for (let now = 0, next = 0; now < 1500; now += 5) {
    while (next <= now) {
      const ev = next === 200 ? [{ k: 'fired', ms: 130 }] : next === 1200 ? [{ k: 'impact', ms: 1130 }] : next === 300 ? [{ k: 'plain' }] : []
      buf.push(snap(next, [], next > 130 && next < 1130 ? [lob(next)] : [], ev), next)
      next += 100
    }
    const v = buf.view(now)!
    for (const e of v.ev) {
      told.push(e.k)
      if (e.k === 'impact') shotAtLand = v.shots.length > 0
    }
    const s = v.shots[0]
    if (!s) continue
    shown++
    if (Number.isNaN(first)) first = s.x
    // (on its arc, wherever it is on it)
    const t = s.x / 20
    near(s.y, 8 + 5 * t - (G * t * t) / 2, 1e-6, 'on its arc')
  }
  assert.deepEqual(told, ['fired', 'plain', 'impact'], 'each once, in order')
  near(first, 0, 0.21, 'leaves from the turret')
  near(shown * 5, 1000, 110, 'the whole flight is seen')
  assert(!shotAtLand, 'gone as it lands')
}

// ---- orders -------------------------------------------------------------------------------------------------------

{
  const o = new OrderBuffer<string>()
  const ends: string[] = []
  o.onend = (p, end, why) => ends.push(`${p.c} ${end} ${why}`.trim())
  assert.equal(o.give('a', 0)!.s, 1)
  o.give('b', 10)
  o.answer(2, false, 'cooldown', 60)
  o.answer(2, true, '', 60)
  assert.equal(o.delay, 50)
  o.give('c', 4000)
  o.give('d', 9000)
  // the server took 1 before the line broke; c is too old by now, d still goes
  assert.deepEqual(o.resume(1, 9500).map((p) => p.c), ['d'])
  o.drop()
  assert.deepEqual(ends, ['b refused cooldown', 'a taken', 'c lost', 'd lost'])
  for (let i = 0; i < ORDERS.most; i++) assert(o.give('x', 0))
  assert.equal(o.give('x', 0), null)
}

// ---- the seat -----------------------------------------------------------------------------------------------------

{
  const G = NET.grace * 1000
  assert.equal(G, 20_000)
  const s = new SiegeSeat()
  assert(!s.step(1e9))
  s.drop(1000)
  s.drop(9000) // (a second notice does not start it again)
  assert.deepEqual(s.state(6000), { on: false, ai: false, left: 15 })
  assert(!s.step(1000 + G - 1))
  assert(s.back(1000 + G - 1), 'just in time')
  assert.deepEqual(s.state(5e6), { on: true, ai: false, left: 0 })
  s.drop(50_000)
  assert(s.step(50_000 + G), 'the computer takes over')
  assert(!s.step(50_000 + G + 1), 'once')
  assert(!s.back(50_000 + G + 2), 'for good')
  assert(s.fresh(1) && s.fresh(4) && !s.fresh(4) && !s.fresh(2) && !s.fresh(NaN))
}

// ---- the client against a small server ----------------------------------------------------------------------------

class Net {
  now = 0
  up = true
  readonly seat = new SiegeSeat()
  readonly did: string[] = []
  answers = true
  tookOver = 0
  dials = 0
  frames = 0
  line: (Socket & { live: boolean }) | null = null
  private mail: { at: number; go: () => void }[] = []
  private lastSnap = 0

  later(go: () => void, ms = 30): void {
    this.mail.push({ at: this.now + ms, go })
  }
  dial = (): Socket => {
    this.dials++
    const ws = { live: true, readyState: 0, onopen: null, onmessage: null, onclose: null, onerror: null } as unknown as Socket & { live: boolean }
    ws.send = (text) => this.later(() => ws.live && this.up && this.hear(ws, JSON.parse(text) as SiegeClientMsg<string>))
    ws.close = () => {
      ws.live = false
      if (this.line === ws) this.line = null
    }
    this.later(() => {
      if (!ws.live) return
      if (!this.up) return this.cut(ws)
      ;(ws as { readyState: number }).readyState = 1
      ws.onopen?.()
    })
    return ws
  }
  cut(ws = this.line, code = 1006): void {
    if (!ws) return
    ws.live = false
    if (ws === this.line) {
      this.line = null
      this.seat.drop(this.now)
    }
    ws.onclose?.({ code })
  }
  tell(ws: Socket & { live: boolean }, m: object): void {
    this.later(() => ws.live && this.up && ws.onmessage?.({ data: JSON.stringify(m) }))
  }
  hear(ws: Socket & { live: boolean }, m: SiegeClientMsg<string>): void {
    if (m.t === 'hello') {
      if (!this.seat.back(this.now)) return this.tell(ws, { t: 'refused', why: 'ai' })
      this.line = ws
      this.tell(ws, { t: 'welcome', seat: 0, token: 'tok', cmd: this.seat.cmd, ack: 0 })
    } else if (m.t === 'cmd') {
      if (this.seat.fresh(m.s)) this.did.push(m.c)
      if (this.answers) this.tell(ws, { t: 'cmd', s: m.s, ok: m.c !== 'bad', why: 'cooldown' })
    } else if (m.t === 'ping') this.tell(ws, { t: 'pong', c: m.c })
    else if (m.t === 'input') this.frames += m.f.length
  }
  /** Plays `ms`, 60 pictures a second. */
  run(c: SiegeClient<string>, ms: number, each?: () => void): void {
    for (const end = this.now + ms; this.now < end; ) {
      this.now += 1000 / 60
      if (this.seat.step(this.now)) this.tookOver++
      if (this.now - this.lastSnap >= 50) {
        this.lastSnap = this.now
        if (this.line) this.tell(this.line, snap(this.now, [squad(1, this.now * 0.003, 0, 3)]))
      }
      const due = this.mail.filter((m) => m.at <= this.now)
      this.mail = this.mail.filter((m) => m.at > this.now)
      for (const m of due) m.go()
      c.tick()
      each?.()
    }
  }
}
function shelf(): { store: { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }; map: Map<string, string> } {
  const map = new Map<string, string>()
  return { map, store: { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) } }
}
function playing(): { net: Net; c: SiegeClient<string>; ends: string[]; map: Map<string, string> } {
  const net = new Net()
  const { store, map } = shelf()
  const c = new SiegeClient<string>({ socket: net.dial, now: () => net.now, store, auto: false })
  const ends: string[] = []
  c.orders.onend = (o, end) => ends.push(`${o.c} ${end}`)
  c.join('ws://x')
  assert.equal(c.order('early'), null)
  net.run(c, 1500)
  assert.equal(c.link, 'playing')
  return { net, c, ends, map }
}

// orders come back answered; the hero's stick goes out when asked for
{
  const { net, c, ends } = playing()
  assert.equal(c.ping > 0, true)
  c.order('scatter')
  c.order('bad')
  assert.equal(c.orders.pending.length, 2)
  net.run(c, 200)
  assert.deepEqual(ends, ['scatter ok', 'bad refused'])
  assert.equal(net.frames, 0)
  c.hero = true
  net.run(c, 200)
  assert(net.frames > 5)
}

// a short break: back by itself, the picture glides on, an order given meanwhile arrives once
{
  const { net, c, ends } = playing()
  net.answers = false
  c.order('swallowed')
  net.run(c, 50)
  net.up = false
  net.cut()
  assert.equal(c.link, 'reconnecting')
  let px = c.view()!.squads[0].x
  let leap = 0
  const look = (): void => {
    const x = c.view()!.squads[0].x
    leap = Math.max(leap, Math.abs(x - px))
    px = x
  }
  net.run(c, 1500, look)
  c.order('meanwhile')
  net.answers = true
  net.up = true
  assert(c.left > 15 && c.left < 20)
  net.run(c, 3000, look)
  assert.equal(c.link, 'playing')
  assert.deepEqual(net.did, ['swallowed', 'meanwhile'])
  assert.deepEqual(ends, ['swallowed taken', 'meanwhile ok'])
  assert(leap < 1.2, `leapt ${leap} m`)
  near(px, (net.now - 30 - 80) * 0.003, 0.2, 'back in step')
  assert.equal(net.tookOver, 0)
}

// a line that goes dead without a word is noticed
{
  const { net, c } = playing()
  net.up = false
  net.run(c, 4500)
  assert.equal(c.link, 'reconnecting')
}

// back after 17 s: still in; for 21: the computer has it
for (const [away, link] of [[17_000, 'playing'], [21_000, 'lost']] as const) {
  const { net, c, map } = playing()
  assert(map.size === 1)
  net.up = false
  net.cut()
  net.run(c, away)
  net.up = true
  c.wake()
  net.run(c, 1000)
  assert.equal(c.link, link)
  assert.equal(net.tookOver, link === 'lost' ? 1 : 0)
  assert.equal(c.trouble, link === 'lost' ? 'ai' : null)
  assert.equal(map.size, link === 'lost' ? 0 : 1)
}

// no way through at all: it ends by itself
{
  const { net, c } = playing()
  net.up = false
  net.cut()
  net.run(c, 28_000)
  assert.equal(c.trouble, 'offline')
  const n = net.dials
  net.run(c, 5000)
  assert.equal(net.dials, n)
}

// a phone that slept for an hour asks before it gives up, and is told
{
  const { net, c } = playing()
  net.seat.drop(net.now)
  net.now += 3_600_000
  net.run(c, 1000)
  assert.equal(c.trouble, 'ai')
}

// another tab has the seat; a reload goes back into it
{
  const { net, c, map } = playing()
  net.cut(net.line, CLOSE.replaced)
  assert.equal(c.trouble, 'replaced')
  assert.equal(map.size, 1)
  const { store } = shelf()
  store.setItem('eb_siege_seat', [...map.values()][0])
  const d = new SiegeClient<string>({ socket: net.dial, now: () => net.now, store, auto: false })
  assert(d.resume())
  net.run(d, 500)
  assert.equal(d.link, 'playing')
  d.leave()
  assert.equal(d.link, 'idle')
  assert(!d.resume())
}

console.log('online siege tests passed')
