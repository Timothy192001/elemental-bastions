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
assert.ok((seconds * RATE * 4) / 1e6 < 14, `the pack takes ${((seconds * RATE * 4) / 1e6).toFixed(1)} MB: a phone has room for it`)

// a take is the same every time, and two takes are not the same
assert.deepEqual(bakeSound('hit-thud', 0), bakeSound('hit-thud', 0))
const [one, two] = [bakeSound('hit-thud', 0), bakeSound('hit-thud', 1)]
assert.ok(one.some((x, i) => Math.abs(x - two[i]) > 0.05))

// each sounds like what it is: rock, thunder and the ground pound are deep, wind and ice and arcs are not
const of = (id: CombatSound) => takes.get(id)!
for (const id of ['earth-rumble', 'earth-pillar', 'earth-slab', 'earth-spikes', 'earth-shatter', 'thunderbolt', 'hit-heavy', 'ground-pound', 'slam-quake', 'finish-earth', 'guard-break', 'land-heavy', 'hit-bass', 'thunder-far'] as const) {
  assert.ok(of(id).low > 0.6, `${id} is deep (${of(id).low.toFixed(2)})`)
}
for (const id of ['air-blade', 'water-jet', 'ice-shatter', 'ice-freeze', 'lightning-crack', 'punch-swish', 'boost-air', 'flip-air', 'parry-earth', 'parry-water', 'parry-fire', 'parry-air', 'whip-crack'] as const) {
  assert.ok(of(id).low < 0.4, `${id} is bright (${of(id).low.toFixed(2)})`)
}
// a blow bites on the frame it lands; a swish swells first
for (const id of ['earth-slab', 'earth-shatter', 'ice-shatter', 'lightning-crack', 'hit-thud', 'hit-heavy', 'ground-pound', 'deflect-clang', 'block-earth', 'block-water', 'block-fire', 'block-air', 'parry-earth', 'parry-water', 'parry-fire', 'parry-air', 'guard-break', 'finish-earth', 'finish-water', 'finish-fire', 'finish-air', 'land-heavy', 'whip-crack'] as const) {
  assert.ok(of(id).first < 0.015, `${id} starts at once (${of(id).first.toFixed(3)} s)`)
}
for (const id of ['punch-swish', 'kick-swish', 'air-blade', 'water-wave', 'fire-crescent'] as const) {
  assert.ok(of(id).first > 0.015, `${id} swells`)
}
// heavier is longer
assert.ok(of('hit-heavy').end > of('hit-thud').end && of('kick-swish').end > of('punch-swish').end)
assert.ok(of('thunderbolt').end > of('lightning-crack').end && of('ground-pound').end > of('hit-heavy').end)

// the slam's ground shakes on after the blow itself is over
assert.ok(of('slam-quake').end > of('ground-pound').end)

/** The middle of the sound's spectrum between two moments (Hz), by how often it crosses zero. */
const pitch = (d: Float32Array, from: number, to: number): number => {
  let n = 0
  for (let i = Math.round(from * RATE) + 1; i < to * RATE; i++) if (d[i - 1] < 0 !== d[i] < 0) n++
  return n / 2 / (to - from)
}
// a boost climbs, whichever element throws you
for (const el of ['earth', 'water', 'fire', 'air'] as const) {
  const d = bakeSound(`boost-${el}`, 0)
  assert.ok(pitch(d, 0.2, 0.34) > pitch(d, 0.02, 0.12) * 1.15, `boost-${el} climbs`)
}
// and the four elements cannot be mistaken for each other in any of the families: how bright each is differs
for (const family of ['boost', 'flip', 'parry', 'block', 'finish'] as const) {
  const mids = (['earth', 'water', 'fire', 'air'] as const).map((el) => {
    const d = bakeSound(`${family}-${el}`, 0)
    return { el, hz: pitch(d, 0.02, d.length / RATE - 0.05), low: of(`${family}-${el}`).low }
  })
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
    const [p, q] = [mids[i], mids[j]]
    assert.ok(Math.abs(Math.log2(p.hz / q.hz)) > 0.12 || Math.abs(p.low - q.low) > 0.1, `${family}: ${p.el} is not ${q.el} (${JSON.stringify([p, q])})`)
  }
}

// no two kinds of ground sound alike under the foot, and a step is short
{
  const steps = (['grass', 'dirt', 'stone', 'wood', 'water', 'lavaRock'] as const).map((g) => {
    const d = bakeSound(`step-${g}`, 0)
    const m = of(`step-${g}`)
    assert.ok(m.end < 0.3, `step-${g} is over before the next (${m.end.toFixed(2)})`)
    return { g, hz: pitch(d, 0.005, d.length / RATE - 0.02), low: m.low, end: m.end }
  })
  for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) {
    const [p, q] = [steps[i], steps[j]]
    assert.ok(Math.abs(Math.log2(p.hz / q.hz)) > 0.15 || Math.abs(p.low - q.low) > 0.1 || Math.abs(Math.log2(p.end / q.end)) > 0.4, `${p.g} is not ${q.g} (${JSON.stringify([p, q])})`)
  }
}
assert.ok(of('land-heavy').end > of('land-soft').end && of('land-heavy').low > 0.6)

console.log('combat sounds ok')
