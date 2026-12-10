// Tests for stand-calls.ts (MASTER_PLAN 9.7: announcer and wave music) and the Endless rules in stand.ts.
import assert from 'node:assert/strict'
import { CALLS, gateName, heartCall, newCalls, overrunCall, overrunText, standMood, waveCall } from './stand-calls.ts'
import { STAND, endlessSize, newStand, standLine, standStatus, stepStand, waveSize, wavesToWin } from './stand.ts'

// wave banners
assert.deepEqual(waveCall(1, 10, false, false), { title: 'Wave 1', line: 'They are coming.' })
assert.equal(waveCall(5, 10, true, false).line, 'A warlord leads them.')
assert.equal(waveCall(10, 10, true, false).line, 'Their whole army.', 'the last wave wins over the warlord line')
assert.equal(waveCall(10, 10, true, true).line, 'A warlord leads them.', 'in Endless wave 10 is not the last')
assert.match(waveCall(12, 10, false, true).line, /^Endless/)

// compass names: +z north, +x east
assert.equal(gateName(0, 1), 'north')
assert.equal(gateName(1, 0), 'east')
assert.equal(gateName(0, -1), 'south')
assert.equal(gateName(-1, 0), 'west')
assert.equal(overrunText('east'), 'The east gate is overrun!')

// the Heartstone: called on the first blow, not again until it was left alone for `quiet` s
{
  const s = newCalls(4)
  assert.deepEqual(heartCall(s, 30, 0.95), { text: 'The Heartstone is under attack!', low: false })
  assert.equal(heartCall(s, 31, 0.94), null)
  assert.equal(heartCall(s, 31 + CALLS.quiet - 1, 0.93), null, 'still being hit: no repeat')
  assert.ok(heartCall(s, 31 + CALLS.quiet * 3, 0.9), 'left alone long enough: called again')
  // breaking: once, below the line, and it wins over "under attack"
  const low = heartCall(s, 500, CALLS.heartLow - 0.01)
  assert.deepEqual(low, { text: 'The Heartstone is breaking!', low: true })
  assert.equal(heartCall(s, 600, 0.1)?.low ?? false, false, 'breaking only once')
  assert.equal(heartCall(newCalls(4), 0, 0), null, 'a broken Heartstone says nothing (the match is over)')
}

// entrances: the first busy one, then not again for `every` s
{
  const s = newCalls(4)
  const n = CALLS.overrun.foes
  assert.equal(overrunCall(s, 10, [0, n - 1, 0, 0]), -1)
  assert.equal(overrunCall(s, 10, [0, n, n, 0]), 1)
  assert.equal(overrunCall(s, 11, [0, n, n, 0]), -1, 'never two gate calls close together')
  const next = 10 + CALLS.overrun.gap
  assert.equal(overrunCall(s, next, [0, n, n, 0]), 2, 'the next busy one, after the gap')
  assert.equal(overrunCall(s, next + CALLS.overrun.gap, [0, n, n, 0]), -1, 'both said lately')
  assert.equal(overrunCall(s, 10 + CALLS.overrun.every, [0, n, 0, 0]), 1)
}

// music: quiet breaks, battle waves, heavy on the big waves, dark when the Heartstone is low
{
  const rest = standMood({ phase: 'break', fight: 0, threat: false, heart: 1, big: false })
  assert.ok(rest.tension <= 0.1)
  assert.equal(rest.state, 'winning')
  const wave = standMood({ phase: 'wave', fight: 0, threat: false, heart: 1, big: false })
  assert.ok(wave.tension >= 0.5)
  assert.equal(wave.state, 'even')
  assert.equal(standMood({ phase: 'wave', fight: 0, threat: false, heart: 1, big: true }).state, 'final')
  assert.equal(standMood({ phase: 'wave', fight: 0, threat: true, heart: 1, big: false }).tension, 1)
  assert.equal(standMood({ phase: 'wave', fight: 0, threat: false, heart: 0.2, big: true }).state, 'losing')
}

// Endless: the ten waves as usual, then bigger every wave; never won, the line keeps counting
{
  for (let w = 1; w <= 10; w++) assert.equal(endlessSize(w), waveSize(w))
  assert.equal(endlessSize(11), Math.round(100 * STAND.endlessGrow))
  for (let w = 11; w < 30; w++) assert.ok(endlessSize(w + 1) > endlessSize(w), 'Endless waves grow')
  const s = newStand(4, true)
  assert.equal(wavesToWin(s), Infinity)
  assert.equal(wavesToWin(newStand(4)), 10)
  // run twelve waves, each cleared at once
  stepStand(s, STAND.firstBreak + 0.1, 0)
  for (let w = 1; w <= 12; w++) {
    assert.equal(s.wave, w)
    s.toSpawn = 0
    const t = stepStand(s, 0.1, 0)
    assert.equal(t.cleared, w)
    assert.equal(standStatus(s, true, 5), 'break', `still on after wave ${w}`)
    stepStand(s, STAND.break + 0.1, 0)
  }
  assert.equal(s.wave, 13)
  assert.equal(s.toSpawn, endlessSize(13))
  assert.match(standLine(s, 0), /^Wave 13 · Endless · \d+ left$/)
  assert.equal(standStatus(s, false, 5), 'lost')
}

console.log('stand-calls tests passed')
