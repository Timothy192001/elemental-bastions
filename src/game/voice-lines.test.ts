import assert from 'node:assert/strict'
import { SOUND_FILES } from './sound-files.ts'
import { VOICE, VOICE_LINES, barkSound, sayKey, bedLevel, gruntSound, voiceOf, type GruntKind, type Speaker, type VoiceKind } from './voice-lines.ts'

const kinds: VoiceKind[] = ['ally', 'foe', 'brute', 'warlord', 'hero']
const who = (kind: VoiceKind, seed = 7): Speaker => ({ kind, seed })

// every line is listed once; every sound named exists
assert.equal(new Set(VOICE_LINES).size, VOICE_LINES.length)
for (const k of kinds) {
  for (const l of VOICE_LINES) {
    const v = barkSound(l, who(k))
    if (v) assert.ok(v.key in SOUND_FILES, `${l} -> ${v.key}`)
  }
  for (const g of ['effort', 'pain', 'cry', 'breath'] as GruntKind[]) {
    const v = gruntSound(g, 1, who(k))
    if (v) assert.ok(v.key in SOUND_FILES, `${g} -> ${v.key}`)
  }
}
// the wordless lines all have a sound
for (const l of ['cheer', 'kiai', 'roar', 'warCry', 'yesLord'] as const) for (const k of kinds) assert.ok(barkSound(l, who(k)), `${l} ${k}`)

// every line has a sound for every speaker now; spoken orders keep one speaker on one voice
for (const k of kinds) for (const l of VOICE_LINES) assert.ok(barkSound(l, who(k)), `${l} ${k}`)
for (const l of VOICE_LINES) {
  const key = sayKey(l)!
  if (['cheer', 'kiai', 'roar', 'warCry', 'yesLord'].includes(l)) {
    assert.equal(sayKey(l), null, `${l} is wordless`)
    continue
  }
  assert.ok(key && SOUND_FILES[key] >= 2, `${l} is spoken in several voices`)
  if (l === 'charge') continue
  const voices = new Set<number>()
  for (let s = 0; s < 12; s++) {
    const a = barkSound(l, who('ally', s))!
    assert.equal(a.key, key)
    assert.equal(a.pick, barkSound(l, who('ally', s))!.pick, 'same seed, same voice')
    assert.ok(a.pick! >= 0 && a.pick! < SOUND_FILES[key])
    voices.add(a.pick!)
  }
  assert.equal(voices.size, SOUND_FILES[key], `${l}: every voice used`)
}
assert.equal(barkSound('charge', who('hero', 3))!.key, 'say-charge', 'heroes shout the order')
assert.equal(barkSound('charge', who('ally', 3))!.key, 'crowd', 'some soldiers just yell')
assert.equal(barkSound('charge', who('ally', 4))!.key, 'say-charge')

// the same speaker always has the same voice; brutes and warlords are lower and darker
for (const k of kinds) assert.deepEqual(voiceOf(who(k, 42)), voiceOf(who(k, 42)))
for (let s = 0; s < 50; s++) {
  assert.ok(voiceOf(who('warlord', s)).rate < voiceOf(who('ally', s)).rate)
  assert.ok(voiceOf(who('brute', s)).rate <= 0.98 && voiceOf(who('ally', s)).rate >= 0.94)
}
assert.equal(barkSound('kiai', who('hero'))!.lowpass, 0, 'heroes clear')
assert.ok(barkSound('roar', who('warlord'))!.lowpass > 0, 'warlords dark')

// heroes have their own voice; light jabs are silent, heavy ones bigger
assert.equal(gruntSound('pain', 0.5, who('hero'))!.key, 'pain')
assert.equal(gruntSound('pain', 0.5, who('foe'))!.key, 'pain-crowd')
assert.equal(gruntSound('effort', 0.1, who('hero')), null)
assert.equal(gruntSound('effort', 0.5, who('hero'))!.key, 'effort')
assert.equal(gruntSound('effort', 0.9, who('hero'))!.key, 'effort-big')
assert.ok(gruntSound('pain', 1, who('ally'))!.gain > gruntSound('pain', 0.1, who('ally'))!.gain)

// the battle bed: silent with no fight, louder and brighter as it grows and nears
assert.equal(bedLevel({ near: 0, far: 0 }).gain, 0)
assert.ok(bedLevel({ near: 4, far: 0 }).gain > bedLevel({ near: 0, far: 4 }).gain)
assert.ok(bedLevel({ near: 10, far: 30 }).gain > bedLevel({ near: 2, far: 3 }).gain)
assert.ok(bedLevel({ near: 500, far: 500 }).gain <= VOICE.bed.gain + 1e-9)
assert.ok(bedLevel({ near: 6, far: 0 }).lowpass > bedLevel({ near: 0, far: 6 }).lowpass)

console.log('voice-lines ok')
