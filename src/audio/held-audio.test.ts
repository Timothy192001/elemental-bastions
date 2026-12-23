import assert from 'node:assert/strict'
import type { JobBaker } from './baker.ts'
import { RATE } from './dsp.ts'
import { HELD, HeldAudio, pickHeld, type HeldHere } from './held-audio.ts'
import { flightVoice, heldIn, thingVoice, type HeldThing } from './held-events.ts'
import { HELD_IDS, HELD_LOOP, bakeHeld, type HeldSound } from './held-sounds.ts'
import { makeSound } from './make-sound.ts'
import { BEND_ORDER, type BendMoveId } from '../game/bending-moves.ts'
import { FIRE_AIR_MOVES } from '../game/bending-fireair-moves.ts'
import { newBendFighter, stepFighter } from '../game/bending-fight.ts'
import { press } from '../game/bending.ts'
import { newBendWorld, stepBendWorld } from '../game/bending-world.ts'

// ── the loops: equally loud, never clipped, without a seam, and none like another ──
const bright = (d: Float32Array): number => {
  let n = 0
  for (let i = 1; i < d.length; i++) if (d[i - 1] < 0 !== d[i] < 0) n++
  return (n / 2) * (RATE / d.length)
}
/** How uneven it is (peak over RMS): crackle and cracks stand out, a rush does not. */
const spiky = (d: Float32Array): number => Math.max(...Array.from({ length: 200 }, (_, i) => Math.max(...d.subarray(i * 400, i * 400 + 400).map(Math.abs)))) / HELD_LOOP.rms
const loops = new Map<HeldSound, Float32Array>()
for (const id of HELD_IDS) {
  const d = bakeHeld(id)
  loops.set(id, d)
  assert.equal(d.length, Math.round(HELD_LOOP.seconds * RATE))
  assert.ok(d.every((x) => Number.isFinite(x) && Math.abs(x) <= 0.981), `${id} never clips`)
  const rms = Math.sqrt(d.reduce((s, x) => s + x * x, 0) / d.length)
  assert.ok(rms > HELD_LOOP.rms * 0.8 && rms <= HELD_LOOP.rms * 1.001, `${id} is as loud as the others (${rms.toFixed(3)})`)
  // across the seam it moves no more than it does anywhere else
  let step = 0
  for (let i = 1; i < d.length; i++) step = Math.max(step, Math.abs(d[i] - d[i - 1]))
  assert.ok(Math.abs(d[0] - d[d.length - 1]) <= step, `${id} comes round without a click`)
  // and nowhere does it die away: a held sound is held
  for (let w = 0; w < 7; w++) {
    const part = d.subarray(Math.round((w * d.length) / 7), Math.round(((w + 1) * d.length) / 7))
    const r = Math.sqrt(part.reduce((s, x) => s + x * x, 0) / part.length)
    assert.ok(r > rms * 0.45, `${id} goes on (${w}: ${(r / rms).toFixed(2)})`)
  }
}
assert.deepEqual(makeSound('loop-arc', 0), loops.get('loop-arc'))
for (const [low, high] of [['loop-scrape', 'loop-rush'], ['loop-flame', 'loop-arc'], ['loop-flow', 'loop-jet'], ['loop-scrape', 'loop-frost']] as const) {
  assert.ok(bright(loops.get(low)!) < bright(loops.get(high)!), `${low} is darker than ${high}`)
}
assert.ok(spiky(loops.get('loop-frost')!) > spiky(loops.get('loop-rush')!), 'ice ticks, the wind under a glide is smooth')

// ── every element's lasting things sound of that element ──
const OF: Record<string, HeldSound[]> = {
  earth: ['loop-scrape', 'loop-rush'], water: ['loop-jet', 'loop-flow', 'loop-frost', 'loop-scrape'], fire: ['loop-flame', 'loop-arc'], air: ['loop-rush', 'loop-vortex'],
}
const heard = new Map<string, Set<HeldSound>>()
for (const id of [...BEND_ORDER, ...(Object.keys(FIRE_AIR_MOVES) as BendMoveId[])]) {
  const w = newBendWorld(5)
  const a = newBendFighter(1, 0)
  const b = newBendFighter(2, 1)
  b.body.z = 6
  press(a.state, id)
  const got = new Set<HeldSound>()
  heard.set(id, got)
  for (let t = 0; t < 4; t += 1 / 60) {
    stepFighter(w, a, 1 / 60, { grounded: true, stun: 0, live: true }, 0, [a.body, b.body])
    stepBendWorld(w, 1 / 60, [a.body, b.body])
    w.fx.length = w.hits.length = 0
    const list = heldIn({ things: w.things })
    assert.equal(new Set(list.map((h) => h.key)).size, list.length, 'one voice a thing')
    for (const h of list) {
      const el = w.things.find((o) => `thing${o.id}` === h.key)!.el
      assert.ok(OF[el].includes(h.id), `${id}: ${h.id} is ${el}`)
      assert.ok(h.level > 0 && h.level < 1.5 && h.rate > 0.5 && h.rate < 2)
      got.add(h.id)
    }
  }
}
const has = (id: BendMoveId, s: HeldSound): void => assert.ok(heard.get(id)!.has(s), `${id} has ${s}: ${[...heard.get(id)!].join(' ')}`)
has('water-jet', 'loop-jet')
has('water-wall', 'loop-flow')
has('ice-wall', 'loop-frost')
has('stone-ride', 'loop-scrape')
has('fire-ball', 'loop-flame')
has('fire-lightning', 'loop-arc')
has('air-hurricane', 'loop-vortex')
has('air-blade', 'loop-rush')
has('slab-shot', 'loop-rush')
// stone that stands is silent; what is not there yet or is breaking up makes no lasting sound
const thing = (o: Partial<HeldThing>): HeldThing => ({ id: 1, kind: 'wall', move: 'stone-wall', el: 'earth', x: 0, y: 0, z: 0, vx: 0, vz: 0, high: 2, phase: 'live', pt: 1, ...o })
assert.equal(thingVoice(thing({})), null)
assert.equal(thingVoice(thing({ vz: 13 }))?.id, 'loop-scrape')
for (const o of [{ phase: 'end' as const }, { pt: -0.1 }]) assert.equal(thingVoice(thing({ el: 'fire', kind: 'firewall', move: 'fire-wall', ...o })), null)
// a kind of thing this file has never heard of still sounds of its element
assert.equal(thingVoice(thing({ el: 'fire', kind: 'sign', move: 'ball-lightning' }))?.id, 'loop-arc')
assert.equal(thingVoice(thing({ el: 'air', kind: 'sign', move: 'x' }))?.id, 'loop-vortex')

// the glide: soft when slow, louder and higher when fast
assert.ok(flightVoice('glide', 16).level > flightVoice('glide', 3).level * 1.8 && flightVoice('glide', 16).rate > flightVoice('glide', 3).rate)
assert.equal(flightVoice('glide', 5).id, 'loop-rush')
assert.deepEqual(heldIn({ guard: 'earth' }), [])
assert.equal(heldIn({ guard: 'fire', walls: [{ key: 1, el: 'fire', x: 0, z: 0 }], twisters: [{ x: 0, z: 0 }], shots: [{ key: 4, el: 'water', x: 0, y: 1, z: 0 }] }).length, 4)

// ── who gets a voice ──
const here = (key: string, id: HeldSound, level: number): HeldHere => ({ key, id, level, rate: 1, pan: 0, lowpass: 18000 })
const no = (): boolean => false
assert.deepEqual(pickHeld([here('a', 'loop-flame', 0.2), here('b', 'loop-flame', 0.9), here('c', 'loop-flame', 0.5)], no).map((h) => h.key), ['b', 'c'], 'two of a kind')
assert.equal(pickHeld(HELD_IDS.map((id) => here(id, id, 1)), no).length, HELD.most)
assert.equal(pickHeld([here('a', 'loop-flame', 0.01)], no).length, 0, 'too far off to matter')
assert.equal(pickHeld([here('a', 'loop-flame', 1), here('a', 'loop-flame', 1)], no).length, 1)
assert.deepEqual(pickHeld([here('new', 'loop-jet', 0.55), here('old', 'loop-jet', 0.5), here('x', 'loop-jet', 1)], (k) => k === 'old').map((h) => h.key), ['x', 'old'], 'no swapping back and forth')

// ── the player: one source a voice, faded in and out, stopped and let go ──
class Param {
  value = 0
  goal = 0
  setValueAtTime(v: number): void { this.value = this.goal = v }
  setTargetAtTime(v: number): void { this.goal = v }
}
class Node_ {
  kind: string
  gain = new Param()
  pan = new Param()
  frequency = new Param()
  Q = new Param()
  playbackRate = new Param()
  buffer: unknown = null
  loop = false
  stopped: number | null = null
  cut = 0
  onended: (() => void) | null = null
  constructor(kind: string) { this.kind = kind }
  connect(): void { /* */ }
  disconnect(): void { this.cut++ }
  start(): void { /* */ }
  stop(t: number): void { this.stopped = t }
}
const nodes: Node_[] = []
const add = (kind: string) => (): Node_ => { const n = new Node_(kind); nodes.push(n); return n }
const ctx = {
  currentTime: 1, createGain: add('gain'), createBiquadFilter: add('filter'), createStereoPanner: add('pan'), createBufferSource: add('source'),
  createBuffer: (_c: number, n: number) => { const data = new Float32Array(n); return { duration: n / RATE, getChannelData: () => data } },
}
const bake: JobBaker = (list, done) => { for (const j of list) done(j.id, j.take, new Float32Array(100)) }
const h = new HeldAudio(bake)
assert.ok(!h.due(), 'nothing before there is sound')
h.set([here('a', 'loop-jet', 1)])
assert.equal(nodes.length, 0)
h.attach(ctx as unknown as BaseAudioContext, new Node_('bus') as unknown as AudioNode)
assert.ok(h.ready && h.due())
h.set([here('a', 'loop-jet', 1)])
assert.ok(!h.due(), 'not every frame')
assert.deepEqual(h.running, ['loop-jet'])
assert.equal(nodes.filter((n) => n.kind === 'source').length, 1)
const [src, , amp] = nodes
assert.ok(src.loop && amp.gain.value === 0 && Math.abs(amp.gain.goal - HELD.gain) < 1e-9, 'it comes in from silence')
ctx.currentTime += 0.1
h.set([here('a', 'loop-jet', 0.5)])
assert.equal(nodes.filter((n) => n.kind === 'source').length, 1, 'the same thing goes on')
assert.ok(Math.abs(amp.gain.goal - HELD.gain / 2) < 1e-9)
// water turns to ice under the same key
h.set([here('a', 'loop-frost', 0.5)])
assert.deepEqual(h.running, ['loop-frost'])
assert.ok(amp.gain.goal === 0 && src.stopped! > ctx.currentTime)
src.onended!()
assert.equal(src.cut, 1)
h.stop()
assert.deepEqual(h.running, [])
assert.ok(nodes.filter((n) => n.kind === 'source').every((n) => n.stopped !== null), 'nothing is left droning')

console.log('held audio ok')
