import assert from 'node:assert/strict'
import { GUIDE, STEPS, TRY, newTries, parts, stepDone, tried } from './steps.ts'
import { BLOCK_KEY, PAGE_KEYS, SET_KEY, keyCap } from '../game/bending-input.ts'
import { COMBO_LAST } from '../game/combo.ts'
import { BEND_KITS, stancesOf } from '../game/bending-moves.ts'
import { KIT_IDS, defaultPages } from '../game/loadouts.ts'

// three steps, half a minute, nothing named twice
assert.equal(STEPS.length, 3)
assert.equal(STEPS.length * GUIDE.stepTime, 30)
assert.equal(GUIDE.key, 'eb_onboarding_done_v1')
const tips = STEPS.flatMap((s) => [...s.tips])
assert.equal(new Set(tips.map((t) => t.id)).size, tips.length)

// short on every device; no keys on a phone
for (const t of tips) {
  assert.ok(t.touch.length <= 40 && t.keys.length <= 40, `${t.id} is short`)
  assert.ok(!t.touch.includes('['), `${t.id} names no key on a phone`)
}

// the keys are the game's own
const line = (id: string): string => tips.find((t) => t.id === id)!.keys
assert.ok(line('move').includes(`[${keyCap(PAGE_KEYS[0][0])}] to [${keyCap(PAGE_KEYS[0][4])}]`))
assert.ok(line('block').includes(`[${keyCap(BLOCK_KEY)}]`))
assert.ok(line('set').startsWith(`[${SET_KEY}]`))
// "signatures are on the last": so they are on a new player's pages
for (const id of KIT_IDS) for (const sign of BEND_KITS[id].signatures) assert.ok(defaultPages(id).at(-1)!.includes(sign), sign)
assert.equal(TRY.punches, COMBO_LAST + 1)

assert.deepEqual(parts('Hold [K] or'), [{ text: 'Hold ', key: false }, { text: 'K', key: true }, { text: ' or', key: false }])
assert.deepEqual(parts('[W][A]'), [{ text: 'W', key: true }, { text: 'A', key: true }])

// three jumps in one go; slow ones do not add up
let s = newTries()
for (const t of [0, 3, 6]) tried(s, 'jump', t)
assert.ok(!s.done.has('jump'))
for (const t of [6.5, 7]) tried(s, 'jump', t)
assert.ok(s.done.has('jump'))

// Jump held glides only from the second jump on
s = newTries()
tried(s, 'jump', 0)
tried(s, 'hold-jump', 0.5)
assert.ok(!s.done.has('glide'))
tried(s, 'jump', 0.8)
tried(s, 'hold-jump', 1.3)
assert.ok(s.done.has('glide'))

// five blows are a combo; a blow after the second jump is the slam, long after landing it is not
s = newTries()
for (let i = 0; i < 5; i++) tried(s, 'punch', i * 0.4)
assert.ok(s.done.has('combo') && !s.done.has('slam'))
tried(s, 'jump', 10)
tried(s, 'punch', 10.4)
assert.ok(!s.done.has('slam'))
tried(s, 'jump', 10.6)
tried(s, 'punch', 15)
assert.ok(!s.done.has('slam'))
tried(s, 'jump', 20)
tried(s, 'jump', 20.5)
tried(s, 'punch', 21)
assert.ok(s.done.has('slam'))

// the stance: every element's second side is a swap, its first (where a fight begins) is not
for (const kit of Object.values(BEND_KITS)) {
  const [first, second] = stancesOf(kit)
  s = newTries()
  tried(s, 'move', 0, first)
  assert.ok(s.done.has('move') && !s.done.has('stance'), first)
  tried(s, 'move', 1, 'fist')
  assert.ok(!s.done.has('stance'))
  tried(s, 'move', 2, second)
  assert.ok(s.done.has('stance'), second)
}

s = newTries()
for (const act of ['move', 'set'] as const) tried(s, act, 0)
assert.ok(!stepDone(STEPS[2], s.done))
s.done.add('slam')
assert.ok(stepDone(STEPS[2], s.done))

console.log('onboarding steps: ok')
