import assert from 'node:assert/strict'
import { RATE } from '../../audio/dsp.ts'
import { Soundtrack } from '../../audio/soundtrack.ts'
import { WallCannons } from '../../bases/city-expansion/wall-defense/index.ts'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { AudioBus } from '../../game/audio.ts'
import type { ElementId } from '../../game/elements.ts'
import { GameFeel } from '../../game/feel.ts'
import { chargeNow, showCharge, tellThrown } from '../../game/hold-charge.ts'
import { SCALE } from '../../game/score.ts'
import { Band, CAP, type Bus } from './band.ts'
import type { Bake } from './bake.ts'
import { FRAME, LOW, PHRASES, bedLevel, frameAt, hasDrums, heatOf, lowAt, noteAt, rateOf } from './pattern.ts'
import { WarriorAudio } from './runtime.ts'
import { BED, HUM, VOICES, VOICE_IDS, makeVoice } from './voices.ts'

const node = (globalThis as unknown as { process: { memoryUsage(): { heapUsed: number }; execArgv: string[] } }).process

// ---- the sounds ----

let samples = 0
for (const id of VOICE_IDS) {
  const d = makeVoice(id)
  samples += d.length
  let peak = 0
  let sum = 0
  for (const v of d) {
    assert.ok(Number.isFinite(v), `${id} is numbers`)
    peak = Math.max(peak, Math.abs(v))
    sum += v
  }
  assert.ok(peak > 0.4 && peak <= 1, `${id} peaks at ${peak}`)
  assert.ok(Math.abs(sum / d.length) < 0.02, `${id} has no offset`)
  if (VOICES[id].loop) {
    assert.equal(d.length, Math.round((id === 'hum' ? HUM : BED).seconds * RATE))
    // no click where it comes round: the step over the seam is no bigger than its steps elsewhere
    let step = 0
    for (let i = 1; i < d.length; i++) step = Math.max(step, Math.abs(d[i] - d[i - 1]))
    assert.ok(Math.abs(d[0] - d[d.length - 1]) <= step, `${id} comes round without a click`)
  } else assert.ok(Math.abs(d[d.length - 1]) < 0.01, `${id} ends in silence`)
}
for (const id of ['impact-stone', 'impact-flame', 'impact-tide', 'impact-gale', 'parry', 'cannon'] as const) {
  const d = makeVoice(id)
  const peak = d.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
  assert.ok(d.findIndex((v) => Math.abs(v) > peak * 0.6) / RATE < 0.02, `${id} is there at once`)
}
assert.deepEqual(makeVoice('parry'), makeVoice('parry'))
assert.ok(samples * 4 < 6e6, `all of it is ${(samples * 4) / 1e6} MB`)

// ---- the pulse ----

for (const part of [LOW, FRAME]) for (const p of part) assert.ok(p.line.length === 32 && /^[1-9.]+$/.test(p.line))
const struck = (heat: number): number => {
  let n = 0
  for (let i = 0; i < 128; i++) n += (lowAt(i, heat) > 0 ? 1 : 0) + (frameAt(i, heat) > 0 ? 1 : 0)
  return n
}
assert.ok(struck(0.1) > 0 && struck(0.1) < struck(0.4) && struck(0.4) < struck(0.9), 'a fiercer fight has more hands')
assert.equal(lowAt(0, 0), 1)
assert.equal(lowAt(-32, 0.9), lowAt(0, 0.9))
assert.ok(frameAt(127, 0.5) > frameAt(120, 0.5), 'it runs up to the next round')
assert.ok(heatOf('even', 0) < heatOf('even', 1) && heatOf('final', 0) > heatOf('even', 0) && heatOf('even', NaN) <= 1)
for (const f of FACTION_IDS) {
  let heard = 0
  for (let i = 0; i < 64; i++) {
    const note = noteAt(f, i, 1)
    if (!note) continue
    heard++
    // in the game's own scale, whatever octave
    const hz = SCALE[0] * rateOf(note.semi)
    assert.ok(SCALE.some((s) => Math.abs(((Math.log2(s / hz) % 1) + 1.5) % 1 - 0.5) < 0.01), `${f} ${note.semi} is in the scale`)
  }
  assert.equal(heard, PHRASES[f].length)
  assert.ok(PHRASES[f].some((p) => p.from === 0), `${f} is heard when it is calm`)
}
assert.ok(hasDrums('stand') && !hasDrums('duel') && !hasDrums('conquest'))
assert.ok(bedLevel('play', false, 1) > bedLevel('play', true, 1) && bedLevel('ended', false, 1) === 0)

// ---- a stand-in for Web Audio that counts ----

class Param {
  value = 0
  events = 0
  setValueAtTime(): void { this.events++ }
  linearRampToValueAtTime(): void { this.events++ }
  setTargetAtTime(v: number): void { this.value = v; this.events++ }
  cancelScheduledValues(): void { this.events++ }
}
class Fake {
  state = 'running'
  currentTime = 1
  made = 0
  sources: { buffer: { duration: number } | null; loop: boolean; at: number; end: number; onended: (() => void) | null }[] = []
  createGain() {
    this.made++
    return { gain: new Param(), connect() {}, disconnect() {} }
  }
  createBuffer(_c: number, length: number, rate: number) {
    return { duration: length / rate, getChannelData: () => new Float32Array(length) }
  }
  createBufferSource() {
    this.made++
    const s = { buffer: null, loop: false, at: -1, end: Infinity, onended: null, playbackRate: new Param(), connect() {}, start(t: number) { s.at = t }, stop(t: number) { s.end = t } }
    this.sources.push(s)
    return s
  }
}
const now: Bake = (list, done) => {
  for (const id of list) done(id, new Float32Array(Math.round(VOICES[id].seconds * RATE)))
  return () => undefined
}
const setup = () => {
  const audio = new Fake()
  const state = { ctx: null as Fake | null, muted: false }
  const bus: Bus = { get muted() { return state.muted }, getContext: () => state.ctx as unknown as AudioContext | null, output: () => ({}) as AudioNode }
  return { audio, state, bus, band: new Band(bus, now) }
}

// nothing before the first touch, everything after it
{
  const { audio, state, band } = setup()
  assert.equal(band.open(), false)
  assert.equal(band.cue('parry'), false)
  assert.equal(audio.made, 0)
  state.ctx = audio
  assert.equal(band.open(), true)
  assert.equal(band.cue('parry'), true)
  assert.equal(band.cue('parry'), false, 'not twice at once')
  audio.currentTime += CAP.gap.parry
  assert.equal(band.cue('parry'), true)
  // the mute button, and a clock that stands still
  audio.currentTime += 5
  state.muted = true
  assert.equal(band.cue('cannon'), false)
  state.muted = false
  audio.state = 'interrupted'
  assert.equal(band.cue('cannon'), false)
  audio.state = 'running'
  // never more than its places
  let n = 0
  for (let i = 0; i < 40; i++) {
    audio.currentTime += 0.17
    if (band.cue(i % 2 ? 'cannon' : 'parry')) n++
  }
  assert.ok(n < 40, 'a storm of blows is held back')
  for (let i = 0; i < 50; i++) band.note('low-drum', 1, 1, audio.currentTime)
  assert.equal(band.played['low-drum'], CAP.notes)
  band.dispose()
}

// ---- in the game ----

const { audio, state, band, bus } = setup()
let raid: { raid: { phase: string } } | null = null
const game = {
  phase: 'menu', mode: 'menu', element: 'earth' as ElementId, paused: false,
  hook<T>(name: string): T { return (name === 'cityInfo' ? { faction: 'tide' } : name === 'cityRaid' ? raid : null) as T },
}
let hidden = false
const step = Soundtrack.prototype.step
const w = new WarriorAudio(game, bus, band, () => hidden)
assert.notEqual(Soundtrack.prototype.step, step)
state.ctx = audio
const frames = (n: number): void => {
  for (let i = 0; i < n; i++) {
    audio.currentTime += 1 / 60
    w.update(1 / 60)
  }
}
const music = new Soundtrack(() => undefined, () => false)
const bars = (n: number, tension: number): void => {
  for (let i = 0; i < n * 16; i++) {
    music.step(i, audio.currentTime + 0.25, 0.15, 'even', tension)
    audio.currentTime += 0.15
  }
}
frames(60)
assert.equal(w.info().bed, 'stone')
bars(2, 0)
assert.ok(!band.played['low-drum'], 'no pulse in the menu')

game.phase = 'play'
game.mode = 'duel'
frames(2)
bars(4, 0.6)
assert.ok(band.played['low-drum']! > 4 && band.played['frame-drum']! > 0 && band.played['accent-stone']! > 0)
{
  // where other war drums play, only the faction's voice
  game.mode = 'stand'
  const was = { ...band.played }
  bars(4, 0.6)
  assert.equal(band.played['low-drum'], was['low-drum'])
  assert.ok(band.played['accent-stone']! > was['accent-stone']!)
  game.mode = 'duel'
  game.paused = true
  const held = { ...band.played }
  bars(2, 0)
  assert.deepEqual({ ...band.played }, held, 'a pause is quiet')
  assert.equal(w.info().pulse, false)
  game.paused = false
}

// a charge: one hum, however long it is held, and it ends
showCharge(chargeNow.match, true, 'flame', 0)
frames(1)
const during = audio.made
for (let i = 0; i < 120; i++) {
  showCharge(chargeNow.match, true, 'flame', i / 120)
  frames(1)
}
assert.equal(band.played.hum, 1)
assert.equal(audio.made, during, 'holding on makes nothing new')
showCharge(chargeNow.match, false)
tellThrown(chargeNow.match, 'flame', 1)
chargeNow.match.blows++
frames(1)
assert.equal(w.info().hum, false)
assert.equal(band.played['impact-flame'], 1)

// blows, a parry, a cannon, the horn, the win
const feel = new GameFeel({ position: { x: 0, y: 0, z: 0 } } as never)
audio.currentTime += 3
feel.onHit('light', 0, 0)
assert.ok(!band.played['impact-stone'], 'a light blow is the game\'s own')
feel.onHit('heavy', 0, 0)
assert.equal(band.played['impact-stone'], 1)
const sound = Object.create(AudioBus.prototype) as AudioBus
const quiet = (what: () => void): void => {
  // (the game's own part of the call needs a real AudioBus)
  const { play } = AudioBus.prototype as unknown as { play: unknown }
  Object.assign(sound, { play: () => undefined, count: () => undefined, duck: () => undefined, pack: () => true, fight: { hear: () => undefined }, combat: { play: () => true } })
  what()
  assert.equal((AudioBus.prototype as unknown as { play: unknown }).play, play)
}
quiet(() => sound.victory())
assert.equal(band.played.victory, 1)
const gun = new WallCannons('gale', [{ id: 'bastion-1', mount: { x: 0, y: 5, z: 40, yaw: 0 } } as never], { fire: () => undefined } as never, () => 0)
assert.ok(gun.fire(gun.list[0]))
assert.ok(!gun.fire(gun.list[0]))
assert.equal(band.played.cannon, 1, 'only a gun that goes off')

// the city: its own faction, and a raid that is held
game.phase = 'menu'
game.mode = 'city'
w.onModeChange()
raid = { raid: { phase: 'wave' } }
frames(60)
assert.equal(w.info().bed, 'tide')
audio.currentTime += 5
raid = { raid: { phase: 'held' } }
frames(60)
assert.equal(band.played.victory, 2)
hidden = true
w.seen()
assert.equal(w.info().bedLevel, 0, 'silent behind another tab')
hidden = false
w.seen()
assert.ok(w.info().bedLevel > 0)

// ---- the frame: no audio node, and next to no memory ----

raid = null
game.mode = 'duel'
game.phase = 'play'
w.onModeChange()
frames(200)
const nodes = audio.made
const run = 20000
for (let i = 0; i < 5000; i++) w.update(1 / 60)
const kept: number[] = []
for (let k = 0; k < 7; k++) {
  const was = node.memoryUsage().heapUsed
  for (let i = 0; i < run; i++) w.update(1 / 60)
  kept.push((node.memoryUsage().heapUsed - was) / run)
}
const bytes = kept.sort((a, b) => a - b)[3]
assert.equal(audio.made, nodes, 'a frame makes no audio node')
assert.ok(bytes < 100, `${bytes} bytes a tick`)

w.dispose()
assert.equal(Soundtrack.prototype.step, step, 'all of it is put back')
console.log(`warrior-audio: ${VOICE_IDS.length} sounds, ${((samples * 4) / 1e6).toFixed(1)} MB of samples; a frame: 0 audio nodes, ${bytes.toFixed(1)} bytes`)
