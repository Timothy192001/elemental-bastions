import assert from 'node:assert/strict'
import { FACTION_IDS } from '../../bases/core/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { RATE } from '../../audio/dsp.ts'
import { TAKES, bakeCue } from './cues.ts'
import { Footfalls, type Body } from './footfalls.ts'
import { RaidReader, type RaidTold } from './raid.ts'
import { Recovery, WAKE, watchPage, type Page, type Sleeper } from './recovery.ts'
import { CAP, CUES, JOLT, JoltGate, RAID, Spring, VoiceCap, loudAt } from './rules.ts'
import { HitSound, type Bus } from './sound.ts'

const node = (globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }).process

// ---- the sounds: every faction has one, short, never over full, silent at the end ----

for (const f of FACTION_IDS) assert.ok(CUES.includes(f), `${f} is heard`)
for (const id of CUES) {
  const takes = Array.from({ length: TAKES }, (_, n) => bakeCue(id, n))
  for (const d of takes) {
    let peak = 0
    for (const v of d) peak = Math.max(peak, Math.abs(v))
    assert.ok(peak > 0.5 && peak <= 0.95, `${id} peaks at ${peak}`)
    assert.ok(d.length / RATE <= 0.4, `${id} is short`)
    assert.ok(Math.abs(d[d.length - 1]) < 0.01, `${id} ends without a click`)
    // crisp: it is at its loudest at once
    assert.ok(d.findIndex((v) => Math.abs(v) > peak * 0.6) / RATE < 0.02, `${id} starts at once`)
  }
  assert.ok(takes[0].some((v, i) => v !== takes[1][i]), `${id} has two takes`)
  assert.deepEqual(bakeCue(id, 0), takes[0])
}

// ---- how many at once ----

{
  // sixty soldiers struck in one frame are one sound
  const c = new VoiceCap()
  let n = 0
  for (let i = 0; i < 60; i++) if (c.ask('stone', 0.17, 5) > 0) n++
  assert.equal(n, 1)
  assert.equal(c.made.dropped, 59)
}
{
  // ten seconds of the worst there can be: every cue asked for sixty times a frame
  const c = new VoiceCap()
  const starts: number[] = []
  let most = 0
  for (let f = 0; f < 600; f++) {
    const now = f / 60
    for (let k = 0; k < 60; k++) if (c.ask(CUES[k % CUES.length], 0.4, now) > 0) starts.push(now)
    most = Math.max(most, c.live(now))
    assert.ok(c.live(now) <= CAP.voices)
  }
  assert.ok(most >= CAP.voices - CAP.kept, 'the room there is gets used')
  for (const t of starts) assert.ok(starts.filter((s) => s >= t && s < t + 1).length <= CAP.second, 'never more than so many a second')
}
{
  // the last place is kept for a guard or a parry, however many blows land
  const c = new VoiceCap()
  for (let k = 0; k < 9; k++) for (const f of FACTION_IDS) c.ask(f, 9, 1 + k * 0.1)
  assert.equal(c.live(2), CAP.voices - CAP.kept)
  assert.equal(c.ask('flame', 9, 2.5), 0)
  assert.ok(c.ask('parry', 9, 2.5) > 0)
  assert.equal(c.ask('guard', 9, 2.6), 0, 'and then it is full')
}
{
  // no more than two of a kind; the more there are, the quieter; all of them together never as loud as three alone
  const c = new VoiceCap()
  const loud = [c.ask('tide', 9, 1), c.ask('tide', 9, 1.1), c.ask('tide', 9, 1.2), c.ask('gale', 9, 1.3), c.ask('stone', 9, 1.4), c.ask('parry', 9, 1.5)]
  assert.equal(loud[0], 1)
  assert.ok(loud[1] < 1 && loud[1] > 0)
  assert.equal(loud[2], 0)
  assert.ok(loud.reduce((a, b) => a + b, 0) < 3.5)
  c.clear()
  assert.equal(c.live(1.5), 0)
  assert.equal(c.ask('tide', 9, 1.5), 1)
}

// ---- the player: through the game's own mixer, one source a sound, nothing into a clock that stands still ----

class Param { value = 0 }
class AudioNodeStub {
  gain = new Param()
  pan = new Param()
  buffer: unknown = null
  onended: (() => void) | null = null
  started = 0
  to: AudioNodeStub | null = null
  connect(o: AudioNodeStub): AudioNodeStub { return (this.to = o) }
  disconnect(): void { this.to = null }
  start(): void { this.started++ }
}
class ContextStub implements Sleeper {
  state = 'running'
  currentTime = 1
  sources: AudioNodeStub[] = []
  asked: string[] = []
  /** a phone that wants a tap first */
  refuses = false
  suspend(): Promise<void> { this.asked.push('suspend'); this.state = 'suspended'; return Promise.resolve() }
  resume(): Promise<void> {
    this.asked.push('resume')
    if (this.refuses) return Promise.reject(new Error('NotAllowedError'))
    this.state = 'running'
    return Promise.resolve()
  }
  createBuffer(_c: number, n: number, rate: number) { const d = new Float32Array(n); return { duration: n / rate, getChannelData: () => d } }
  createBufferSource() { const s = new AudioNodeStub(); this.sources.push(s); return s }
  createGain() { return new AudioNodeStub() }
  createStereoPanner() { return new AudioNodeStub() }
}
const rig = () => {
  const ctx = new ContextStub()
  const out = new AudioNodeStub()
  const bus = { muted: false, getContext: () => ctx, output: () => out }
  const sound = new HitSound(bus as unknown as Bus)
  return { ctx, out, bus, sound }
}
{
  const { ctx, out, bus, sound } = rig()
  assert.equal(sound.play('stone'), false, 'not made yet')
  for (let i = 0; i < 40; i++) sound.prepare()
  assert.ok(sound.ready)
  for (let i = 0; i < 60; i++) sound.play('stone')
  assert.equal(ctx.sources.length, 1, 'sixty blows, one node')
  const s = ctx.sources[0]
  assert.equal(s.to?.to, out, 'into the effects bus')
  assert.ok(s.to!.gain.value > 0 && s.to!.gain.value < 0.2)
  const amp = s.to!
  s.onended?.()
  assert.equal(amp.to, null, 'and cleared away')
  ctx.currentTime = 9
  bus.muted = true
  assert.equal(sound.play('tide'), false)
  bus.muted = false
  for (const state of ['suspended', 'interrupted', 'closed']) {
    ctx.state = state
    assert.equal(sound.play('tide'), false, `nothing is piled up while it is ${state}`)
  }
  ctx.state = 'running'
  assert.equal(sound.play('tide', 1, 0.5), true)
  assert.equal(ctx.sources[1].to?.to?.pan.value, 0.5)
}

// ---- the knock of the picture ----

{
  const g = new JoltGate()
  let n = 0
  for (let f = 0; f < 60; f++) for (let k = 0; k < 20; k++) if (g.ask('light', 1 + f / 60) > 0) n++
  assert.ok(n >= 8 && n <= 1 / JOLT.gap + 1, `${n} a second`)
  // a harder one does not wait, a softer one does
  g.clear()
  assert.equal(g.ask('light', 5), JOLT.size.light)
  assert.equal(g.ask('heavy', 5.01), JOLT.size.heavy)
  assert.equal(g.ask('light', 5.02), 0)
  assert.equal(g.ask('heavy', 5.02), 0)
}
for (const hz of [20, 60, 120]) {
  const s = new Spring()
  s.knock(1, 0, JOLT.size.heavy)
  let out = 0
  for (let i = 0; i < hz * 2; i++) {
    s.step(1 / hz)
    out = Math.max(out, Math.hypot(s.x, s.y))
    assert.ok(s.x >= 0, 'it does not swing over')
  }
  assert.ok(out <= JOLT.size.heavy * 1.05 && out > JOLT.size.heavy * 0.5, `${hz} Hz: ${out}`)
  assert.ok(s.still, 'at rest again')
  // however many land
  for (let i = 0; i < 300; i++) {
    s.knock(0.6, -0.8, JOLT.size.hurt)
    s.step(1 / hz)
    assert.ok(Math.hypot(s.x, s.y) <= JOLT.most + 1e-9)
  }
}

// ---- the raid: one blow told a frame ----

interface Man { id: number; x: number; y: number; z: number; hp: number }
const field = (n: number) => {
  const men: Man[] = Array.from({ length: n }, (_, id) => ({ id, x: 0, y: 0, z: 2 + id, hp: 200 }))
  const raid = { health: 100, raid: { raiders: men } }
  return { men, raid, reader: new RaidReader(raid as unknown as CityDefense) }
}
const HERO = { x: 0, y: 0, z: 0 }
{
  const { men, raid, reader } = field(60)
  const told: string[] = []
  const tell: RaidTold = { landed: (heavy, far, _dx, dz) => told.push(`${heavy ? 'heavy' : 'light'} ${far} ${Math.sign(dz)}`), hurt: (_dx, dz) => told.push(`hurt ${Math.sign(dz)}`) }
  const frame = () => { told.length = 0; reader.update(HERO, tell); return told.join(', ') }
  assert.equal(frame(), '', 'nobody is news')
  for (const m of men) m.hp -= 40
  assert.equal(frame(), 'light 2 1', 'sixty struck: the nearest')
  men[5].hp -= RAID.heavy
  assert.equal(frame(), 'heavy 7 1')
  for (const m of men) m.hp -= 24
  assert.equal(frame(), '', 'the garrison\'s own arrows are not told')
  raid.health -= 20
  assert.equal(frame(), 'hurt -1', 'away from the nearest blade')
  raid.health -= 1
  assert.equal(frame(), '', 'a burn is no blow')
  raid.health = 100
  assert.equal(frame(), '', 'nor is getting well')
  men[0] = { id: 300, x: 0, y: 0, z: 2, hp: 50 }
  assert.equal(frame(), '', 'somebody new is not somebody struck')
  assert.equal(loudAt(3), 1)
  assert.ok(loudAt(20) < 1 && loudAt(20) > loudAt(40))
  assert.equal(loudAt(999), 0)
}

// ---- leaving and coming back ----

class PageStub {
  hidden = false
  on = new Map<string, Set<() => void>>()
  addEventListener(t: string, f: () => void): void { this.on.set(t, (this.on.get(t) ?? new Set()).add(f)) }
  removeEventListener(t: string, f: () => void): void { this.on.get(t)?.delete(f) }
  fire(t: string): void { for (const f of this.on.get(t) ?? []) f() }
  get count(): number { return [...this.on.values()].reduce((n, s) => n + s.size, 0) }
}
const away = (ctx: Sleeper | null = new ContextStub()) => {
  const did: string[] = []
  const doc = new PageStub()
  const win = new PageStub()
  const r = new Recovery({ letGo: () => did.push('let go'), pause: () => did.push('pause'), settle: () => did.push('settle'), sound: () => ctx })
  const off = watchPage({ doc, win } as unknown as Page, r)
  const hide = () => { doc.hidden = true; doc.fire('visibilitychange') }
  const show = () => { doc.hidden = false; doc.fire('visibilitychange') }
  const run = (s: number, each?: () => void) => { for (let t = 0; t < s; t += 1 / 60) { each?.(); r.step(1 / 60) } }
  return { did, doc, win, r, off, hide, show, run }
}
{
  const ctx = new ContextStub()
  const p = away(ctx)
  p.hide()
  p.win.fire('pagehide') // (a phone says it twice)
  assert.deepEqual(p.did, ['let go', 'pause', 'settle'], 'held things let go of, and the match is paused, once')
  assert.equal(ctx.state, 'suspended')
  p.run(3)
  p.win.fire('focus') // (still hidden)
  assert.ok(p.r.away)
  assert.deepEqual(ctx.asked, ['suspend'], 'nothing is asked for behind a locked screen')
  p.did.length = 0
  p.show()
  p.win.fire('pageshow')
  p.win.fire('focus')
  assert.deepEqual(p.did, ['let go', 'settle'], 'and not paused or unpaused on the way back: that is the player\'s')
  assert.equal(ctx.state, 'running')
  p.run(1, () => (ctx.currentTime += 1 / 60))
  assert.ok(!p.r.waking)
  assert.deepEqual(ctx.asked, ['suspend', 'resume'])
  p.off()
  assert.equal(p.doc.count + p.win.count, 0, 'nobody listens any more')
}
{
  // an iPhone that wants a tap: asked a few times, then left to the tap; what the refusal says is not thrown
  const ctx = new ContextStub()
  const p = away(ctx)
  p.hide()
  ctx.refuses = true
  p.show()
  p.run(8)
  assert.equal(ctx.asked.filter((a) => a === 'resume').length, WAKE.tries.length)
  assert.ok(!p.r.waking)
}
{
  // away again before the sound was granted: it must not begin behind the locked screen, and comes with the next return
  const ctx = new ContextStub()
  const p = away(ctx)
  p.hide()
  ctx.refuses = true
  p.show()
  p.hide()
  assert.equal(ctx.asked.at(-1), 'suspend')
  ctx.refuses = false
  p.show()
  assert.equal(ctx.state, 'running')
}
{
  // refused at first, granted a moment later
  const ctx = new ContextStub()
  const p = away(ctx)
  p.hide()
  ctx.refuses = true
  p.show()
  ctx.refuses = false
  p.run(0.5)
  assert.equal(ctx.state, 'running')
}
{
  // it says it runs, and its clock stands still: off and on again, once
  const ctx = new ContextStub()
  const p = away(ctx)
  p.hide()
  p.show()
  ctx.asked.length = 0
  p.run(3)
  assert.deepEqual(ctx.asked, ['suspend', 'resume'])
  assert.equal(p.r.made.restarted, 1)
}
{
  // a phone call takes the sound while the game is in sight
  const ctx = new ContextStub()
  const p = away(ctx)
  p.run(1.5)
  ctx.state = 'interrupted'
  p.run(1.5, () => (ctx.currentTime += 1 / 60))
  assert.equal(ctx.state, 'running')
}
{
  // a player who never tapped has no sound to bring back; and without any sound nothing breaks
  const ctx = new ContextStub()
  ctx.state = 'suspended'
  const p = away(ctx)
  p.hide()
  p.show()
  p.run(3)
  assert.deepEqual(ctx.asked, [])
  const q = away(null)
  q.hide()
  q.show()
  q.run(3)
  assert.equal(q.r.made.back, 1)
}

// ---- cheap: sixty soldiers fought over at 60 frames a second leave next to nothing for the garbage man ----

{
  const { men, reader } = field(60)
  const spring = new Spring()
  const gate = new JoltGate()
  const cap = new VoiceCap()
  const p = away()
  let now = 0
  const tell: RaidTold = {
    landed: (heavy) => {
      cap.ask('flame', 0.18, now)
      const m = gate.ask(heavy ? 'heavy' : 'light', now)
      if (m > 0) spring.knock(1, 0, m)
    },
    hurt: () => undefined,
  }
  const turn = (n: number) => {
    for (let i = 0; i < n; i++) {
      now += 1 / 60
      for (let k = i % 7; k < men.length; k += 7) men[k].hp -= 40
      reader.update(HERO, tell)
      spring.step(1 / 60)
      p.r.step(1 / 60)
    }
  }
  turn(6000)
  const t0 = performance.now()
  turn(6000)
  const ms = (performance.now() - t0) / 6000
  const left = Array.from({ length: 9 }, () => {
    const heap = node.memoryUsage().heapUsed
    turn(600)
    return (node.memoryUsage().heapUsed - heap) / 600
  }).sort((a, b) => a - b)
  assert.ok(Math.abs(left[4]) < 600, `${left[4]} bytes a frame`)
  assert.ok(ms < 0.2, `${ms} ms a frame`)
  console.log(`combat-hit-feel-audio-polish ok: ${left[4].toFixed(0)} bytes and ${ms.toFixed(4)} ms a frame with sixty raiders`)
}

// ---- the feet, looked at every frame (what is heard of them: tests/audio-foley-polish.vitest.ts) ----

{
  const joint = () => ({ matrixWorld: { elements: new Array<number>(16).fill(0.5) } })
  const boots = [0, 1].map(() => ({ ball: joint() }))
  const touched = { boots }
  const body = { root: joint(), animator: { touching: () => touched } } as unknown as Body
  const feet = new Footfalls(rig().bus as unknown as Bus, () => body)
  feet.update(1 / 60, true)
  // (so little time that it never looks for the body again, which is twice a second)
  const DT = 1e-6
  const turn = (n: number, v: number) => {
    for (let i = 0; i < n; i++) {
      for (const o of [body.root, boots[0].ball, boots[1].ball]) o.matrixWorld.elements[12] += v * DT
      feet.update(DT, true)
    }
  }
  const left = [0, 7].map((v) => {
    turn(20000, v)
    return Array.from({ length: 9 }, () => {
      const heap = node.memoryUsage().heapUsed
      turn(3000, v)
      return (node.memoryUsage().heapUsed - heap) / 3000
    }).sort((a, b) => a - b)[4]
  })
  // (40 on a quiet machine; on a busy one the code is made fast later. Asking for the ground's height was 920)
  assert.ok(left.every((b) => Math.abs(b) < 400), `${left} bytes a frame for the feet, standing and running`)
  feet.dispose()
  console.log(`the feet: ${left.map((b) => b.toFixed(0)).join(' and ')} bytes a frame, standing and running`)
}
