// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/social/voice/voice.test.ts
// The real room and the real client, joined by made-up sockets, connections and microphones, on a clock turned by hand.
import assert from 'node:assert/strict'
import { VoiceChat, voiceAddress, voiceGain, voicePan, inEarshot, PROXIMITY, VOICE_NET, VOICE_PROTOCOL, type VoiceChatOptions, type VoiceSocket } from './index.ts'
import { parseNote, parseVoice } from './protocol.ts'
import { VoiceRooms, type VoiceRoomOptions } from './server/index.ts'
import { personLine, stateLine } from './voice-ui.ts'
import type { Peer } from '../../../../server/link.ts'

// ---- a small world ---------------------------------------------------------------------------------------------------

class HandClock {
  t = 0
  private jobs: { at: number; every: number; fn: () => void }[] = []
  now = (): number => this.t
  every = (ms: number, fn: () => void): (() => void) => this.add(ms, ms, fn)
  after = (ms: number, fn: () => void): (() => void) => this.add(ms, 0, fn)
  private add(ms: number, every: number, fn: () => void): () => void {
    const j = { at: this.t + ms, every, fn }
    this.jobs.push(j)
    return () => void (this.jobs = this.jobs.filter((x) => x !== j))
  }
  async pass(ms: number): Promise<void> {
    const end = this.t + ms
    for (;;) {
      const j = this.jobs.filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0]
      if (!j) break
      this.t = j.at
      if (j.every) j.at += j.every
      else this.jobs = this.jobs.filter((x) => x !== j)
      j.fn()
      await settle()
    }
    this.t = end
    await settle()
  }
}
async function settle(): Promise<void> {
  for (let i = 0; i < 60; i++) await Promise.resolve()
}

class Track {
  enabled = true
  stopped = false
  onended: (() => void) | null = null
  stop(): void {
    this.stopped = true
  }
}

/** Two of these find each other by their descriptions, as real ones do; `World.walls` keeps them apart. */
class Conn {
  static all = new Map<string, Conn>()
  static made = 0
  id = `v=0 ${++Conn.made}`
  connectionState = 'new'
  onicecandidate: ((e: unknown) => void) | null = null
  ontrack: ((e: unknown) => void) | null = null
  onconnectionstatechange: (() => void) | null = null
  sending: Track | null = null
  other: Conn | null = null
  ice = 0
  sdpGiven = false
  t = { direction: 'recvonly', sender: { replaceTrack: async (x: Track | null) => void (this.sending = x) }, setCodecPreferences: () => {} }
  has = false
  walls: () => boolean
  constructor(walls: () => boolean) {
    this.walls = walls
    Conn.all.set(this.id, this)
  }
  addTransceiver(_: string, o: { direction: string }): unknown {
    this.t.direction = o.direction
    this.has = true
    return this.t
  }
  getTransceivers(): unknown[] {
    return this.has ? [this.t] : []
  }
  createOffer = async (): Promise<unknown> => ({ type: 'offer', sdp: this.id })
  createAnswer = async (): Promise<unknown> => ({ type: 'answer', sdp: this.id })
  async setLocalDescription(): Promise<void> {
    this.onicecandidate?.({ candidate: { candidate: 'candidate:1', sdpMid: '0', sdpMLineIndex: 0 } })
    this.onicecandidate?.({ candidate: null })
  }
  async setRemoteDescription(d: { sdp: string }): Promise<void> {
    this.other = Conn.all.get(d.sdp) ?? null
    this.has = this.sdpGiven = true
    this.ontrack?.({ streams: [{ from: this.other }] })
  }
  async addIceCandidate(): Promise<void> {
    if (!this.sdpGiven) throw new Error('a candidate before its description')
    this.ice++
    const o = this.other
    if (this.walls() || o?.other !== this || !o.ice) return
    for (const c of [this, o]) c.go('connected')
  }
  go(s: string): void {
    this.connectionState = s
    this.onconnectionstatechange?.()
  }
  close(): void {
    this.connectionState = 'closed'
  }
}

class World {
  clock = new HandClock()
  rooms: VoiceRooms
  walls = false
  offline = false
  constructor(o: Partial<VoiceRoomOptions> = {}) {
    this.rooms = new VoiceRooms({ clock: this.clock, ice: () => [], ...o })
  }
  person(who: string, o: Partial<VoiceChatOptions> = {}): Person {
    return new Person(this, who, o)
  }
}

class Person {
  v: VoiceChat
  conns: Conn[] = []
  mics: Track[] = []
  volume = new Map<Conn, number>()
  /** pulls the plug without a word to the server, or with one */
  cut: (told: boolean) => void = () => {}
  answer: () => Promise<Track> = async () => new Track()
  store = new Map<string, string>()
  urls: string[] = []
  constructor(w: World, who: string, o: Partial<VoiceChatOptions>) {
    this.v = new VoiceChat({
      server: 'ws://x/', room: 'base1', who, name: `N ${who}`, clock: w.clock,
      store: { getItem: (k) => this.store.get(k) ?? null, setItem: (k, v) => void this.store.set(k, v) },
      socket: (url) => {
        this.urls.push(url)
        return this.dial(w, url)
      },
      connection: () => {
        const c = new Conn(() => w.walls)
        this.conns.push(c)
        return c as unknown as RTCPeerConnection
      },
      mic: async () => {
        const t = await this.answer()
        this.mics.push(t)
        return { getTracks: () => [t], getAudioTracks: () => [t] } as unknown as MediaStream
      },
      speaker: (s) => {
        const from = (s as unknown as { from: Conn }).from
        return {
          set: (g) => void this.volume.set(from, g),
          level: () => (from.sending?.enabled ? 0.2 : 0),
          stop: () => void this.volume.delete(from),
        }
      },
      ...o,
    })
  }
  private dial(w: World, url: string): VoiceSocket {
    const s: VoiceSocket = { readyState: 0, onopen: null, onmessage: null, onclose: null, onerror: null, send: () => {}, close: () => {} }
    const later = (f: () => void): void => void Promise.resolve().then(f)
    if (w.offline) {
      later(() => s.onclose?.({ code: 1006 }))
      return s
    }
    const room = w.rooms.at(url.split('/').pop()!)
    let up = true
    const down = (code: number): void => {
      up = false
      s.readyState = 3
      later(() => s.onclose?.({ code }))
    }
    const peer: Peer = { send: (t) => later(() => up && s.onmessage?.({ data: t })), close: (code) => later(() => up && down(code)) }
    s.send = (t) => {
      assert.ok(t.length <= 4096)
      later(() => up && room.message(peer, t))
    }
    s.close = () => {
      if (!up) return
      up = false
      later(() => room.closed(peer))
    }
    this.cut = (told) => {
      if (told) room.closed(peer)
      down(1006)
    }
    later(() => {
      room.open(peer)
      s.readyState = 1
      s.onopen?.()
    })
    return s
  }
  /** `meters` from everybody */
  hear(meters: number | null): void {
    this.v.update({ x: 0, z: 0, yaw: 0 }, (_, at) => {
      if (meters === null) return false
      at.x = 0
      at.z = meters
      return true
    })
  }
  get loud(): number[] {
    return [...this.volume.values()]
  }
  get heardBy(): (Track | null)[] {
    return this.conns.filter((c) => c.connectionState === 'connected').map((c) => c.sending)
  }
}

async function together(w: World, ...ids: string[]): Promise<Person[]> {
  const all = ids.map((i) => w.person(i))
  for (const p of all) {
    p.v.join()
    await settle()
  }
  await w.clock.pass(100)
  return all
}

// ---- pure ------------------------------------------------------------------------------------------------------------

assert.equal(voiceGain(0), 1)
assert.equal(voiceGain(PROXIMITY.near), 1)
assert.equal(voiceGain(PROXIMITY.far), 0)
assert.equal(voiceGain(Infinity), 0)
assert.equal(voiceGain(Number.NaN), 0)
for (let d = PROXIMITY.near, was = 1.01; d < PROXIMITY.far; d++) {
  assert.ok(voiceGain(d) < was, 'further is quieter')
  was = voiceGain(d)
}
// facing +Z the right hand is at -X
assert.ok(voicePan(0, -10, 0) > 0 && voicePan(0, 10, 0) < 0)
assert.ok(Math.abs(voicePan(0, 0, 10)) < 1e-9)
assert.equal(voicePan(1, 0, 0), 0)
assert.ok(!inEarshot(PROXIMITY.far + 1, false) && inEarshot(PROXIMITY.far + 1, true) && !inEarshot(Infinity, true))

assert.equal(voiceAddress('wss://h/', 'ab1'), 'wss://h/parties/voice/AB1')
assert.throws(() => voiceAddress('wss://h', 'a/b'))

const joinMsg = { t: 'join', v: VOICE_PROTOCOL, who: 'a', name: 'A', key: '12345678', pass: '', blocked: [] as unknown[] }
const read = (o: object): unknown => parseVoice(JSON.stringify(o))
assert.deepEqual(read({ ...joinMsg, extra: 1, blocked: ['b', 5, 'c d'] }), { ...joinMsg, blocked: ['b'] })
for (const bad of [{ who: 'a b' }, { who: '' }, { key: 'short' }, { blocked: 'b' }, { v: '1' }]) assert.equal(read({ ...joinMsg, ...bad }), null)
assert.equal(parseVoice(null), null)
assert.equal(parseVoice('{'), null)
assert.deepEqual(parseNote({ k: 'ice', n: 1, c: 'x', mid: null, line: 0, more: 1 }), { k: 'ice', n: 1, c: 'x', mid: null, line: 0 })
assert.equal(parseNote({ k: 'ice', n: 1, c: 'x' }), null)
assert.equal(parseNote({ k: 'offer', n: 1, sdp: 'hello' }), null)
assert.equal(parseNote({ k: 'offer', n: 1, sdp: 'v=0' + 'x'.repeat(VOICE_NET.sdp) }), null)

// ---- three players find each other, silently -------------------------------------------------------------------------
{
  const w = new World()
  const [a, b, c] = await together(w, 'a', 'b', 'c')
  for (const p of [a, b, c]) {
    assert.equal(p.v.state, 'on')
    assert.deepEqual(p.v.people().map((x) => x.link), ['on', 'on'])
    assert.equal(p.conns.length, 2, 'one connection to each, no double offers')
    assert.ok(p.v.muted)
    assert.equal(p.mics.length, 0, 'nobody is asked for a microphone by joining')
  }
  assert.equal(a.urls[0], 'ws://x/parties/voice/BASE1')
  assert.equal(a.v.people()[0].name, 'N b')

  // Talk does nothing while muted
  a.v.talk(true)
  assert.ok(!a.v.talking)
  a.v.talk(false)

  // mic on: still silent until Talk is held
  assert.ok(await a.v.setMuted(false))
  a.hear(5)
  assert.equal(a.mics.length, 1)
  assert.deepEqual(a.heardBy, [a.mics[0], a.mics[0]])
  assert.equal(a.mics[0].enabled, false)
  a.v.talk(true)
  assert.equal(a.mics[0].enabled, true)
  await w.clock.pass(100)
  b.hear(5)
  assert.ok(b.v.people().find((x) => x.who === 'a')!.live)
  assert.ok(b.v.people().find((x) => x.who === 'a')!.speaking)
  assert.ok(!b.v.people().find((x) => x.who === 'c')!.live)
  a.v.talk(false)
  assert.equal(a.mics[0].enabled, false)
  await w.clock.pass(400)
  b.hear(5)
  assert.ok(!b.v.people().some((x) => x.live || x.speaking))

  // always on
  a.v.setMode('open')
  assert.ok(a.v.talking && a.mics[0].enabled)

  // volume by distance; out of earshot the mic does not even go out
  const near = Math.max(...b.loud)
  await w.clock.pass(100)
  b.hear(15)
  assert.ok(Math.max(...b.loud) < near && Math.max(...b.loud) > 0)
  await w.clock.pass(100)
  b.hear(40)
  assert.deepEqual(b.loud, [0, 0])
  await w.clock.pass(100)
  b.hear(null)
  assert.deepEqual(b.loud, [0, 0])
  await w.clock.pass(100)
  a.hear(40)
  assert.deepEqual(a.heardBy, [null, null])
  await w.clock.pass(100)
  a.hear(5)
  assert.deepEqual(a.heardBy, [a.mics[0], a.mics[0]])

  // muting one person is only mine
  b.v.mutePerson('a', true)
  b.hear(1)
  assert.deepEqual(b.loud.sort(), [0, 1])
  assert.equal(personLine(b.v.people().find((x) => x.who === 'a')!), 'Muted by you')
  b.v.mutePerson('a', false)
  b.hear(1)
  assert.deepEqual(b.loud, [1, 1])

  // mute: the microphone is let go of, at once and everywhere
  void a.v.setMuted(true)
  assert.ok(a.mics[0].stopped)
  assert.deepEqual(a.heardBy, [null, null])
  assert.equal(a.v.micState, 'off')

  // block: apart for both, no notes through, and it is remembered
  b.v.block('a', true)
  await w.clock.pass(100)
  assert.deepEqual(b.v.people().map((x) => x.who), ['c'])
  assert.deepEqual(a.v.people().map((x) => x.who), ['c'])
  assert.deepEqual(b.v.blocked(), [{ who: 'a', name: 'N a' }])
  assert.match(b.store.get('eb_voice')!, /"a"/)
  a.v.leave()
  a.v.join()
  b.v.leave()
  await w.clock.pass(100)
  b.v.join()
  await w.clock.pass(100)
  assert.deepEqual(b.v.people().map((x) => x.who), ['c'], 'still apart after both came anew')
  assert.deepEqual(a.v.people().map((x) => x.who), ['c'])
  b.v.block('a', false)
  await w.clock.pass(100)
  assert.deepEqual(b.v.people().map((x) => [x.who, x.link]), [['c', 'on'], ['a', 'on']])
  assert.equal(a.v.people().length, 2)

  // everybody leaves: the room is gone
  for (const p of [a, b, c]) p.v.leave()
  await settle()
  assert.equal(w.rooms.size, 0)
}

// ---- the microphone ---------------------------------------------------------------------------------------------------
{
  const w = new World()
  const [a] = await together(w, 'a')
  const no = (name: string) => async (): Promise<Track> => {
    throw Object.assign(new Error('no'), { name })
  }
  for (const [name, state] of [['NotAllowedError', 'denied'], ['NotFoundError', 'missing'], ['NotReadableError', 'busy']]) {
    a.answer = no(name)
    assert.equal(await a.v.setMuted(false), false)
    assert.ok(a.v.muted)
    assert.equal(a.v.micState, state)
  }
  // muted again, or gone, while the browser still asks: what comes late is let go of
  for (const change of [() => void a.v.setMuted(true), () => a.v.leave()]) {
    let give = (_: Track): void => {}
    a.answer = () => new Promise((r) => (give = r))
    const on = a.v.setMuted(false)
    assert.equal(a.v.micState, 'asking')
    assert.match(stateLine(a.v), /asking/)
    change()
    const late = new Track()
    give(late)
    assert.equal(await on, false)
    assert.ok(late.stopped && a.v.muted)
  }
  assert.equal(await a.v.setMuted(false), false, 'no microphone outside of voice')
  // unplugged
  a.answer = async () => new Track()
  a.v.join()
  await w.clock.pass(100)
  assert.ok(await a.v.setMuted(false))
  a.mics.at(-1)!.onended!()
  assert.ok(a.v.muted)
}

// ---- trouble on the way -----------------------------------------------------------------------------------------------
{
  const w = new World()
  const [a, b] = await together(w, 'a', 'b')
  await a.v.setMuted(false)
  a.v.setMode('open')
  // the connection drops without the server knowing: the same page gets its place back
  a.cut(false)
  await settle()
  assert.equal(a.v.state, 'joining')
  assert.equal(a.mics[0].enabled, false)
  await w.clock.pass(1000)
  assert.equal(a.v.state, 'on')
  assert.ok(a.v.talking, 'and is heard as before')
  assert.deepEqual(b.v.people().map((x) => [x.who, x.link, x.live]), [['a', 'on', true]])

  // a link that breaks is made anew
  const made = b.conns.length
  for (const p of [a, b]) p.conns.at(-1)!.go('failed')
  assert.equal(b.v.people()[0].link, 'failed')
  await w.clock.pass(2000)
  assert.equal(b.v.people()[0].link, 'on')
  assert.equal(b.conns.length, made + 1)

  // somebody else under the same id does not push them out
  const thief = w.person('a')
  thief.v.join()
  await w.clock.pass(3000)
  assert.equal(thief.v.state, 'joining')
  assert.equal(a.v.state, 'on')
  await w.clock.pass(20000)
  assert.equal(thief.v.state, 'failed')
  assert.equal(a.v.state, 'on')

  // nobody there any more
  w.offline = true
  b.cut(true)
  await w.clock.pass(90000)
  assert.equal(b.v.state, 'failed')
  assert.equal(b.v.trouble, 'offline')
  w.offline = false
  b.v.join()
  await w.clock.pass(100)
  assert.equal(b.v.state, 'on')
}

// two networks that cannot reach each other: said, and tried again, not for ever at the same pace
{
  const w = new World()
  w.walls = true
  const [a, b] = await together(w, 'a', 'b')
  assert.equal(personLine(b.v.people()[0]), 'Connecting')
  await w.clock.pass(12500)
  assert.equal(personLine(b.v.people()[0]), 'No connection, trying again')
  await w.clock.pass(120000)
  assert.ok(b.conns.length <= 6)
  assert.equal(a.v.state, 'on')
  w.walls = false
  await w.clock.pass(60000)
  assert.deepEqual([a, b].map((p) => p.v.people()[0].link), ['on', 'on'])
}

// ---- the room ---------------------------------------------------------------------------------------------------------
{
  const w = new World({ most: 2 })
  const [, , c] = await together(w, 'a', 'b', 'c')
  assert.deepEqual([c.v.state, c.v.trouble], ['failed', 'full'])
  assert.equal(w.rooms.at('BASE1').size, 2)
}
{
  const w = new World({ allow: (who, pass, room) => pass === `${who}@${room}` })
  const a = w.person('a', { pass: 'a@BASE1' })
  const b = w.person('b', { pass: 'a@BASE1' })
  a.v.join()
  b.v.join()
  await w.clock.pass(100)
  assert.deepEqual([a.v.state, b.v.state, b.v.trouble], ['on', 'failed', 'not-allowed'])
}
{
  // raw pages: an old one, a silent one, a noisy one, and notes to nobody
  const w = new World()
  const raw = (): { peer: Peer; got: { t: string; why?: string; id?: number }[]; code: number } => {
    const r = { got: [] as { t: string; why?: string; id?: number }[], code: 0, peer: null as unknown as Peer }
    r.peer = { send: (t) => void r.got.push(JSON.parse(t)), close: (c) => void (r.code = c) }
    return r
  }
  const room = w.rooms.at('R')
  const old = raw()
  room.open(old.peer)
  room.message(old.peer, JSON.stringify({ ...joinMsg, v: VOICE_PROTOCOL + 1 }))
  assert.equal(old.got[0].why, 'version')
  assert.equal(old.code, 4002)
  const quiet = raw()
  const loud = raw()
  room.open(quiet.peer)
  room.open(loud.peer)
  room.message(quiet.peer, JSON.stringify({ t: 'note', to: 1, d: { k: 'offer', n: 1, sdp: 'v=0' } }))
  room.message(loud.peer, JSON.stringify(joinMsg))
  assert.deepEqual(loud.got.map((m) => m.t), ['welcome'], 'nothing from one who has not joined')
  room.message(loud.peer, JSON.stringify({ t: 'note', to: 99, d: { k: 'offer', n: 1, sdp: 'v=0' } }))
  for (let i = 0; i < 200; i++) room.message(loud.peer, 'x')
  assert.equal(loud.code, 4008)
  await w.clock.pass(17000)
  assert.equal(quiet.code, 4003)
  assert.equal(w.rooms.size, 0)
}

console.log('voice: ok')
