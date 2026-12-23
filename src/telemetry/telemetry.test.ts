import assert from 'node:assert/strict'
import { httpAdapter, type Batch, type TelemetryAdapter } from './adapter.ts'
import { cleanEvent, MAX_SECONDS, type PlayEvent } from './events.ts'
import { PLAY_ELEMENTS, PLAY_MODES, playElement, playMode } from './names.ts'
import { Ring, RING, type KeyStore } from './ring.ts'
import { report, summarize } from './summary.ts'
import { Tracker } from './tracker.ts'

class Mem implements KeyStore {
  m = new Map<string, string>()
  full = false
  getItem(k: string): string | null { return this.m.get(k) ?? null }
  setItem(k: string, v: string): void {
    if (this.full) throw new Error('full')
    this.m.set(k, v)
  }
  removeItem(k: string): void { this.m.delete(k) }
}

const DAY = Date.UTC(2026, 11, 23, 15, 42)
let t = DAY
const make = (store: KeyStore | null, o: { adapter?: TelemetryAdapter; optOut?: boolean; size?: number } = {}) => new Tracker({ store, now: () => t, ...o })
const last = (x: Tracker): PlayEvent => x.ring.events().at(-1)!

// ---- names ----
{
  assert.equal(PLAY_MODES.length, 4)
  assert.equal(PLAY_ELEMENTS.length, 4)
  for (const m of PLAY_MODES) assert.equal(playMode(m), m)
  for (const m of ['duel', 'trial', 'trial2', 'online']) assert.equal(playMode(m), 'arena-1v1')
  assert.equal(playMode('stand'), 'city-stand')
  for (const m of ['siege', 'conquest', 'assault', 'depth', 'constructor', '']) assert.equal(playMode(m), 'other', m)
  assert.deepEqual(['fire', 'water', 'earth', 'air', 'gale'].map(playElement), ['flame', 'tide', 'stone', 'gale', 'gale'])
  assert.equal(playElement('constructor'), null)
}

// ---- only known words and numbers get in ----
{
  const e = cleanEvent({ n: 1, visit: 'abcd1234', day: '2026-12-23', kind: 'end', mode: 'Tim', game: 'Tim', element: 'Tim', name: 'Tim', id: 'eb-secret', seconds: 1e9, result: 'Tim' })
  assert.deepEqual(e, { n: 1, visit: 'abcd1234', day: '2026-12-23', kind: 'end', mode: 'other', seconds: MAX_SECONDS, result: 'draw' })
  assert.equal(cleanEvent({ n: 1, visit: 'Tim Smith', day: '2026-12-23', kind: 'end' }), null)
  assert.equal(cleanEvent({ n: 1, visit: 'abcd1234', day: '2026-12-23T15:42', kind: 'end' }), null)
  assert.equal(cleanEvent('end'), null)
}

// ---- a visit: pick, play, rematch, start over, leave ----
{
  const store = new Mem()
  const x = make(store)
  x.pick('duel')
  x.start('duel', 'fire')
  x.fighting()
  t += 90_000
  x.end('win')
  assert.equal(last(x).seconds, 90)
  assert.equal(last(x).result, 'win')
  x.start('duel', 'fire', () => 12)
  assert.equal(last(x).rematch, true, 'the same again after an end is a rematch')
  x.start('duel', 'fire')
  assert.equal(last(x).rematch, false, 'starting over is not')
  const over = x.ring.events().at(-2)!
  assert.deepEqual([over.kind, over.exit, over.stage, over.seconds], ['drop', 'restart', 'loading', 12])
  x.fighting()
  x.end('loss')
  x.start('duel', 'water')
  assert.equal(last(x).rematch, false, 'another element is not a rematch')
  x.fighting()
  t += 30_000
  x.leave()
  assert.deepEqual([last(x).kind, last(x).exit, last(x).stage, last(x).seconds], ['drop', 'menu', 'fight', 30])
  const n = x.ring.events().length
  x.leave()
  x.end('win')
  x.fighting()
  assert.equal(x.ring.events().length, n, 'calls that do not fit do nothing')
  x.pick('stand')
  x.leave()
  assert.equal(last(x).stage, 'setup')
  // after the end screen the menu is no drop, and the same match picked again from there no rematch
  x.start('stand', 'air')
  x.end('win')
  x.leave()
  assert.equal(last(x).kind, 'end')
  x.start('stand', 'air')
  assert.equal(last(x).rematch, false)
  x.end('win')
  assert(!store.getItem(RING.key)!.includes('15:42'), 'no time of day')
}

// ---- a page that never came back ----
{
  const store = new Mem()
  const a = make(store)
  a.start('stand', 'earth', () => 77)
  a.fighting()
  a.save()
  const b = make(store) // (the next visit)
  assert.deepEqual([last(b).kind, last(b).exit, last(b).stage, last(b).seconds, last(b).element], ['drop', 'closed', 'fight', 77, 'stone'])
  assert.equal(make(store).ring.events().length, b.ring.events().length, 'counted once')
  b.start('stand', 'earth', () => 5)
  b.close()
  assert.equal(last(b).exit, 'closed')
  const n = b.ring.events().length
  assert.equal(make(store).ring.events().length, n, 'a closed page is not counted again')
}

// ---- the ring ----
{
  const store = new Mem()
  const x = make(store, { size: 5 })
  for (let i = 0; i < 9; i++) x.pick('duel')
  assert.deepEqual(x.ring.events().map((e) => e.n), [5, 6, 7, 8, 9])
  const two = make(store, { size: 5 })
  two.pick('stand')
  x.pick('duel')
  assert.deepEqual(x.ring.events().map((e) => e.n), [7, 8, 9, 10, 11], 'two tabs, one list')
  store.setItem(RING.key, '{broken')
  x.pick('duel')
  assert.equal(x.ring.events().length, 1)
  store.full = true
  x.pick('duel')
  x.pick('duel')
  assert.equal(x.ring.events().length, 3, 'a full storage: in memory')
  const none = make(null)
  none.pick('duel')
  assert.equal(none.ring.events().length, 1)
  store.full = false
  const y = new Ring(store)
  y.clear()
  assert.equal(y.events().length, 0)
}

// ---- sending: only with a yes, only from then on, again after a failure ----
{
  const got: Batch[] = []
  let up = true
  const adapter: TelemetryAdapter = { send: async (b) => (up ? !!got.push(b) : false) }
  const store = new Mem()
  const x = make(store, { adapter })
  x.pick('duel')
  await x.flush()
  assert.equal(got.length, 0, 'nothing without a yes')
  x.setShare(true)
  await x.flush()
  assert.equal(got.length, 0, 'what came before the yes stays here')
  up = false
  for (let i = 0; i < 60; i++) x.pick('stand')
  await x.flush()
  up = true
  await x.flush()
  assert.deepEqual(got.map((b) => b.events.length), [50, 10])
  await x.flush()
  assert.equal(got.length, 2, 'nothing twice')
  const thrown = make(store, { adapter: { send: () => Promise.reject(new Error('offline')) } })
  thrown.pick('duel')
  await thrown.flush()
  assert.equal(thrown.ring.unsent(9).length, 1)
  x.setShare(false)
  await x.flush()
  assert.equal(got.length, 2)
  const no = make(new Mem(), { adapter, optOut: true })
  no.setShare(true)
  no.pick('duel')
  await no.flush()
  assert.equal(got.length, 2, 'the browser said no')
}
{
  assert.throws(() => httpAdapter('http://example.com/e'))
  let init: RequestInit | undefined
  const a = httpAdapter('https://example.com/e', (async (_: unknown, i?: RequestInit) => ((init = i), new Response(null, { status: 204 }))) as typeof fetch)
  assert.equal(await a.send({ v: 1, events: [] }, true), true)
  assert.deepEqual([init?.credentials, init?.referrerPolicy, init?.keepalive], ['omit', 'no-referrer', true])
  assert.equal(await httpAdapter('https://example.com/e', (async () => new Response(null, { status: 500 })) as typeof fetch).send({ v: 1, events: [] }, false), false)
}

// ---- the summary ----
{
  const x = make(new Mem())
  const play = (mode: string, el: string, secs: number) => {
    x.start(mode, el, () => secs)
    x.fighting()
    x.end('win')
  }
  play('duel', 'fire', 60)
  play('duel', 'fire', 100)
  play('duel', 'fire', 80)
  play('arena-3v3', 'air', 200)
  x.start('large-3v3', 'water', () => 40)
  x.fighting()
  x.leave()
  const s = summarize(x.ring.events())
  assert.deepEqual([s.all.starts, s.all.finishes, s.all.rematches, s.all.drops], [5, 4, 2, 1])
  assert.equal(s.all.finishRate, 0.8)
  assert.equal(s.modes['arena-1v1'].medianSeconds, 80)
  assert.equal(s.modes['arena-1v1'].rematchRate, 2 / 3)
  assert.equal(s.modes['large-3v3'].dropAt.fight, 1)
  assert.equal(s.modes['large-3v3'].medianDropSeconds, 40)
  assert.equal(s.elements.gale.finishes, 1)
  assert.deepEqual([s.replayed[0].mode, s.replayed[0].element, s.replayed[0].rematches], ['arena-1v1', 'flame', 2])
  assert.match(report(x.ring.events()), /1\. 1v1 Arena as Flame: 2 rematches \(67%\)/)
  assert.equal(summarize([]).all.rematchRate, 0)
}
console.log('telemetry: names, clean events, a visit, closed pages, ring, sending, summary ok')
