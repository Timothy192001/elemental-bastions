import assert from 'node:assert/strict'
import { COMBAT_SOUNDS, COMBAT_SOUND_IDS, bakeSound, isCombatSound, type CombatSound } from './combat-sounds.ts'
import { RATE, envelope, seeded } from './dsp.ts'

// the dice are seeded and the envelope is what it says
const a = seeded(5)
const b = seeded(5)
for (let i = 0; i < 50; i++) {
  const x = a()
  assert.equal(x, b())
  assert.ok(x >= 0 && x < 1)
}
assert.equal(envelope(0, 0.1, 0.2, 2), 0)
assert.equal(envelope(0.2, 0.1, 0.2, 2), 1)
assert.ok(envelope(0.5, 0.1, 0.2, 2) > envelope(0.8, 0.1, 0.2, 2))
assert.equal(envelope(1, 0.1, 0.2, 2), 0)

/** How much of the sound's energy lies under `hz` (one-pole low-pass), and when 95% of it is over. */
function measure(d: Float32Array, hz: number): { low: number; peak: number; end: number; first: number } {
  const k = 1 - Math.exp((-2 * Math.PI * hz) / RATE)
  let y = 0
  let all = 0
  let under = 0
  let peak = 0
  for (const x of d) {
    y += k * (x - y)
    all += x * x
    under += y * y
    peak = Math.max(peak, Math.abs(x))
  }
  let sum = 0
  let end = 0
  while (sum < all * 0.95) sum += d[end] * d[end++]
  let first = 0
  while (Math.abs(d[first]) < peak * 0.3) first++
  return { low: under / all, peak, end: end / RATE, first: first / RATE }
}

const takes = new Map<CombatSound, ReturnType<typeof measure>>()
let seconds = 0
for (const id of COMBAT_SOUND_IDS) {
  const r = COMBAT_SOUNDS[id]
  assert.ok(isCombatSound(id))
  assert.ok(r.takes >= 2, `${id} never repeats itself exactly`)
  seconds += r.seconds * r.takes
  for (let t = 0; t < r.takes; t++) {
    const d = bakeSound(id, t)
    assert.equal(d.length, Math.ceil(r.seconds * RATE), `${id} is as long as it says`)
    assert.ok(d.every((x) => Number.isFinite(x) && Math.abs(x) <= 0.96), `${id} take ${t} never clips`)
    const m = measure(d, 300)
    assert.ok(m.peak > 0.9, `${id} take ${t} is at full level`)
    assert.ok(Math.abs(d[d.length - 1]) < 0.001, `${id} ends without a click`)
    const mean = d.reduce((s, x) => s + x, 0) / d.length
    assert.ok(Math.abs(mean) < 0.01, `${id} has no offset`)
    if (t === 0) takes.set(id, m)
  }
}
assert.ok(!isCombatSound('groan') && !isCombatSound('toString'))
assert.ok((seconds * RATE * 4) / 1e6 < 8, `the pack takes ${((seconds * RATE * 4) / 1e6).toFixed(1)} MB: a phone has room for it`)

// a take is the same every time, and two takes are not the same
assert.deepEqual(bakeSound('hit-thud', 0), bakeSound('hit-thud', 0))
const [one, two] = [bakeSound('hit-thud', 0), bakeSound('hit-thud', 1)]
assert.ok(one.some((x, i) => Math.abs(x - two[i]) > 0.05))

// each sounds like what it is: rock, thunder and the ground pound are deep, wind and ice and arcs are not
const of = (id: CombatSound) => takes.get(id)!
for (const id of ['earth-rumble', 'earth-pillar', 'earth-slab', 'earth-spikes', 'earth-shatter', 'thunderbolt', 'hit-heavy', 'ground-pound'] as const) {
  assert.ok(of(id).low > 0.6, `${id} is deep (${of(id).low.toFixed(2)})`)
}
for (const id of ['air-blade', 'water-jet', 'ice-shatter', 'ice-freeze', 'lightning-crack', 'punch-swish'] as const) {
  assert.ok(of(id).low < 0.4, `${id} is bright (${of(id).low.toFixed(2)})`)
}
// a blow bites on the frame it lands; a swish swells first
for (const id of ['earth-slab', 'earth-shatter', 'ice-shatter', 'lightning-crack', 'hit-thud', 'hit-heavy', 'ground-pound', 'deflect-clang', 'block-earth', 'block-water', 'block-fire', 'block-air'] as const) {
  assert.ok(of(id).first < 0.015, `${id} starts at once (${of(id).first.toFixed(3)} s)`)
}
for (const id of ['punch-swish', 'kick-swish', 'air-blade', 'water-wave', 'fire-crescent'] as const) {
  assert.ok(of(id).first > 0.015, `${id} swells`)
}
// heavier is longer
assert.ok(of('hit-heavy').end > of('hit-thud').end && of('kick-swish').end > of('punch-swish').end)
assert.ok(of('thunderbolt').end > of('lightning-crack').end && of('ground-pound').end > of('hit-heavy').end)

console.log('combat sounds ok')
