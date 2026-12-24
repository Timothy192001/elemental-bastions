// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/city-soundscape/city-soundscape.test.ts
import assert from 'node:assert/strict'
import { seeded } from '../../../audio/dsp.ts'
import { FACTION_IDS } from '../../core/index.ts'
import { CITY_AIR, gustAt, layerGain, swellAt } from './factionAmbienceSynth.ts'
import { DRUM_PART, HORNS, WAR, crossfade, drumHits, drumStep, hornSeconds, waveTension } from './siegeWarDrums.ts'
import { STATION, addTalker, hearStation, levelTo, nearestStation, starterStations, stationRound } from './stationProximityAudio.ts'
import { SYNTH } from './synth.ts'
import { STATION_KINDS, createCitySoundscape, type CitySoundscapeOptions, type SoundscapeBus, type Station } from './index.ts'

// ---- a stand-in for Web Audio that is as strict as the browser about what it is told

class Param {
  value = 0
  target = 0
  private ok(v: number, t: number): void {
    assert(Number.isFinite(v) && Number.isFinite(t) && t >= 0, `a parameter was given ${v} at ${t}`)
  }
  setValueAtTime(v: number, t: number) { this.ok(v, t); this.value = this.target = v }
  linearRampToValueAtTime(v: number, t: number) { this.ok(v, t); this.value = this.target = v }
  exponentialRampToValueAtTime(v: number, t: number) { this.ok(v, t); assert(v > 0, 'an exponential ramp to nothing'); this.target = v }
  setTargetAtTime(v: number, t: number, k: number) { this.ok(v, t); assert(k > 0); this.value = this.target = v }
  cancelScheduledValues() {}
}
class Node_ {
  ctx: Ctx
  outs = new Set<Node_>()
  constructor(ctx: Ctx) { this.ctx = ctx }
  get context() { return this.ctx }
  connect(n: Node_) { this.outs.add(n); this.ctx.wired.add(this) }
  disconnect() { this.outs.clear(); this.ctx.wired.delete(this) }
}
class Source extends Node_ {
  frequency = new Param(); detune = new Param(); type = ''; buffer: unknown = null; loop = false
  onended: (() => void) | null = null
  at = -1
  end = Infinity
  start(t = 0) { assert(this.at < 0 && t >= this.ctx.currentTime, 'started twice, or in the past'); this.at = t; this.ctx.sources.add(this) }
  stop(t = this.ctx.currentTime) { assert(this.at >= 0, 'stopped before it began'); this.end = Math.max(t, this.at) }
}
class Loop extends Source { loopStart = 0 }
class Ctx {
  state = 'suspended'
  currentTime = 0
  sampleRate = 8000
  wired = new Set<Node_>()
  sources = new Set<Source>()
  destination = new Node_(this)
  createGain() { return Object.assign(new Node_(this), { gain: new Param() }) }
  createBiquadFilter() { return Object.assign(new Node_(this), { type: '', frequency: new Param(), Q: new Param() }) }
  createStereoPanner() { return Object.assign(new Node_(this), { pan: new Param() }) }
  createDelay() { return Object.assign(new Node_(this), { delayTime: new Param() }) }
  createDynamicsCompressor() { return Object.assign(new Node_(this), { threshold: new Param(), ratio: new Param() }) }
  createOscillator() { return new Source(this) }
  createBufferSource() { return new Loop(this) }
  createBuffer(_c: number, n: number, rate: number) {
    const d = new Float32Array(n)
    return { duration: n / rate, getChannelData: () => d }
  }
  async resume() { this.state = 'running' }
  async suspend() { this.state = 'suspended' }
  async close() { this.state = 'closed' }
  pass(s: number) {
    this.currentTime += s
    for (const x of [...this.sources]) if (x.end <= this.currentTime) { this.sources.delete(x); x.onended?.() }
  }
}
const HERE = { x: 0, z: 0, yaw: 0 }
function rig(o: Partial<CitySoundscapeOptions> = {}) {
  const ctx = new Ctx()
  ctx.state = 'running'
  const buses = { ambience: ctx.createGain(), sfx: ctx.createGain() }
  const city = createCitySoundscape({ faction: 'tide', output: (b: SoundscapeBus) => buses[b] as unknown as AudioNode, touch: false, ...o })
  const run = (s: number, ear = HERE, each?: () => void): void => {
    for (let i = 0; i < Math.round(s * 30); i++) { ctx.pass(1 / 30); city.update(ear); each?.() }
  }
  return { ctx, city, run, buses }
}

// ---- the rules

for (let t = 0; t < 400; t += 0.05) {
  for (const p of [0, 1.7, 5]) for (const f of [gustAt, swellAt]) { const v = f(t, p); assert(v >= 0 && v <= 1, `${f.name} ${v}`) }
  assert(Math.abs(swellAt(t + 0.05) - swellAt(t)) < 0.05, 'the surf jumps')
}
assert.equal(layerGain(0.2, 0.7, 1), 0.2)
assert(Math.abs(layerGain(0.2, 0.75, 0) - 0.05) < 1e-9)
for (const f of FACTION_IDS) assert(CITY_AIR[f].noise.length >= 3 && CITY_AIR[f].specks.length >= 2, f)
assert.equal(new Set(FACTION_IDS.flatMap((f) => CITY_AIR[f].specks.map((s) => s.id))).size, 8, 'no two cities share a sound')

for (const kind of STATION_KINDS) {
  const at = (d: number) => hearStation(HERE, { kind, x: 0, z: d })
  let last = 1.01
  for (let d = STATION.near; d <= STATION.far[kind]; d += 0.5) {
    const h = at(d)
    assert(h.gain < last && h.gain >= 0, 'it gets quieter with every step away')
    last = h.gain
  }
  assert.equal(at(1).gain, 1)
  assert.equal(at(STATION.far[kind] + 1).gain, 0)
  assert(at(4).lowpass > at(20).lowpass)
  // facing +z, right is -x
  assert(hearStation(HERE, { kind, x: -10, z: 0 }).pan > 0.5 && hearStation(HERE, { kind, x: 10, z: 0 }).pan < -0.5)
  const rnd = seeded(4)
  for (let i = 0; i < 200; i++) {
    const r = stationRound(kind, rnd)
    assert(r.beats.length > 0 && r.seconds > r.beats[r.beats.length - 1].at)
    r.beats.forEach((b, n) => assert(b.gain > 0 && b.gain <= 1 && (n === 0 || b.at >= r.beats[n - 1].at), 'in order'))
  }
}
assert.equal(nearestStation([{ kind: 'training', x: 9, z: 0 }, { kind: 'training', x: 3, z: 0 }], 'training', HERE)!.x, 3)
assert.equal(nearestStation([], 'training', HERE), null)
for (const f of FACTION_IDS) assert.deepEqual(starterStations(f, 3).map((s) => s.kind), [...STATION_KINDS])
{
  const d = new Float32Array(16000)
  for (let i = 0; i < STATION.murmur.talkers; i++) addTalker(d, 8000, seeded(i))
  levelTo(d, STATION.murmur.rms)
  const top = d.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
  assert(top > STATION.murmur.rms && top < 0.3, `the murmur peaks at ${top}`)
  levelTo(new Float32Array(4), 1) // silence stays silence
}

for (const lines of Object.values(DRUM_PART)) for (const l of lines) assert(/^[.0-9]{16}$/.test(l.bar), l.bar)
{
  // each further wave plays more, and quicker
  const strokes = (tension: number): number => { let n = 0; for (let i = 0; i < 64; i++) n += drumHits(i, tension).length; return n }
  let last = 0
  for (let w = 1; w <= 6; w++) { const n = strokes(waveTension(w)); assert(n >= last, `wave ${w}`); last = n }
  assert(strokes(1) > strokes(waveTension(1)) * 3)
  assert(drumStep(1) < drumStep(0) && Math.abs(drumStep(0) - 15 / WAR.bpm[0]) < 1e-9)
  assert.equal(drumHits(0, 0)[0].hard, 1)
  assert.deepEqual([waveTension(0), waveTension(99)], [WAR.wave.first, 1])
  assert.deepEqual(crossfade(0), { drums: 0, bed: 1 })
  assert(crossfade(1).drums === 1 && Math.abs(crossfade(1).bed - WAR.bed) < 1e-9)
}
for (const f of FACTION_IDS) assert(hornSeconds(f) > 2.5 && hornSeconds(f) < 5 && HORNS[f].root > 60)
assert.equal(new Set(FACTION_IDS.map((f) => HORNS[f].notes.map((n) => n[0]).join())).size, 4, 'a call for each faction')

// ---- the whole thing

for (const faction of FACTION_IDS) {
  // two minutes beside all three stations, a siege in the middle: nothing leaks, nothing goes over its voices
  const stations: Station[] = STATION_KINDS.map((kind, i) => ({ kind, x: i * 3, z: 4 }))
  const { ctx, city, run } = rig({ faction, stations })
  run(30)
  const calm = ctx.sources.size
  assert.deepEqual(city.info().beds, [faction])
  assert(city.info().voices.played > 20, `${faction} is silent`)
  let most = 0
  city.startSiege({ intensity: 1 })
  run(40, HERE, () => { most = Math.max(most, city.info().voices.live) })
  const war = city.info()
  assert(war.siege.horns === 1 && war.siege.strokes > 150 && war.siege.level === 1 && war.siege.tension === 1)
  assert(most <= SYNTH.voices.desktop + SYNTH.sure, `${most} voices`)
  assert.equal(war.stations.marketplace, 0, 'the stalls are shut')
  city.endSiege()
  run(20)
  assert.equal(city.info().siege.level, 0)
  const strokes = city.info().siege.strokes
  run(20)
  assert.equal(city.info().siege.strokes, strokes, 'the drums have stopped')
  assert(ctx.sources.size < calm + 60, `${ctx.sources.size} sources left`)
  city.dispose(0)
  ctx.pass(10)
  assert.equal(ctx.wired.size, 0, `${faction}: nodes left behind`)
  assert.equal(ctx.sources.size, 0)
  city.update(HERE)
  city.dispose()
  assert.equal(ctx.wired.size, 0)
}

// the horn first, then the drums, coming up smoothly
{
  const { city, run } = rig({ stations: [] })
  run(1)
  city.startSiege()
  run(1)
  assert(city.info().siege.horns === 1 && city.info().siege.level === 0, 'the horn is alone')
  let last = 0
  run(6, HERE, () => { const { level } = city.info().siege; assert(level >= last && level - last < 0.05, 'a jump'); last = level })
  assert.equal(last, 1)
  city.startSiege({ wave: 3 })
  run(1)
  assert.equal(city.info().siege.horns, 2, 'a new wave is announced')
  city.startSiege({ wave: 4 })
  run(1)
  assert.equal(city.info().siege.horns, 2, 'but not on top of the last call')
  city.startSiege({ wave: 5, horn: null })
  run(8)
  assert.equal(city.info().siege.horns, 2)
  city.blowHorn('flame')
  run(1)
  assert.equal(city.info().siege.horns, 3)
}

// a sleeping page: no burst of what was missed; a sleeping context: nothing piles up
{
  const { ctx, city, run } = rig({ stations: [{ kind: 'blacksmith', x: 0, z: 2 }] })
  city.startSiege({ intensity: 1 })
  run(20)
  const before = city.info().siege.strokes
  ctx.pass(600)
  city.update(HERE)
  assert(city.info().siege.strokes - before < 10)
  run(2)
  const { played } = city.info().voices
  for (let i = 0; i < 500; i++) city.update(HERE)
  assert.equal(city.info().voices.played, played)
}

// muted: silent, nothing made, and in step when it comes back
{
  const { city, run } = rig({ muted: true, stations: [{ kind: 'marketplace', x: 0, z: 2 }] })
  city.startSiege()
  run(20)
  assert.equal(city.info().voices.played, 0)
  assert.equal(city.info().siege.level, 1)
  city.setMuted(false)
  run(3)
  assert(city.info().voices.played > 0 && !city.muted)
}

// volumes: what reaches each bus
{
  const { ctx, city, run, buses } = rig({ stations: [], volumes: { master: 0.5, ambience: 0.4 } })
  run(1)
  const into = (bus: Node_): number => {
    for (const n of ctx.wired) if (n.outs.has(bus)) return (n as unknown as { gain: Param }).gain.target
    throw new Error('nothing reaches the bus')
  }
  assert.deepEqual([into(buses.ambience), into(buses.sfx)], [0.2, 0.5])
  city.setVolumes({ sfx: 0.1, master: 5, ambience: NaN })
  assert.deepEqual(city.getVolumes(), { master: 1, ambience: 0, sfx: 0.1 })
  assert.deepEqual([into(buses.ambience), into(buses.sfx)], [0, 0.1])
  city.setMuted(true)
  assert.deepEqual([into(buses.ambience), into(buses.sfx)], [0, 0])
}

// another city: one bed gives way to the other; and none at all if it is not wanted
{
  const { city, run } = rig({ stations: [] })
  run(4)
  city.setFaction('flame')
  run(1)
  assert.deepEqual(city.info().beds, ['tide', 'flame'])
  run(3)
  assert.deepEqual(city.info().beds, ['flame'])
  const bare = rig({ ambience: false })
  bare.run(5)
  assert.deepEqual(bare.city.info().beds, [])
}

// the host's mixer may come later
{
  const ctx = new Ctx()
  let out: Node_ | null = null
  const city = createCitySoundscape({ faction: 'gale', output: () => out as unknown as AudioNode | null })
  city.update(HERE)
  assert(!city.info().ready && !city.unlock())
  out = ctx.createGain()
  ctx.pass(1)
  city.update(HERE)
  assert(city.info().ready)
}

// a context of its own: opened by a gesture and not before, closed at the end, the page let go
{
  const ctx = new Ctx()
  const heard = new Map<string, Set<() => void>>()
  let opened = 0
  const page = {
    addEventListener: (t: string, f: () => void) => { heard.set(t, (heard.get(t) ?? new Set()).add(f)) },
    removeEventListener: (t: string, f: () => void) => void heard.get(t)?.delete(f),
  }
  const city = createCitySoundscape({ faction: 'stone', page, openContext: () => { opened++; return ctx as unknown as AudioContext } })
  city.update(HERE)
  assert(opened === 0 && !city.info().ready)
  for (const f of heard.get('touchend')!) f()
  for (const f of heard.get('click')!) f()
  assert.equal(opened, 1)
  assert.equal(ctx.state, 'running')
  assert(city.unlock())
  ctx.pass(0.1)
  city.update(HERE)
  assert(city.info().ready)
  city.dispose(0)
  assert.equal(ctx.state, 'closed')
  assert([...heard.values()].every((s) => s.size === 0), 'still listening to the page')
  assert(!city.unlock())
  assert.equal(opened, 1)
}

console.log('city-soundscape: ok')
