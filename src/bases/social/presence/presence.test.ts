// Visitors in a base: the wire, the room's rules, and above all that a crowd of them is seen to walk smoothly.
import assert from 'node:assert/strict'
import { CLOSE, NET } from '../../../net/protocol.ts'
import { FACTION_IDS } from '../../core/index.ts'
import type { Visitor } from './client.ts'
import {
  FACTION_BADGES, FIGURES, PRESENCE, PRESENCE_PROTOCOL, PRESENCE_TROUBLE, PresenceHub, Track, VisitorFigures, factionBadge, parsePresence, plateSpot, readBaseId,
  type PresenceServerMsg, type Shown, type VisitorFigure,
} from './index.ts'
import { SimClock, SimNet, TOP_SPEED, Wanderer } from './lab/sim.ts'

const HELLO = { t: 'hello', v: PRESENCE_PROTOCOL, name: 'Ren', f: 'tide', look: { skin: 'warm', hair: 'own', accent: 'moss' }, token: '', key: '', x: 0, z: 0, yaw: 0 }

// ---- the wire ------------------------------------------------------------------------------------------------------
{
  assert.deepEqual(parsePresence(JSON.stringify(HELLO)), HELLO)
  const wild = parsePresence(JSON.stringify({ ...HELLO, name: '  <b>Zed</b>\n\u202e ', look: { skin: '"><img>', hair: 7 }, x: 1e9, yaw: 7, token: 5 }))
  assert.ok(wild?.t === 'hello')
  if (wild?.t === 'hello') {
    assert.ok(!/[<>\n\u202e]/.test(wild.name), wild.name)
    assert.deepEqual(wild.look, { skin: 'own', hair: 'own', accent: 'own' })
    assert.equal(wild.x, PRESENCE.half)
    assert.ok(Math.abs(wild.yaw) <= Math.PI)
    assert.equal(wild.token, '')
  }
  const at = { t: 'at', c: 5, x: 1.23, z: -4, yaw: 0.5, m: true }
  assert.deepEqual(parsePresence(JSON.stringify(at)), at)
  for (const bad of ['', 'null', '[]', '{', '{"t":"at"}', JSON.stringify({ ...at, x: '1' }), JSON.stringify({ ...at, x: null }), JSON.stringify({ ...HELLO, f: 'iron' }), '{"t":"dance"}', ' '.repeat(NET.maxMessage + 1), 5, null])
    assert.equal(parsePresence(bad), null, String(bad).slice(0, 40))
  assert.equal(readBaseId('ab12'), 'AB12')
  for (const bad of ['', 'a/b', '../x', 'x'.repeat(33), 4, null]) assert.equal(readBaseId(bad), null)
}

// ---- the room ------------------------------------------------------------------------------------------------------

class Page {
  got: PresenceServerMsg[] = []
  shut = 0
  readonly room: NonNullable<ReturnType<PresenceHub['room']>>
  constructor(room: ReturnType<PresenceHub['room']>, hello: object | null = {}) {
    assert.ok(room)
    this.room = room!
    this.room.open(this)
    if (hello) this.say({ ...HELLO, ...hello })
  }
  send(text: string): void {
    this.got.push(JSON.parse(text) as PresenceServerMsg)
  }
  close(code: number): void {
    this.shut = code
  }
  say(m: object): void {
    this.room.message(this, JSON.stringify(m))
  }
  last<T extends PresenceServerMsg['t']>(t: T): (PresenceServerMsg & { t: T }) | undefined {
    return this.got.filter((m) => m.t === t).pop() as (PresenceServerMsg & { t: T }) | undefined
  }
}
const rand = (n: number): number => Math.floor(Math.random() * n)

{
  // the owner always gets in, visitors up to the base's limit
  const clock = new SimClock()
  const hub = new PresenceHub({ clock, rand, capacityOf: () => 2, owns: (base, key) => key === `key-of-${base}`, maxRooms: 1 })
  const a = new Page(hub.room('home'), { name: 'A' })
  const b = new Page(hub.room('HOME'), { name: 'B' })
  assert.equal(a.last('welcome')?.cap, 2)
  assert.deepEqual(b.last('welcome')?.who.map((w) => w.name), ['A'])
  assert.equal(a.last('join')?.who.name, 'B')
  const c = new Page(hub.room('home'))
  assert.equal(c.last('refused')?.why, 'full')
  assert.equal(c.shut, CLOSE.refused)
  const fake = new Page(hub.room('home'), { key: 'let me in' })
  assert.equal(fake.last('refused')?.why, 'full')
  const own = new Page(hub.room('home'), { name: 'Owner', key: 'key-of-HOME' })
  assert.equal(own.last('welcome')?.who.length, 2)
  assert.equal(a.last('join')?.who.host, true)
  assert.equal(a.room.visitors, 2)
  assert.equal(a.room.everybody, 3)
  // the owner on another device: the same place, not a second owner
  const own2 = new Page(hub.room('home'), { name: 'Owner', key: 'key-of-HOME' })
  assert.equal(own.shut, CLOSE.replaced)
  assert.equal(own2.last('welcome')?.id, own.last('welcome')?.id)
  assert.equal(a.room.everybody, 3)
  // one base only on this server
  assert.equal(hub.room('OTHER'), null)
  // leaving makes room at once
  b.say({ t: 'leave' })
  assert.equal(a.last('gone')?.id, b.last('welcome')?.id)
  const d = new Page(hub.room('home'), { name: 'D' })
  assert.ok(d.last('welcome'))
  // a dropped connection keeps its place for a while, and gets it back with its token
  const token = d.last('welcome')!.token
  d.room.closed(d)
  clock.run(3000)
  assert.equal(new Page(hub.room('home')).last('refused')?.why, 'full')
  const back = new Page(hub.room('home'), { token })
  assert.equal(back.last('welcome')?.id, d.last('welcome')?.id)
  back.room.closed(back)
  const beat = (n: number): void => {
    for (let i = 0; i < n; i++) {
      for (const p of [a, own2]) p.say({ t: 'ping', c: 0 })
      clock.run(1000)
    }
  }
  beat(PRESENCE.grace + 1)
  assert.equal(a.last('gone')?.id, d.last('welcome')?.id)
  assert.equal(a.room.visitors, 1)
  // the silent are taken for gone, and an empty room closes
  clock.run((PRESENCE.silent + PRESENCE.grace + 2) * 1000)
  assert.equal(a.shut, CLOSE.silent)
  assert.equal(hub.rooms.size, 0)
}
{
  // limits nobody can talk a base out of; pages that say nothing, nonsense or too much
  const clock = new SimClock()
  assert.equal(new PresenceHub({ clock, rand, capacityOf: () => 999 }).room('X')?.capacity, PRESENCE.mostVisitors)
  assert.equal(new PresenceHub({ clock, rand }).room('X')?.capacity, PRESENCE.visitors)
  const hub = new PresenceHub({ clock, rand })
  const mute = new Page(hub.room('B'), null)
  const old = new Page(hub.room('B'), { v: 0 })
  assert.equal(old.last('refused')?.why, 'version')
  const odd = new Page(hub.room('B'), null)
  odd.say({ t: 'at', c: 1, x: 0, z: 0, yaw: 0, m: true })
  assert.equal(odd.room.everybody, 0)
  const loud = new Page(hub.room('B'))
  for (let i = 0; i < 400; i++) loud.say({ t: 'ping', c: i })
  assert.equal(loud.shut, CLOSE.flood)
  clock.run((PRESENCE.hello + 1) * 1000)
  assert.equal(mute.shut, CLOSE.silent)
  // a crowd that never says hello cannot fill the server
  const crowd = Array.from({ length: 12 }, () => new Page(hub.room('B'), null))
  assert.ok(crowd.some((p) => p.last('refused')?.why === 'busy'))
}
{
  // no jumping across the base, and nobody talks while all stand still
  const clock = new SimClock()
  const hub = new PresenceHub({ clock, rand })
  const a = new Page(hub.room('B'))
  const b = new Page(hub.room('B'))
  clock.run(1000)
  const quiet = a.got.length
  clock.run(3000)
  assert.equal(a.got.length, quiet)
  let was = 0
  for (let i = 0; i < 30; i++) {
    b.say({ t: 'at', c: i * 100, x: 200, z: 0, yaw: 0, m: true })
    clock.run(100)
  }
  const s = a.last('snap')!.p[0]
  assert.ok(s[2] > 12 && s[2] < 12 + 3.2 * TOP_SPEED * 1.2, `went ${s[2]} m in 3 s`)
  // times only go forward, whatever clock the page says it has
  for (const m of a.got) if (m.t === 'snap') {
    assert.ok(m.p[0][1] > was && m.p[0][1] <= m.ms, `${m.p[0][1]}`)
    was = m.p[0][1]
  }
  b.say({ t: 'at', c: -1e15, x: 200, z: 0, yaw: 0, m: true })
  clock.run(100)
  assert.ok(a.last('snap')!.p[0][1] > was)
}

// ---- smooth --------------------------------------------------------------------------------------------------------

interface Smooth { jolt: number; fast: number; off: number; pace: number; chars: number }

/** A full base watched for a while: the worst frame-to-frame change of velocity, the top speed, how far anybody is from
 *  where they really were (allowing for the delay), and legs against ground. */
function watch(fps: number, latency: number, jitter: number, seconds = 25): Smooth {
  const net = new SimNet(7, { latency, jitter })
  const people = Array.from({ length: PRESENCE.visitors }, (_, i) => new Wanderer(net, i))
  const me = people[0]
  const dt = 1 / fps
  const past = new Map<string, { x: number; z: number }[]>()
  const last = new Map<string, { x: number; z: number; vx: number; vz: number }>()
  const r: Smooth = { jolt: 0, fast: 0, off: 0, pace: 0, chars: 0 }
  let slips = 0
  let n = 0
  for (let i = 0; i < seconds * fps; i++) {
    net.clock.run(dt * 1000)
    for (const p of people) {
      p.update(dt)
      const name = p.client === me.client ? 'me' : String(people.indexOf(p))
      const trail = past.get(name) ?? []
      trail.push({ x: p.walker.x, z: p.walker.z })
      past.set(name, trail)
    }
    if (i < 3 * fps) continue
    assert.equal(me.client.visitors.length, people.length - 1)
    for (const v of me.client.visitors) {
      const key = String(people.findIndex((p) => p !== me && p.client['id'] === v.id))
      const l = last.get(key)
      const vx = l ? (v.x - l.x) / dt : NaN
      const vz = l ? (v.z - l.z) / dt : NaN
      if (l) {
        if (!Number.isNaN(l.vx)) r.jolt = Math.max(r.jolt, Math.hypot(vx - l.vx, vz - l.vz))
        r.fast = Math.max(r.fast, Math.hypot(vx, vz))
        slips += Math.abs(v.speed - Math.hypot(vx, vz))
        n++
      }
      last.set(key, { x: v.x, z: v.z, vx, vz })
      const trail = past.get(key)!
      let off = Infinity
      for (let k = Math.max(0, i - Math.ceil(0.8 * fps)); k <= i; k++) off = Math.min(off, Math.hypot(trail[k].x - v.x, trail[k].z - v.z))
      r.off = Math.max(r.off, off)
    }
  }
  r.pace = slips / n
  r.chars = Math.max(...net.sockets.map((s) => s.received)) / seconds
  for (const p of people) p.client.leave()
  return r
}
for (const [fps, latency, jitter] of [[60, 20, 10], [60, 70, 60], [30, 70, 60], [120, 50, 40]] as const) {
  const r = watch(fps, latency, jitter)
  const what = `${fps} fps, ${latency}+${jitter} ms: ${JSON.stringify(r, (_, v: unknown) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v))}`
  console.log(`  ${what}`)
  // (a real walker who pushes off or stops changes speed by 5 m/s in one 0.1 s step: never shown in one frame)
  assert.ok(r.jolt < 1.6 * Math.max(1, 60 / fps), `jolt, ${what}`)
  assert.ok(r.fast < TOP_SPEED * 1.35, `fast, ${what}`)
  assert.ok(r.off < 0.35, `off the path, ${what}`)
  assert.ok(r.pace < 0.35, `legs, ${what}`)
  assert.ok(r.chars < 6000, `traffic, ${what}`)
}

{
  // one walker at a steady run is shown at a steady run, however the steps arrive; then stands, exactly there
  const t = new Track()
  const out: Shown = { x: 0, z: 0, yaw: 0, speed: 0, turnRate: 0 }
  t.reset(0, 0, 0, 0, out)
  const v = 4
  const late = [20, 60, 25, 90, 30, 45]
  const queue: { at: number; due: number; x: number; go: boolean }[] = []
  for (let i = 0; i <= 40; i++) queue.push({ at: 1000 + i * 100, due: 1000 + i * 100 + late[i % late.length], x: v * i * 0.1, go: i < 40 })
  let x = 0
  for (let now = 500; now < 7000; now += 1000 / 60) {
    while (queue.length && queue[0].due <= now) {
      const s = queue.shift()!
      t.push(s.at, s.x, 0, Math.PI / 2, s.go, now)
    }
    t.show(now, 1 / 60, out)
    const pace = (out.x - x) * 60
    x = out.x
    assert.ok(pace >= -1e-6, `never backwards: ${pace} at ${now}`)
    if (now > 2200 && now < 4700) assert.ok(Math.abs(pace - v) < v * 0.16, `${pace} m/s at ${now}`)
  }
  assert.equal(Math.round(out.x * 1000), 16000)
  assert.equal(out.speed, 0)
  assert.equal(out.turnRate, 0)
  // put somewhere else: there at once, not run across
  t.push(7100, 100, 0, 0, false, 7120)
  for (let now = 7000; now < 7800; now += 16) {
    t.show(now, 0.016, out)
    assert.ok(out.x < 16.01 || out.x === 100, `${out.x}`)
  }
  assert.equal(out.x, 100)
}

// ---- in and out, dropped lines -------------------------------------------------------------------------------------
{
  const net = new SimNet(3, { latency: 30, jitter: 10 })
  const log: string[] = []
  const a = new Wanderer(net, 0, { onJoin: (v) => log.push(`+${v.name}`), onLeave: (v) => log.push(`-${v.name}`) })
  const run = (s: number, who: Wanderer[]): void => {
    for (let i = 0; i < s * 60; i++) {
      net.clock.run(1000 / 60)
      for (const w of who) w.update(1 / 60)
    }
  }
  run(1, [a])
  const b = new Wanderer(net, 1)
  run(2, [a, b])
  assert.deepEqual(log, ['+Mizuki'])
  assert.equal(a.client.state, 'in')
  const seen = a.client.visitors[0]
  // the line breaks: nobody vanishes, and the same visitor walks on
  net.sockets[1].end(1006)
  assert.equal(b.client.state, 'reconnecting')
  run(1, [a, b])
  b.client.wake()
  run(2, [a, b])
  assert.equal(b.client.state, 'in')
  assert.equal(b.client.visitors.length, 1)
  assert.equal(a.client.visitors[0], seen)
  assert.deepEqual(log, ['+Mizuki'])
  assert.ok(Math.hypot(seen.x - b.walker.x, seen.z - b.walker.z) < 2.5)
  // the same for the one who looks on: nobody hops when the line is back
  net.sockets[0].end(1006)
  run(0.3, [a, b])
  a.client.wake()
  let hop = 0
  for (let i = 0; i < 120; i++) {
    const { x, z } = seen
    run(1 / 60, [a, b])
    hop = Math.max(hop, Math.hypot(seen.x - x, seen.z - z) * 60)
  }
  assert.equal(a.client.visitors[0], seen)
  assert.ok(hop < 20, `${hop} m/s`)
  b.client.leave()
  run(0.5, [a])
  assert.deepEqual(log, ['+Mizuki', '-Mizuki'])
  assert.equal(a.client.visitors.length, 0)
  a.client.leave()
  assert.equal(a.client.state, 'idle')
  run(0.5, [])
  assert.equal(net.hub.rooms.size, 0)
  // a full base says so
  const small = new SimNet(3, { latency: 10, jitter: 0 }, { capacityOf: () => 1 })
  const in1 = small.client()
  const in2 = small.client()
  in1.enter({ x: 0, z: 0, yaw: 0, speed: 0 })
  in2.enter({ x: 0, z: 0, yaw: 0, speed: 0 })
  small.clock.run(500)
  assert.equal(in1.state, 'in')
  assert.equal(in2.state, 'failed')
  assert.equal(in2.trouble, 'full')
  assert.ok(PRESENCE_TROUBLE.full)
  in1.leave()
}

// ---- bodies --------------------------------------------------------------------------------------------------------
{
  const tell = { made: 0, gone: 0, inScene: 0 }
  const fake = (): VisitorFigure => {
    tell.made++
    const root = { position: { set() {} }, rotation: { y: 0 }, removeFromParent: () => tell.inScene-- }
    return { root: root as unknown as VisitorFigure['root'], state: { speed: 0, grounded: true, vy: 0, turnRate: 0, lookYaw: 0, baseY: 0 }, update() {}, dispose: () => tell.gone++ }
  }
  const people = Array.from({ length: 6 }, (_, i): Visitor => ({ id: i + 1, name: `V${i}`, faction: 'gale', look: { skin: 'own', hair: 'own', accent: 'own' }, host: false, x: i * 6, z: 0, yaw: 0, speed: 0, turnRate: 0 }))
  let making = 0
  let atOnce = 0
  const parent = { add: () => tell.inScene++ } as unknown as VisitorFigure['root']
  const f = new VisitorFigures({
    parent, most: 3,
    make: async () => {
      atOnce = Math.max(atOnce, ++making)
      await Promise.resolve()
      making--
      return fake()
    },
  })
  const go = async (list: Visitor[], camX: number, n = 60): Promise<void> => {
    for (let i = 0; i < n; i++) {
      f.update(1 / 20, list, camX, 0)
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    }
  }
  await go(people, 0)
  assert.equal(f.bodies, 3)
  assert.equal(atOnce, 1)
  assert.equal(tell.inScene, 3)
  await go(people, 30) // (the other end of the yard: others are near now)
  assert.equal(f.bodies, 3)
  assert.equal(tell.made - tell.gone, 3)
  await go(people.slice(5), 30)
  assert.equal(f.bodies, 1)
  f.dispose()
  assert.equal(tell.inScene, 0)
  assert.equal(tell.made, tell.gone)
  // no body to be had: asked again, not every frame
  let asked = 0
  const none = new VisitorFigures({ parent, make: async () => (asked++, null) })
  for (let i = 0; i < 20 * (FIGURES.again + 2); i++) {
    none.update(1 / 20, people.slice(0, 1), 0, 0)
    await Promise.resolve()
    await Promise.resolve()
  }
  assert.equal(asked, 2)
}

// ---- nameplates ----------------------------------------------------------------------------------------------------
{
  const eye = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
  const proj = [1, 0, 0, 0, 0, 2, 0, 0, 0, 0, -1, -1, 0, 0, -0.2, 0]
  const o = { x: 0, y: 0, scale: 0, alpha: 0, far: 0 }
  plateSpot(eye, proj, 0, 0, -10, 844, 390, o)
  assert.deepEqual([o.x, o.y, o.alpha], [422, 195, 1])
  plateSpot(eye, proj, 5, 2, -10, 844, 390, o)
  assert.ok(o.x > 422 && o.y < 195)
  assert.equal(plateSpot(eye, proj, 0, 0, 10, 844, 390, o).alpha, 0) // behind
  assert.equal(plateSpot(eye, proj, 0, 0, -40, 844, 390, o).alpha, 0) // far off
  assert.equal(plateSpot(eye, proj, 30, 0, -10, 844, 390, o).alpha, 0) // beside the picture
  assert.equal(new Set(FACTION_IDS.map((f) => FACTION_BADGES[f])).size, 4)
  for (const f of FACTION_IDS) assert.match(factionBadge(f), /^<svg [^>]*aria-label="\w+"/)
}
console.log('bases presence: ok')
