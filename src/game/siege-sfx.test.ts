import assert from 'node:assert/strict'
import { SIEGE_SFX, breakCue, siegeScale, siegeVoices, type SiegeCue } from './siege-sfx.ts'

const cues = Object.keys(SIEGE_SFX) as SiegeCue[]

// every cue has layers with sane numbers
for (const c of cues) {
  const L = SIEGE_SFX[c]
  assert.ok(L.length > 0, c)
  for (const l of L) {
    assert.ok(l.gain > 0 && l.gain <= 0.12, `${c} gain ${l.gain}`)
    assert.ok(l.dur > 0 && l.dur <= 2, `${c} dur`)
    assert.ok(l.freq >= 30 && l.freq <= 8000, `${c} freq`)
    assert.ok((l.delay ?? 0) >= 0, `${c} delay`)
    if (l.count) assert.ok(l.count >= 1 && (l.spread ?? 0) > 0, `${c} count needs a spread`)
  }
  // within the mixer's 24 voices, leaving room for the fight
  assert.ok(siegeVoices(c) <= 14, `${c} voices ${siegeVoices(c)}`)
}

// the ram's boom and the collapse are the deepest sounds; the ice the highest
const lowest = (c: SiegeCue) => Math.min(...SIEGE_SFX[c].map((l) => l.freq))
assert.ok(lowest('ramBoom') < 60 && lowest('collapse') < 60)
assert.ok(lowest('iceForm') > lowest('creak'))

// break stages
assert.equal(breakCue('gate', 0), null)
assert.equal(breakCue('gate', 1), 'splinter')
assert.equal(breakCue('inner-gate', 3), 'splinter')
assert.equal(breakCue('weak-west', 2), 'collapse')
assert.equal(breakCue('palisade-2', 1), 'splinter')
assert.equal(breakCue('palisade-2', 3), 'burn')
assert.equal(breakCue('throne', 3), 'throne')

// scaling
const s1 = siegeScale(1)
assert.deepEqual(s1, { gain: 1, dur: 1, pitch: 1 })
assert.ok(siegeScale(2).pitch < 1 && siegeScale(2).gain > 1)
assert.ok(siegeScale(10).dur === 2 && siegeScale(0).dur === 0.3)

console.log('siege-sfx ok')
