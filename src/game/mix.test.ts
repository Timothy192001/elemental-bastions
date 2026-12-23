import assert from 'node:assert/strict'
import { MIX, MIX_GROUPS, dbToGain, softClip, duckGain, falloff, gainToDb, groupLevel, hillBetween, muffled, pitchVary } from './mix.ts'

const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps

// levels: master scales every group, each slider its own group, mute wins
const vol = { masterVolume: 0.5, musicVolume: 0.6, sfxVolume: 0.8, ambienceVolume: 0.4, voiceVolume: 1 }
assert.ok(near(groupLevel(vol, 'music', false), 0.5 * 0.6 * MIX.trim.music))
assert.ok(near(groupLevel(vol, 'effects', false), 0.5 * 0.8 * MIX.trim.effects))
assert.ok(near(groupLevel(vol, 'ambience', false), 0.5 * 0.4 * MIX.trim.ambience))
assert.ok(near(groupLevel(vol, 'voice', false), 0.5 * 1 * MIX.trim.voice))
assert.ok(near(groupLevel(vol, 'ui', false), 0.5 * 0.8 * MIX.trim.ui), 'ui follows the effects slider')
for (const g of MIX_GROUPS) assert.equal(groupLevel(vol, g, true), 0, 'mute wins')
// the switches: each silences its own, the master all, and the sliders keep their place
for (const g of MIX_GROUPS) {
  assert.equal(groupLevel({ ...vol, masterOn: false }, g, false), 0)
  assert.equal(groupLevel({ ...vol, musicOn: false }, g, false) === 0, g === 'music')
  assert.equal(groupLevel({ ...vol, sfxOn: false }, g, false) === 0, g === 'effects' || g === 'ui')
  assert.equal(groupLevel({ ...vol, masterOn: true, musicOn: true, sfxOn: true }, g, false), groupLevel(vol, g, false))
}
assert.equal(groupLevel({ ...vol, masterVolume: 0 }, 'effects', false), 0)
assert.equal(groupLevel({ ...vol, sfxVolume: Number.NaN }, 'effects', false), 0, 'bad values are silent, not loud')
assert.ok(groupLevel({ ...vol, masterVolume: 9, musicVolume: 9 }, 'music', false) <= 1, 'sliders are clamped')

// dB helpers
assert.ok(near(dbToGain(0), 1))
assert.ok(near(dbToGain(-6), 0.501187, 1e-5))
assert.ok(near(gainToDb(dbToGain(-4)), -4, 1e-9))

// ducking: about 4 dB down, quick in, held, smooth back, never above 1
assert.equal(duckGain(Infinity), 1, 'no big hit yet: no duck')
assert.equal(duckGain(0), 1, 'starts at full level (no click)')
const dip = duckGain(MIX.duck.attack + MIX.duck.hold * 0.5)
assert.ok(near(gainToDb(dip), MIX.duck.db, 1e-9), 'full dip is MIX.duck.db')
assert.ok(MIX.duck.db <= -3 && MIX.duck.db >= -5, 'about 4 dB')
assert.ok(duckGain(MIX.duck.attack + MIX.duck.hold + MIX.duck.release / 2) > dip, 'recovering')
assert.equal(duckGain(MIX.duck.attack + MIX.duck.hold + MIX.duck.release + 0.01), 1, 'back to full')
assert.ok(duckGain(MIX.duck.attack + 0.05, 0.5) > dip, 'a weaker hit ducks less')
let last = 0
for (let t = MIX.duck.attack + MIX.duck.hold; t < 2; t += 0.01) {
  const g = duckGain(t)
  assert.ok(g >= last - 1e-12 && g <= 1, 'release never dips again or overshoots')
  last = g
}

// distance: full and bright up close, quieter and duller with distance, silent past far
const ear = { x: 0, y: 1.6, z: 0, yaw: 0 }
const close = falloff(ear, 0, 1.6, 3)
assert.ok(near(close.gain, 1) && close.lowpass >= 17000, 'close sounds are full and bright')
let prev = close
for (let d = 6; d <= 80; d += 2) {
  const f = falloff(ear, 0, 1.6, d)
  assert.ok(f.gain <= prev.gain + 1e-12, 'never louder further away')
  assert.ok(f.lowpass <= prev.lowpass + 1e-9, 'never brighter further away')
  prev = f
}
assert.equal(falloff(ear, 0, 1.6, MIX.falloff.far + 1).gain, 0)
const mid = falloff(ear, 0, 1.6, 35)
assert.ok(mid.gain > 0.05 && mid.gain < 0.5, `mid-range sound is audible but quieter (${mid.gain})`)
assert.ok(mid.lowpass < 6000, 'mid-range sound has lost its highs')

// pan: yaw 0 faces +Z, screen right is -X
assert.ok(falloff(ear, -20, 1.6, 0).pan > 0.5, 'a sound to the right pans right')
assert.ok(falloff(ear, 20, 1.6, 0).pan < -0.5, 'to the left pans left')
assert.ok(Math.abs(falloff(ear, 0, 1.6, 20).pan) < 1e-9, 'ahead is centred')
const turned = { ...ear, yaw: Math.PI / 2 } // facing +X: right is (-cos, sin) = +Z
assert.ok(falloff(turned, 0, 1.6, 20).pan > 0.5)
assert.ok(Math.abs(falloff(ear, 0.2, 1.6, 0.1).pan) < 0.1, 'on top of you is centred')

// hills: a ridge between ear and sound muffles it; flat ground does not
const flat = () => 0
const ridge = (x: number) => (Math.abs(x - 10) < 3 ? 8 : 0)
assert.equal(hillBetween(ear, 20, 1.6, 0, flat), false)
assert.equal(hillBetween(ear, 20, 1.6, 0, ridge), true)
assert.equal(hillBetween(ear, 0, 1.6, 20, ridge), false, 'ridge off to the side does not count')
const m = muffled(falloff(ear, 20, 1.6, 0))
assert.ok(m.gain < falloff(ear, 20, 1.6, 0).gain && m.lowpass <= MIX.muffle.lowpass)

// pitch: within ±5%
assert.ok(near(pitchVary(0), 0.95) && near(pitchVary(0.5), 1) && pitchVary(0.9999) <= 1.05)
assert.ok(near(pitchVary(7), 1.05) && near(pitchVary(-1), 0.95), 'clamped')

// safety ceiling: untouched below the knee, never above the ceiling, never folds back
assert.equal(softClip(0.5), 0.5)
assert.equal(softClip(-0.3), -0.3)
let lastC = 0
for (let v = 0; v <= 50; v += 0.01) {
  const c = softClip(v)
  assert.ok(c <= MIX.clip.ceiling && c >= lastC - 1e-12, 'below the ceiling and rising')
  assert.ok(Math.abs(softClip(-v) + c) < 1e-12, 'symmetric')
  lastC = c
}
assert.ok(softClip(MIX.clip.knee + 0.01) > MIX.clip.knee, 'smooth past the knee')

console.log('mix tests passed')
