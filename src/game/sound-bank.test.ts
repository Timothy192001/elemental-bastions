import assert from 'node:assert/strict'
import { CHARGE_LAYERS, CUE_LAYERS, GUARD_LAYERS, LOAD_ORDER, SOUND_FILES, cueScale, pickVariant, soundPath, spreadRate, stepKey, type SoundKey } from './sound-bank.ts'

// every recorded sound is loaded, once
const keys = Object.keys(SOUND_FILES) as SoundKey[]
assert.equal(new Set(LOAD_ORDER).size, LOAD_ORDER.length, 'no key loaded twice')
for (const k of keys) assert.ok(LOAD_ORDER.includes(k), `${k} is loaded`)
for (const k of LOAD_ORDER) assert.ok(SOUND_FILES[k] > 0, `${k} has recordings`)

// every cue layer names a sound that exists
for (const [cue, c] of Object.entries(CUE_LAYERS)) for (const l of c!.layers) assert.ok(l.key in SOUND_FILES, `${cue} -> ${l.key}`)
// the Element Charge and guard walls: every element, real sounds, and a guard quieter than a charge
for (const el of ['fire', 'water', 'earth', 'air'] as const) {
  for (const t of [CHARGE_LAYERS, GUARD_LAYERS]) {
    assert.ok(t[el].layers.length > 0 && t[el].cues.length > 0, el)
    for (const l of t[el].layers) assert.ok(l.key in SOUND_FILES, `${el} -> ${l.key}`)
  }
  const sum = (ls: { gain: number }[]) => ls.reduce((a, l) => a + l.gain, 0)
  assert.ok(sum(GUARD_LAYERS[el].layers) < sum(CHARGE_LAYERS[el].layers), `${el} guard quieter`)
}
for (const s of ['grass', 'dirt', 'stone', 'water', 'lavaRock'] as const) assert.ok(stepKey(s)!.key in SOUND_FILES)
assert.equal(stepKey('wood'), null, 'wood keeps its synthesized knock')

// variations: in range, never the same twice in a row, all reachable
for (const n of [1, 2, 5, 10]) {
  const seen = new Set<number>()
  let last = -1
  for (let i = 0; i < 400; i++) {
    const v = pickVariant(n, last, (i * 0.6180339) % 1)
    assert.ok(v >= 0 && v < n)
    if (n > 1) assert.notEqual(v, last)
    seen.add(v)
    last = v
  }
  assert.equal(seen.size, n, `all ${n} variations play`)
}
assert.equal(pickVariant(5, 4, 1), 3)
assert.equal(pickVariant(5, 0, 0), 1)

// pitch spread stays small; bigger cues are louder and lower
assert.ok(Math.abs(spreadRate(1, 0) - 0.94) < 1e-9 && Math.abs(spreadRate(1, 1) - 1.06) < 1e-9)
assert.ok(cueScale(2).gain > cueScale(1).gain && cueScale(2).rate < cueScale(1).rate)
assert.equal(cueScale(1).rate, 1)
assert.equal(soundPath('hit-light', 3), 'sfx/hit-light-3.mp3')

console.log('sound-bank ok')
