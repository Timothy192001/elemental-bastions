import assert from 'node:assert/strict'
import { bakeList, type Baked } from './baker.ts'
import { CombatAudio, PACK } from './combat-audio.ts'
import { COMBAT_SOUNDS, COMBAT_SOUND_IDS, type CombatSound } from './combat-sounds.ts'
import { GESTURES, RETURNS, STUCK, unlockOnGesture, wake } from './unlock.ts'

// ── a stand-in for Web Audio: records what is built and set ──
interface Step { how: string; v: number; t: number }
class Param {
  value = 0
  steps: Step[] = []
  setValueAtTime(v: number, t: number): void { this.value = v; this.steps.push({ how: 'set', v, t }) }
  linearRampToValueAtTime(v: number, t: number): void { this.value = v; this.steps.push({ how: 'ramp', v, t }) }
  cancelScheduledValues(): void { this.steps.length = 0 }
}
class Node_ {
  kind: string
  to: Node_[] = []
  gain = new Param()
  pan = new Param()
  frequency = new Param()
  Q = new Param()
  playbackRate = new Param()
  threshold = new Param()
  ratio = new Param()
  attack = new Param()
  release = new Param()
  type = ''
  buffer: { duration: number; length: number } | null = null
  started: number | null = null
  constructor(kind: string) { this.kind = kind }
  connect(n: Node_): void { this.to.push(n) }
  start(t: number): void { this.started = t }
  stopped: number | null = null
  stop(t: number): void { this.stopped = t }
}
class Ctx {
  state = 'suspended'
  currentTime = 1
  destination = new Node_('speakers')
  nodes: Node_[] = []
  resumes = 0
  /** what a resume leads to */
  allow = true
  private add(kind: string): Node_ { const n = new Node_(kind); this.nodes.push(n); return n }
  createGain(): Node_ { return this.add('gain') }
  createBiquadFilter(): Node_ { return this.add('filter') }
  createStereoPanner(): Node_ { return this.add('pan') }
  createDynamicsCompressor(): Node_ { return this.add('limiter') }
  createBufferSource(): Node_ { return this.add('source') }
  createBuffer(_c: number, length: number, rate: number) {
    const data = new Float32Array(length)
    return { length, duration: length / rate, getChannelData: () => data }
  }
  resume(): Promise<void> {
    this.resumes++
    if (!this.allow) return Promise.reject(new Error('not a gesture'))
    this.state = 'running'
    return Promise.resolve()
  }
  suspends = 0
  suspend(): Promise<void> { this.suspends++; this.state = 'suspended'; return Promise.resolve() }
  sources(): Node_[] { return this.nodes.filter((n) => n.kind === 'source') }
}
const real = (c: Ctx): AudioContext => c as unknown as AudioContext

/** Everything ready at once, as short silences of the right length. */
const instant = (done: Baked): void => {
  for (const { id, take } of bakeList()) done(id, take, new Float32Array(Math.round(COMBAT_SOUNDS[id].seconds * 32000)))
}
const plugged = (): { ctx: Ctx; bus: Node_; room: Node_; a: CombatAudio } => {
  const ctx = new Ctx()
  ctx.state = 'running'
  const bus = new Node_('bus')
  const room = new Node_('room')
  const a = new CombatAudio(instant)
  a.attach(real(ctx), bus as unknown as AudioNode, room as unknown as AudioNode)
  return { ctx, bus, room, a }
}

// ── the list to make: every take once, all first takes before any second, the short ones first ──
const list = bakeList()
assert.equal(list.length, COMBAT_SOUND_IDS.reduce((n, id) => n + COMBAT_SOUNDS[id].takes, 0))
assert.equal(new Set(list.map((j) => `${j.id}${j.take}`)).size, list.length)
assert.equal(new Set(list.slice(0, COMBAT_SOUND_IDS.length).map((j) => j.id)).size, COMBAT_SOUND_IDS.length)
assert.equal(list[0].id, 'punch-swish')

// ── before the sounds are made, `play` says so and the caller falls back ──
{
  const none = new CombatAudio(() => undefined)
  assert.equal(none.play('hit-thud'), false, 'nothing without a context')
  none.attach(real(new Ctx()), new Node_('bus') as unknown as AudioNode)
  assert.equal(none.ready('hit-thud'), false)
  assert.equal(none.play('hit-thud'), false, 'nothing until it is made')
}

// ── every sound plays, as one source each, into the mixer's bus ──
{
  const { ctx, bus, a } = plugged()
  for (const id of COMBAT_SOUND_IDS) {
    ctx.currentTime += 3
    const was = ctx.sources().length
    assert.equal(a.play(id), true)
    assert.equal(ctx.sources().length, was + 1, `${id} is one source`)
    const src = ctx.sources()[was]
    assert.equal(src.started, ctx.currentTime)
    const amp = src.to[0]
    assert.ok(Math.abs(amp.gain.value - PACK.gain * COMBAT_SOUNDS[id].level) < 1e-9, `${id} has its level`)
    assert.equal(amp.to[0].to[0], bus, 'through the pack\'s own level into the mixer')
  }
  assert.equal(a.made.played, COMBAT_SOUND_IDS.length)
}

// ── size, distance, delay ──
{
  const { ctx, room, a } = plugged()
  a.play('earth-pillar', { size: 2, delay: 0.2, place: { gain: 0.5, pan: -0.6, lowpass: 2000 }, wet: 0.4 })
  const src = ctx.sources()[0]
  assert.equal(src.started, 1.2)
  assert.ok(src.playbackRate.value < 0.95, 'bigger is lower')
  const far = src.to[0]
  assert.equal(far.kind, 'filter')
  assert.equal(far.frequency.value, 2000)
  const amp = far.to[0]
  assert.ok(Math.abs(amp.gain.value - PACK.gain * Math.SQRT2 * 0.5) < 1e-9)
  assert.equal(amp.to[0].to[0], room)
  assert.equal(amp.to[1].kind, 'pan')
  assert.equal(amp.to[1].pan.value, -0.6)
}

// ── a flip goes the way the body goes ──
{
  const whip = (dir: 'front' | 'back' | 'left' | 'right'): { pan: Step[]; rate: Step[] } => {
    const { ctx, a } = plugged()
    a.play('flip-whip', { whip: dir })
    return { pan: ctx.nodes.find((n) => n.kind === 'pan')?.pan.steps ?? [], rate: ctx.sources()[0].playbackRate.steps }
  }
  const [l, r, f, b] = [whip('left'), whip('right'), whip('front'), whip('back')]
  assert.ok(l.pan[0].v > 0 && l.pan[1].v < 0, 'left: from right to left')
  assert.ok(r.pan[0].v < 0 && r.pan[1].v > 0, 'right: from left to right')
  assert.equal(f.pan.length, 0)
  const rise = (s: Step[]): number => s[s.length - 1].v / s[s.length - 2].v
  assert.ok(rise(f.rate) > 1.2 && rise(b.rate) < 0.85, 'forward rises, backward falls')
}

// ── a repeated blow: not twice at once, and not the same take twice running ──
{
  const { ctx, a } = plugged()
  a.play('hit-heavy')
  ctx.currentTime += 0.01
  assert.equal(a.play('hit-heavy'), true, 'taken care of')
  assert.equal(ctx.sources().length, 1, 'but not doubled')
  assert.ok(a.heard('body') && !a.heard('earth'))
  ctx.currentTime += 0.2
  assert.ok(!a.heard('body'))
  for (let i = 0; i < 20; i++) {
    a.play('hit-heavy')
    ctx.currentTime += 1
  }
  const s = ctx.sources()
  assert.equal(s.length, 21)
  for (let i = 1; i < s.length; i++) assert.notEqual(s[i].buffer, s[i - 1].buffer)
}

// ── a crowd cannot use up the voices: the player's own blows still sound; finished sounds free theirs ──
{
  const { ctx, a } = plugged()
  const place = { gain: 0.5, pan: 0, lowpass: 20000 }
  for (const id of COMBAT_SOUND_IDS) a.play(id, { place })
  assert.equal(a.made.played, PACK.voices)
  assert.equal(a.made.dropped, COMBAT_SOUND_IDS.length - PACK.voices)
  const left = COMBAT_SOUND_IDS.slice(PACK.voices)
  a.play(left[0])
  assert.equal(a.made.played, PACK.voices + 1)
  ctx.currentTime += 5
  a.play(left[1], { place })
  assert.equal(a.made.played, PACK.voices + 2)
}

// ── the same sound in quick succession: never more than its share at once, the oldest fades out for the newest ──
{
  const { ctx, a } = plugged()
  for (let i = 0; i < 40; i++) {
    a.play('earth-shatter')
    ctx.currentTime += 0.3
    const on = ctx.sources().filter((s) => s.started! + 1 > ctx.currentTime && (s.stopped === null || s.stopped > ctx.currentTime))
    assert.ok(on.length <= PACK.each, `${on.length} at once`)
  }
  assert.equal(a.made.played, 40, 'the newest is always heard')
  assert.ok(a.made.stolen > 20)
  const gone = ctx.sources()[0]
  const fade = gone.to[0].gain.steps
  assert.deepEqual([fade[fade.length - 1].how, fade[fade.length - 1].v], ['ramp', 0], 'without a click')
  // thunder answers one bolt, not every one of a storm of them
  const before = a.made.played
  for (let i = 0; i < 10; i++) {
    a.play('thunder-far')
    ctx.currentTime += 0.2
  }
  assert.equal(a.made.played, before + 1)
}
// ── a crowd's feet have their own few voices, and yours is always among them ──
{
  const { ctx, a } = plugged()
  const place = { gain: 0.5, pan: 0, lowpass: 20000 }
  const steps = ['step-grass', 'step-dirt', 'step-stone', 'step-wood', 'step-water', 'step-lavaRock'] as const
  for (const id of steps) a.play(id, { place })
  assert.equal(a.made.played, PACK.family.step)
  ctx.currentTime += 0.09
  a.play('step-grass')
  assert.equal(a.made.played, PACK.family.step! + 1)
  assert.equal(a.made.stolen, 1)
}
// ── all voices taken: your own blow takes the quietest one's ──
{
  const { a } = plugged()
  for (const id of COMBAT_SOUND_IDS) a.play(id, { gain: id === 'air-blade' ? 0.01 : 1 })
  assert.equal(a.made.dropped, 0)
  assert.ok(a.made.stolen > 0)
}

// ── mute and volume: at once, without a click, and nothing is started while it is off ──
{
  const { ctx, a } = plugged()
  const out = ctx.nodes[0]
  assert.equal(a.toggleMute(), true)
  const fade = out.gain.steps[out.gain.steps.length - 1]
  assert.deepEqual([fade.how, fade.v], ['ramp', 0])
  assert.ok(fade.t - ctx.currentTime <= 0.02)
  assert.equal(a.play('hit-thud'), true)
  assert.equal(ctx.sources().length, 0)
  a.setVolume(0.4)
  assert.ok(!a.muted, 'turning it up ends the mute')
  assert.equal(out.gain.value, 0.4)
  a.setVolume(7)
  assert.equal(a.volume, 1)
  a.setVolume(NaN)
  assert.equal(a.volume, 1)
  a.setVolume(0)
  a.play('hit-thud')
  assert.equal(ctx.sources().length, 0)
  a.setVolume(1)
  assert.equal(a.toggleMute(), true)
  assert.equal(a.toggleMute(), false)
  a.play('hit-thud')
  assert.equal(ctx.sources().length, 1)
}

// ── unlocking ──
/** A page whose gestures are fired by hand. */
function page(): { addEventListener(t: string, fn: () => void): void; removeEventListener(t: string, fn: () => void): void; fire(t: string): void; count(): number } {
  const on = new Map<string, Set<() => void>>()
  return {
    addEventListener(t, fn) { if (!on.has(t)) on.set(t, new Set()); on.get(t)!.add(fn) },
    removeEventListener(t, fn) { on.get(t)?.delete(fn) },
    fire(t) { for (const fn of on.get(t) ?? []) fn() },
    count: () => [...on.values()].reduce((n, s) => n + s.size, 0),
  }
}
{
  // iPhone Safari: the start of a touch is refused, the end of it is accepted
  const p = page()
  let ctx: Ctx | null = null
  let opened = 0
  const stop = unlockOnGesture(p, () => {
    if (!ctx) { ctx = new Ctx(); opened++ }
    return real(ctx)
  }, () => ctx as unknown as AudioContext | null)
  assert.equal(p.count(), GESTURES.length + RETURNS.length)
  p.fire('focus')
  assert.equal(opened, 0, 'looking at the page makes no sound context: a gesture does')
  const now = (): Ctx => ctx!
  p.fire('pointerdown')
  now().state = 'suspended'
  now().allow = false
  p.fire('touchstart')
  assert.equal(now().state, 'suspended')
  now().allow = true
  p.fire('touchend')
  assert.equal(now().state, 'running')
  assert.equal(opened, 1, 'one context only')
  assert.ok(now().sources().every((s) => s.buffer!.length === 1 && s.to[0] === now().destination), 'a silent sample opens old iPhones')
  // running: a tap costs nothing
  const [resumes, nodes] = [now().resumes, now().nodes.length]
  p.fire('click')
  assert.deepEqual([now().resumes, now().nodes.length], [resumes, nodes])
  // a phone call takes the sound away: the next tap brings it back
  now().state = 'interrupted'
  p.fire('touchend')
  assert.equal(now().state, 'running')
  stop()
  assert.equal(p.count(), 0)
}
{
  // back from another app: the sound comes back by itself where the system lets it, else with the next tap
  const p = page()
  const ctx = new Ctx()
  let at = 0
  unlockOnGesture(p, () => real(ctx), () => real(ctx), () => at)
  ctx.state = 'interrupted'
  ctx.allow = false
  p.fire('visibilitychange')
  await Promise.resolve()
  assert.equal(ctx.state, 'interrupted', 'refused, and nothing thrown')
  ctx.allow = true
  p.fire('pageshow')
  assert.equal(ctx.state, 'running')
  // 'running', but its clock stands still: a dead context is woken by the second tap
  const was = ctx.resumes
  p.fire('touchend')
  at += STUCK / 2
  p.fire('click')
  assert.equal(ctx.suspends, 0, 'one tap is several gestures: no hurry')
  at += STUCK
  p.fire('touchend')
  assert.deepEqual([ctx.suspends, ctx.resumes, ctx.state], [1, was + 1, 'running'])
  // one whose clock goes on is left alone, however long it plays
  for (let i = 0; i < 5; i++) {
    at += 3
    ctx.currentTime += 3
    p.fire('touchend')
  }
  assert.equal(ctx.suspends, 1)
}
{
  // no Web Audio at all: silent, not broken
  const p = page()
  unlockOnGesture(p, () => null, () => null)
  p.fire('click')
  assert.equal(new CombatAudio(instant).unlock(), null)
  const shut = new Ctx()
  shut.state = 'closed'
  assert.equal(wake(real(shut)), false)
  assert.equal(shut.resumes, 0)
}
{
  // on its own: old Safari's prefixed context, its own limiter, one context however often it is asked
  const g = globalThis as unknown as { window?: unknown }
  g.window = { webkitAudioContext: Ctx }
  const a = new CombatAudio(instant)
  const c = a.unlock()
  assert.ok(c)
  assert.equal(a.unlock(), c)
  assert.equal(a.context, c)
  assert.equal((c as unknown as Ctx).nodes[0].kind, 'limiter')
  assert.equal(a.play('thunderbolt' satisfies CombatSound), true)
  delete g.window
}
await Promise.resolve()
console.log('combat audio ok')

// the lasting sounds' and the soundtrack's own checks (run from here, so package.json's one long line stays as it is)
await import('./held-audio.test.ts')
await import('./soundtrack.test.ts')
