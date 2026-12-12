import assert from 'node:assert/strict'
import { HEAVY, heavyHit, heavyMove, makeHeavy, startHeavy } from './heavy.ts'
import {
  AWAKEN, LAST_BREATH, SURGE, SURGE_STRIKE, canEmpower, gainSurge, greyBack, greyFromBlock, lastBreathDone, lastBreathReady, makeChord,
  makeLastBreath, makeSurgeButton, segments, spendSurge, startAwakening, stepAwakening, stepChord, stepSurgeButton,
} from './surge.ts'

// the meter
assert.equal(SURGE.start, 100)
assert.equal(segments(SURGE.start), 1)
assert.equal(segments(299), 2)
assert.equal(segments(300), 3)
assert.equal(gainSurge(298, 'perfectParry'), 300, 'capped at 300')
assert.equal(gainSurge(0, 'hit'), 4)
assert.equal(gainSurge(0, 'heavyHit'), 8)
assert.equal(gainSurge(0, 'reaction'), 10)
assert.equal(gainSurge(0, 'captainKill'), 40)
assert.equal(spendSurge(99, 1), null)
assert.equal(spendSurge(100, 1), 0)
assert.equal(spendSurge(300, 3), 0)
// how many fights to fill: two clean 4-hit combos and a perfect parry do not; a broken captain plus a kill nearly does
let v = SURGE.start
for (let i = 0; i < 8; i++) v = gainSurge(v, 'hit')
v = gainSurge(v, 'perfectParry')
assert.equal(segments(v), 1)
v = gainSurge(gainSurge(v, 'breakBalance'), 'captainKill')
assert.equal(segments(v), 2)

// the button
const ctx = (segs: number, o: Partial<{ awakened: boolean; lastBreath: boolean; harmonist: boolean }> = {}) => ({ segs, awakened: false, lastBreath: false, harmonist: false, ...o })
const tap = (segs: number, o = {}, hold = 0.1) => {
  const b = makeSurgeButton()
  const acts: string[] = []
  const push = (a: string | null) => { if (a) acts.push(a) }
  push(stepSurgeButton(b, true, 0.016, ctx(segs, o)))
  for (let t = 0; t < hold; t += 0.05) push(stepSurgeButton(b, true, 0.05, ctx(segs, o)))
  push(stepSurgeButton(b, false, 0.016, ctx(segs, o)))
  return acts
}
assert.deepEqual(tap(0), [], 'no segment: nothing')
assert.deepEqual(tap(1), ['strike'])
assert.deepEqual(tap(2), ['strike'])
assert.deepEqual(tap(3), ['ultimate'])
assert.deepEqual(tap(3, {}, 0.7), ['awaken'], 'hold 0.5 s with 3 segments: Awakening, and the release does nothing more')
assert.deepEqual(tap(1, {}, 0.7), ['strike'], 'a hold with 1 segment is still a strike on release')
assert.deepEqual(tap(3, { awakened: true }), ['release'])
assert.deepEqual(tap(0, { lastBreath: true }, 0.7), ['lastBreath'], 'Last Breath needs no meter')
assert.deepEqual(tap(3, { lastBreath: true }, 0.7), ['lastBreath'], 'a hold with Last Breath ready is Last Breath')
assert.deepEqual(tap(3, { harmonist: true }), ['strike'], 'the Harmonist has no Ultimate (the Storm is its super)')
assert.deepEqual(tap(3, { harmonist: true }, 0.7), ['strike'])
// Empowered: a move while the button is down uses the press
{
  const b = makeSurgeButton()
  stepSurgeButton(b, true, 0.016, ctx(1))
  assert.equal(canEmpower(b, 100), true)
  assert.equal(canEmpower(b, 99), false)
  b.used = true
  assert.equal(stepSurgeButton(b, false, 0.016, ctx(1)), null, 'no strike after an Empowered move')
  assert.equal(canEmpower(makeSurgeButton(), 300), false, 'not without the button')
}

// the controller chord
{
  const c = makeChord()
  let r = stepChord(c, true, false, true, false, 0.016)
  assert.equal(r.swap, false, 'LB waits for RB')
  r = stepChord(c, true, true, false, true, 0.016)
  assert.equal(r.surge, true, 'RB within 0.08 s: Surge')
  assert.equal(stepChord(c, true, true, false, false, 0.016).surge, true, 'held')
  assert.equal(stepChord(c, false, false, false, false, 0.016).surge, false, 'let go')
  const lone = makeChord()
  stepChord(lone, true, false, true, false, 0.016)
  let swaps = 0
  for (let i = 0; i < 10; i++) swaps += stepChord(lone, true, false, false, false, 0.016).swap ? 1 : 0
  assert.equal(swaps, 1, 'LB alone swaps once, a moment late')
  const rb = makeChord()
  stepChord(rb, false, true, false, true, 0.016)
  assert.equal(stepChord(rb, false, false, false, false, 0.016).dash, true, 'RB tapped and let go: dash at once')
  assert.equal(stepChord(makeChord(), true, true, true, true, 0.016).surge, true, 'both in one frame')
}

// Awakening
{
  const a = startAwakening()
  let over = false
  let t = 0
  while (!over && t < 30) {
    over = stepAwakening(a, 0.1, false)
    t += 0.1
  }
  assert.ok(Math.abs(t - AWAKEN.time) < 0.11, '10 s')
  const b = startAwakening()
  t = 0
  over = false
  while (!over && t < 30) {
    over = stepAwakening(b, 0.1, true)
    t += 0.1
  }
  assert.ok(Math.abs(t - AWAKEN.cap) < 0.11, 'paused all the time: the 16 s cap')
  assert.equal(greyFromBlock(20, 3), 17)
  assert.equal(greyBack(17, 30), 17)
  assert.equal(greyBack(17, 5), 5)
}

// Last Breath
{
  const s = makeLastBreath()
  assert.equal(lastBreathReady(s, 0.5, 0), false)
  assert.equal(lastBreathReady(s, 0.3, 0), true)
  assert.equal(lastBreathReady(s, 0, 0), false, 'not when dead')
  lastBreathDone(s, false, 10)
  assert.equal(lastBreathReady(s, 0.2, 10 + LAST_BREATH.retry - 0.1), false, 'a miss waits 12 s')
  assert.equal(lastBreathReady(s, 0.2, 10 + LAST_BREATH.retry), true)
  lastBreathDone(s, true, 30)
  assert.equal(lastBreathReady(s, 0.1, 99), false, 'once a match')
}

// Step 24: the Surge Strike is a heavy kind with the D4 numbers (heavy.ts mirrors SURGE_STRIKE)
for (const el of ['earth', 'fire', 'air', 'water'] as const) {
  const m = heavyMove(el, 'surge')
  assert.equal(m.startup, SURGE_STRIKE.startup)
  assert.equal(m.damage, SURGE_STRIKE.damage)
  assert.equal(m.balance, SURGE_STRIKE.balance)
  assert.equal(m.armour, SURGE_STRIKE.armour, 'two hits of armour')
  assert.ok(m.knock >= 22, 'knocks down (react.ts knock 22)')
  assert.ok(m.damage > HEAVY.neutral[el].damage)
  const s = makeHeavy(el)
  assert.equal(startHeavy(s, el, 'surge'), true)
  assert.equal(s.phase, 'startup', 'no charge')
  const h = heavyHit(s)
  assert.ok(Math.abs(h.balance * 0.6 * h.guardCrush - SURGE_STRIKE.blockBalance) < 1e-6, 'blocked: 40 balance on the blocker')
}
assert.notEqual(heavyMove('earth', 'surge').name, heavyMove('fire', 'surge').name)
assert.ok(SURGE.empowerK === 1.4)
console.log('surge ok')
