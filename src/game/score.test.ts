import assert from 'node:assert/strict'
import { MARCH, SCALE, SCORE, STORM_MUSIC, easeTension, layers, moodTarget, stepEvents, stepSeconds, type Mood } from './score.ts'

const calm: Mood = { tension: 0, state: 'even' }
const battle: Mood = { tension: 1, state: 'even' }

// every note is in D in-sen (D Eb G A C), drums aside
const inScale = (hz: number) => SCALE.some((s) => Math.abs(s - hz) < 0.01) || SCALE.some((s) => Math.abs(s * 2 - hz) < 0.01)
function bars(m: Mood, n = 8) {
  const out = []
  for (let i = 0; i < SCORE.stepsPerBar * n; i++) out.push(...stepEvents(i, m))
  return out
}
for (const m of [calm, battle, { tension: 0.5, state: 'losing' } as Mood, { tension: 1, state: 'final' } as Mood, { tension: 1, state: 'storm' } as Mood, { tension: 0.2, state: 'march' } as Mood, { tension: 1, state: 'walls' } as Mood]) {
  for (const e of bars(m)) {
    if (e.inst === 'taiko' || e.inst === 'shime') continue
    assert.ok(inScale(e.hz), `${e.inst} ${e.hz} in scale`)
    assert.ok(e.vel > 0 && e.vel <= 1.2)
  }
}

// exploring: no drums, sparse koto; battle: drums, more flute
const count = (m: Mood, inst: string) => bars(m).filter((e) => e.inst === inst).length
assert.equal(count(calm, 'taiko'), 0)
assert.equal(count(calm, 'shime'), 0)
assert.ok(count(battle, 'taiko') >= 8 * 5)
assert.ok(count(battle, 'shime') > 0)
assert.ok(count(battle, 'flute') > count(calm, 'flute'))
assert.ok(count(battle, 'koto') > count(calm, 'koto'))
assert.ok(count(calm, 'drone') > 0)
// the final core brings in the heavier pattern
assert.ok(count({ tension: 1, state: 'final' }, 'taiko') > count(battle, 'taiko'))

// layers move the right way
assert.ok(layers(battle).taiko > layers(calm).taiko)
assert.ok(layers(calm).koto > layers(battle).koto)
assert.equal(layers(calm).taiko, 0)
assert.ok(layers({ tension: 0, state: 'final' }).taiko > 0)

// same step, same notes
assert.deepEqual(stepEvents(37, battle), stepEvents(37, battle))

// tempo: battle faster than calm, fire faster than earth
assert.ok(stepSeconds(battle, 'earth') < stepSeconds(calm, 'earth'))
assert.ok(stepSeconds(calm, 'fire') < stepSeconds(calm, 'earth'))
assert.ok(stepSeconds(calm, 'earth') < 0.25 && stepSeconds(battle, 'fire') > 0.12)

// mood from the match
const base = { foesNear: 0, threat: false, ownCore: 1, rivalCoresLeft: 3, rivalCores: 3 }
assert.deepEqual(moodTarget(base), { tension: 0, state: 'even' })
assert.equal(moodTarget({ ...base, foesNear: 2 }).tension, 0.5)
assert.equal(moodTarget({ ...base, foesNear: 9 }).tension, 1)
assert.equal(moodTarget({ ...base, threat: true }).tension, 1)
assert.equal(moodTarget({ ...base, ownCore: 0.3 }).state, 'losing')
assert.equal(moodTarget({ ...base, rivalCoresLeft: 2 }).state, 'winning')
assert.equal(moodTarget({ ...base, rivalCoresLeft: 1 }).state, 'final')
assert.equal(moodTarget({ ...base, rivalCoresLeft: 1, ownCore: 0.2 }).state, 'final')
// one rival from the start (duel) is not a "last core" moment
assert.equal(moodTarget({ ...base, rivalCoresLeft: 1, rivalCores: 1 }).state, 'even')

// music rises fast and settles slowly
const up = easeTension(0, 1, 0.5)
const down = 1 - easeTension(1, 0, 0.5)
assert.ok(up > down * 2)
assert.equal(easeTension(0.3, 0.3, 1), 0.3)

// the Harmony Storm (9.7): faster than battle, everyone in, the storm chord each bar, the koto on every step
const storm: Mood = { tension: 1, state: 'storm' }
assert.ok(stepSeconds(storm, 'earth') < stepSeconds(battle, 'earth'))
for (const k of Object.keys(layers(storm)) as (keyof ReturnType<typeof layers>)[]) assert.ok(layers(storm)[k] >= layers(battle)[k] - 0.2, k)
const first = stepEvents(0, storm)
assert.equal(first.filter((e) => e.inst === 'drone').length, STORM_MUSIC.chord.length)
assert.equal(new Set(first.filter((e) => e.inst === 'drone').map((e) => e.hz)).size, STORM_MUSIC.chord.length)
assert.equal(count(storm, 'koto'), SCORE.stepsPerBar * 8)
assert.ok(count(storm, 'taiko') > count(battle, 'taiko'))
assert.ok(count(storm, 'flute') > 0)

// Fortress Siege (10.12): the march keeps one tempo and the drums on the beat even with no fight; the walls
// bring the whole ensemble, faster and with more drums than a plain battle
const marchCalm: Mood = { tension: 0, state: 'march' }
const marchHot: Mood = { tension: 1, state: 'march' }
assert.equal(stepSeconds(marchCalm, 'earth'), stepSeconds(marchHot, 'earth'))
assert.equal(stepSeconds(marchCalm, 'fire'), MARCH.step * SCORE.elementTempo.fire)
assert.ok(stepSeconds(marchCalm, 'earth') < stepSeconds(calm, 'earth') && stepSeconds(marchCalm, 'earth') > stepSeconds(battle, 'earth'))
assert.ok(count(marchCalm, 'taiko') >= 8 * 4)
assert.ok(count(marchCalm, 'shime') >= 8 * 4)
for (let bar = 0; bar < 4; bar++) {
  const beat = stepEvents(bar * SCORE.stepsPerBar, marchCalm).some((e) => e.inst === 'taiko')
  assert.ok(beat, 'the march drum lands on the bar')
}
const walls: Mood = { tension: 0.6, state: 'walls' }
assert.ok(count(walls, 'taiko') > count(battle, 'taiko'))
assert.ok(count(walls, 'flute') >= count(battle, 'flute'))
assert.ok(stepSeconds(walls, 'earth') <= stepSeconds(battle, 'earth') + 1e-9)

console.log('score tests passed')
