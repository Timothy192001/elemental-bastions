// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/city-audio/city-audio.test.ts
import assert from 'node:assert/strict'
import { RATE } from '../../../audio/dsp.ts'
import { FACTION_IDS, makeRng, type FactionId } from '../../core/index.ts'
import { ZONE_IDS, starterBaseLayout, zoneOf } from '../../layout/index.ts'
import { ENGINE } from './engine.ts'
import { CityAudioEngine, createCityAudio, dispose, setCityAudioZone, starterPlaces, type CityAudioOptions, type CityEar } from './index.ts'
import { CITY_AIR, DISTRICTS, soundsOf } from './presets.ts'
import { drilling, farDrums, gust, smithing, type Beat, type Rhythm } from './rhythm.ts'
import { CITY_SOUND_IDS, loops, makeWhole, takesOf, type CitySound } from './sounds.ts'
import { SPACE, heardFrom, nearestPlace, zoneEar, zoneMix } from './space.ts'

const close = (a: number, b: number, by: number, what: string): void => assert(Math.abs(a - b) <= by, `${what}: ${a} is not ${b}`)

// ── a stand-in for Web Audio: holds the last level asked for, and what is plugged in where ──
class Param {
  value = 0
  setValueAtTime(v: number): void { assert(Number.isFinite(v), 'a level is a number'); this.value = v }
  linearRampToValueAtTime(v: number): void { this.setValueAtTime(v) }
  setTargetAtTime(v: number, _t: number, tc: number): void { assert(tc > 0, 'time to settle'); this.setValueAtTime(v) }
  cancelScheduledValues(): void {}
}
class Node_ {
  to: Node_[] = []
  gain = new Param()
  pan = new Param()
  frequency = new Param()
  Q = new Param()
  playbackRate = new Param()
  threshold = new Param()
  ratio = new Param()
  type = ''
  loop = false
  buffer: { duration: number } | null = null
  started: number | null = null
  stopped: number | null = null
  onended: (() => void) | null = null
  readonly kind: string
  readonly context: Ctx
  constructor(kind: string, context: Ctx) { this.kind = kind; this.context = context }
  connect(n: Node_): void { this.to.push(n) }
  disconnect(): void { this.to = [] }
  start(t: number): void { assert(this.started === null, 'started once'); this.started = t }
  stop(t: number): void { this.stopped = t }
}
class Ctx {
  currentTime = 0
  sampleRate = 48000
  nodes: Node_[] = []
  destination = new Node_('speakers', this)
  private add(kind: string): Node_ { const n = new Node_(kind, this); this.nodes.push(n); return n }
  createGain(): Node_ { return this.add('gain') }
  createBiquadFilter(): Node_ { return this.add('filter') }
  createStereoPanner(): Node_ { return this.add('pan') }
  createOscillator(): Node_ { return this.add('tone') }
  createBufferSource(): Node_ { return this.add('source') }
  createBuffer(_c: number, length: number, rate: number) {
    const data = new Float32Array(length)
    return { duration: length / rate, getChannelData: () => data }
  }
  /** time goes on; short sounds that are over say so */
  pass(s: number): void {
    this.currentTime += s
    for (const n of this.nodes) {
      if (n.kind !== 'source' || n.loop || n.started === null || !n.onended) continue
      if (n.started + n.buffer!.duration / n.playbackRate.value > this.currentTime) continue
      const over = n.onended
      n.onended = null
      over()
    }
  }
  shots(): Node_[] { return this.nodes.filter((n) => n.kind === 'source' && !n.loop && n.started !== null) }
}
const city = (faction: FactionId, more: Partial<CityAudioOptions> = {}) => {
  const ctx = new Ctx()
  const e = createCityAudio({ faction, seed: 5, output: () => ctx.destination as unknown as AudioNode, ...more })
  const run = (seconds: number, ear?: CityEar): void => {
    for (let t = 0; t < seconds; t += 0.05) {
      e.update(0.05, ear)
      ctx.pass(0.05)
    }
  }
  return { ctx, e, run }
}

// ── every sound: real, level, clean at both ends, and the same for the same seed ──
for (const id of CITY_SOUND_IDS) {
  for (let take = 0; take < takesOf(id); take++) {
    const d = makeWhole(id, take, 9)
    let top = 0
    let sum = 0
    for (const v of d) { top = Math.max(top, Math.abs(v)); sum += v }
    assert(top > 0.6 && top <= 0.96, `${id} ${take}: peak ${top}`)
    close(sum / d.length, 0, 0.01, `${id}: no offset`)
    if (loops(id)) assert(Math.abs(d[0] - d[d.length - 1]) < 0.12, `${id}: no click where the loop comes round`)
    else assert(Math.abs(d[d.length - 1]) < 1e-3, `${id}: ends in silence`)
    assert(d.length / RATE <= 6, `${id}: not too long to keep`)
  }
  if (takesOf(id) > 1) {
    const [a, b] = [makeWhole(id, 0, 9), makeWhole(id, 1, 9)]
    assert(a.some((v, i) => Math.abs(v - b[i]) > 0.01), `${id}: takes differ`)
  }
}
const one = makeWhole('anvil', 1, 4)
assert(makeWhole('anvil', 1, 4).every((v, i) => v === one[i]), 'same seed, same sound')
assert(makeWhole('anvil', 1, 5).some((v, i) => v !== one[i]), 'another seed, another sound')

// ── presets: every faction its own; what a city lists is what its rhythms play ──
const take = (r: Rhythm, n: number): Beat[] => Array.from({ length: n }, () => r.next().value as Beat)
const own = new Set<string>()
for (const f of FACTION_IDS) {
  const list = new Set<CitySound>(soundsOf(f))
  assert.equal(list.size, soundsOf(f).length)
  const heard = new Set<CitySound>()
  for (const part of [...CITY_AIR[f].passing, ...Object.values(DISTRICTS).flatMap((d) => d.beats)]) {
    for (const b of take(part.rhythm(makeRng(3)), 400)) {
      assert(b.wait > 0 && b.wait < 60 && b.gain > 0 && b.gain <= 1 && b.rate > 0.7 && b.rate < 1.3, `${f} ${part.id}: a sound beat`)
      heard.add(b.sound)
    }
  }
  for (const d of Object.values(DISTRICTS)) if (d.bed) heard.add(d.bed.sound)
  assert.deepEqual([...heard].sort(), [...list].sort(), `${f}: lists what it plays`)
  for (const p of CITY_AIR[f].passing) {
    assert(!own.has(p.id), `${p.id} is heard in one faction only`)
    own.add(p.id)
  }
  assert.equal(CITY_AIR[f].air.length >= 2, true)
}
assert(CITY_AIR.stone.hum && !CITY_AIR.tide.hum, 'only Stone hums')

// ── rhythms ──
{
  assert.deepEqual(take(drilling(makeRng(8)), 60), take(drilling(makeRng(8)), 60), 'seeded')
  assert(JSON.stringify(take(smithing(makeRng(1)), 30)) !== JSON.stringify(take(smithing(makeRng(2)), 30)), 'smiths differ')
  // the squad keeps step: from one boot to the next is always the same while it marches
  let at = 0
  const feet: number[] = []
  for (const b of take(drilling(makeRng(8)), 14)) {
    at += b.wait
    if (b.sound === 'march') feet.push(at)
  }
  for (let i = 2; i < feet.length; i++) close(feet[i] - feet[i - 1], feet[1] - feet[0], 1e-6, 'in step')
  const pace = 60 / (feet[1] - feet[0])
  assert(pace > 95 && pace < 118, `a marching pace: ${pace}`)
  const drums = take(farDrums(makeRng(2)), 40)
  assert(drums.some((b) => b.wait > 6) && drums.some((b) => b.wait < 0.6), 'phrases with rests')
  let lo = 1
  let hi = 0
  for (let t = 0; t < 200; t += 0.1) { const g = gust(t, 3); lo = Math.min(lo, g); hi = Math.max(hi, g); assert(g >= 0 && g <= 1) }
  assert(lo < 0.2 && hi > 0.8, 'lulls and gusts')
}

// ── distance and side ──
{
  const ear = { x: 0, z: 0, yaw: 0 }
  assert.equal(heardFrom(ear, 0, 0).gain, 1)
  assert.equal(heardFrom(ear, 0, SPACE.far + 1).gain, 0)
  let last = 2
  for (let z = SPACE.near; z < SPACE.far; z += 2) {
    const h = heardFrom(ear, 0, z)
    assert(h.gain < last, 'further is quieter')
    last = h.gain
  }
  assert(heardFrom(ear, 0, 40).lowpass < heardFrom(ear, 0, 8).lowpass / 3, 'further is duller')
  // looking along +z, right is -x
  assert(heardFrom(ear, -20, 0).pan > 0.7 && heardFrom(ear, 20, 0).pan < -0.7)
  close(heardFrom({ x: 0, z: 0, yaw: Math.PI / 2 }, 20, 0).pan, 0, 1e-9, 'ahead is in the middle')
  const two = [{ cue: 'market', x: 30, z: 0 }, { cue: 'market', x: -8, z: 0 }] as const
  assert.equal(nearestPlace(two, 'market', ear)?.x, -8)
  assert.equal(nearestPlace(two, 'drill', ear), null)
}

// ── places and zones follow the base's own plan ──
for (const f of FACTION_IDS) {
  for (const seed of [1, 2, 77]) {
    const layout = starterBaseLayout(f, seed)
    const places = starterPlaces(f, seed)
    assert.deepEqual(places.map((p) => p.cue), ['market', 'forge', 'drill'])
    assert.deepEqual({ x: places[0].x, z: places[0].z }, zoneOf(layout, 'marketplace').centre)
    for (const z of ZONE_IDS) {
      const m = zoneMix(z)
      assert([m.air, m.market, m.forge, m.drill].every((v) => v > 0 && v <= 1.2))
    }
    const smith = zoneEar('blacksmith', places, f, seed)
    assert.equal(smith.x, places[1].x)
    assert.deepEqual(smith, zoneEar('workshop', places, f, seed))
  }
}
assert(zoneMix('citadel').tone < 2000, 'thick walls')

// ── the engine ──
for (const f of FACTION_IDS) {
  const { ctx, e, run } = city(f)
  run(30)
  const i = e.info()
  assert.equal(i.ready, i.wanted, `${f}: all made`)
  assert(i.playing && i.voices <= 12)
  assert((i.played.anvil ?? 0) + (i.played.march ?? 0) > 10, `${f}: districts carry to the plaza`)
  for (const s of ctx.shots()) assert(s.started !== null && s.started >= 0)
  // every node that sounds ends at the output
  const reach = new Set<Node_>()
  const walk = (n: Node_): void => { if (!reach.has(n)) { reach.add(n); n.to.forEach(walk) } }
  ctx.nodes.filter((n) => n.loop || n.kind === 'tone').forEach(walk)
  assert(reach.has(ctx.destination), 'plugged in')
  e.dispose()
}
{
  // walking up to a district brings it out; the others fade
  const { e, run } = city('stone')
  const [market, forge] = starterPlaces('stone', 5)
  run(1, { x: market.x, z: market.z, yaw: 0 })
  const atMarket = e.info().districts
  run(1, { x: forge.x, z: forge.z, yaw: 0 })
  const atForge = e.info().districts
  assert(atMarket.market > 0.9 && atMarket.forge < 0.2 && atForge.forge > 0.9 && atForge.market < 0.2)
  // a zone alone does the same when nobody says where the player stands
  const b = city('stone')
  setCityAudioZone('blacksmith', b.e)
  b.run(1)
  assert(b.e.info().districts.forge > 0.9 && b.e.info().districts.market < 0.2)
  assert.equal(e.info().zone, null, 'only the engine named')
  setCityAudioZone('citadel')
  assert(e.info().zone === 'citadel' && b.e.info().zone === 'citadel', 'without a name, every city')
  // a grown city: the market is somewhere else now
  b.e.setPlaces([{ cue: 'market', x: 200, z: 0 }])
  b.run(1, { x: 0, z: 0, yaw: 0 })
  assert.deepEqual(b.e.info().districts, { market: 0, forge: 0, drill: 0 })
  e.dispose()
  b.e.dispose()
}
{
  // volume, mute, and what a mute leaves behind: no burst when it is lifted
  const { ctx, e, run } = city('flame', { volume: 0.5 })
  run(6)
  const master = ctx.nodes[0]
  close(master.gain.value, 0.25 * ENGINE.level, 1e-9, 'half a slider')
  e.setVolume(7)
  assert.equal(e.getVolume(), 1)
  e.setVolume(NaN)
  assert.equal(e.getVolume(), 1)
  assert.equal(e.toggleMute(), true)
  assert.equal(master.gain.value, 0)
  const before = ctx.shots().length
  run(20)
  assert.equal(ctx.shots().length, before, 'muted: nothing is started')
  assert.equal(e.play('forge', 'anvil'), false)
  e.setMuted(false)
  assert(!e.isMuted() && master.gain.value > 0)
  e.update(0.05)
  assert(ctx.shots().length - before <= 2, 'no catching up')
  run(10)
  assert(ctx.shots().length > before + 5, 'and on it goes')
  e.dispose()
  assert(ctx.nodes.filter((n) => n.loop || n.kind === 'tone').every((n) => n.stopped !== null), 'all stopped')
  e.dispose()
  const after = ctx.nodes.length
  run(2)
  assert.equal(ctx.nodes.length, after, 'a city taken down stays silent')
  assert.equal(e.info().playing, false)
}
{
  // few voices on a phone; the same seed plays the same city; a drawn smith keeps his own time
  const small = city('gale', { maxVoices: 3 })
  let most = 0
  for (let i = 0; i < 200; i++) { small.run(0.1); most = Math.max(most, small.e.info().voices) }
  assert(most > 0 && most <= 3)
  small.e.dispose()
  const [a, b, c] = [city('tide'), city('tide'), city('tide', { seed: 6 })]
  for (const x of [a, b, c]) x.run(15)
  const when = (x: typeof a): string => x.ctx.shots().map((s) => s.started!.toFixed(4)).join()
  assert.equal(when(a), when(b))
  assert.notEqual(when(a), when(c))
  const drawn = city('stone', { timedOutside: ['forge'] })
  setCityAudioZone('blacksmith', drawn.e)
  drawn.run(8)
  assert.equal(drawn.e.info().played.anvil, undefined)
  assert.equal(drawn.e.play('forge', 'anvil'), true)
  assert.equal(drawn.e.info().played.anvil, 1)
  // out of earshot nothing is played at all
  const far = city('stone', { places: [] })
  far.run(10)
  assert.equal(far.e.info().played.march, undefined)
  dispose()
  for (const x of [a, b, c, drawn, far]) assert.equal(x.e.info().playing, false, 'dispose() takes every city down')
}
{
  // no sound allowed yet: waits, makes nothing, then begins; and a page without Web Audio is simply silent
  const ctx = new Ctx()
  let open = false
  const e = new CityAudioEngine({ faction: 'tide', output: () => (open ? (ctx.destination as unknown as AudioNode) : null) })
  e.update(1)
  assert(!e.info().playing && ctx.nodes.length === 0)
  open = true
  e.update(0.05)
  assert(e.info().playing && e.info().ready === 0)
  dispose(e)
  const bare = createCityAudio({ faction: 'gale' })
  bare.update(0.05, { x: 0, z: 0, yaw: 0 })
  assert.equal(bare.info().playing, false)
  bare.dispose()
  assert.throws(() => createCityAudio({ faction: 'sand' as FactionId }))
}
console.log('city-audio: ok')
