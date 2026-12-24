import assert from 'node:assert/strict'
import { FACTION_IDS } from '../core/index.ts'
import { starterBaseLayout } from '../layout/index.ts'
import { BASE_ZONES } from '../walker/index.ts'
import { placeMarker, type MarkerSpot } from './marker.ts'
import { DRILLS, PRACTICE, giveOrder, newPractice, practiceLine, practiceWon, stepPractice } from './practice.ts'
import { GUIDE_STEPS, currentStep, finishStep, guidePoints, nearestOf, newProgress, parts, readProgress, stepsFor } from './steps.ts'

// ---- steps
const points = guidePoints(starterBaseLayout('stone', 1))
const all = stepsFor(points)
assert.deepEqual(all.map((s) => s.id), ['faction', 'walk', 'marketplace', 'army', 'blacksmith', 'arena', 'war-gate', 'siege'])
for (const f of FACTION_IDS) for (let seed = 0; seed < 20; seed++) {
  const here = guidePoints(starterBaseLayout(f, seed))
  for (const zone of Object.keys(BASE_ZONES)) assert.ok(nearestOf(here, zone, 0, 0), `${f} ${seed} has ${zone}`)
}
for (const s of GUIDE_STEPS) {
  assert.ok(s.text.touch.length <= 110 && s.text.keys.length <= 110, `${s.id} is short`)
  assert.ok(!s.text.touch.includes('['), `${s.id} names no key on a phone`)
}
assert.deepEqual(parts('Press [E].'), [{ text: 'Press ', key: false }, { text: 'E', key: true }, { text: '.', key: false }])

// a place the base does not have, or that is shut, is never asked for
assert.ok(!stepsFor(points.filter((p) => p.zoneId !== 'marketplace')).some((s) => s.id === 'marketplace'))
assert.ok(!stepsFor(points.map((p) => ({ ...p, enabled: p.zoneId !== 'arena' }))).some((s) => s.id === 'arena'))

// the nearest of several
const stalls = points.filter((p) => p.zoneId === 'marketplace')
assert.equal(stalls.length, 3)
for (const s of stalls) assert.equal(nearestOf(points, 'marketplace', s.x + 0.1, s.z), s)

// in order; places visited early are not asked for again; the last ends it
let p = newProgress()
assert.equal(currentStep(all, p, false)?.id, 'faction')
assert.equal(currentStep(all, p, true)?.id, 'walk')
assert.ok(finishStep(all, p, 'blacksmith', true))
assert.ok(!finishStep(all, p, 'blacksmith', true), 'once')
const seen: string[] = []
for (let s = currentStep(all, p, true); s; s = currentStep(all, p, true)) {
  seen.push(s.id)
  finishStep(all, p, s.id, true)
}
assert.deepEqual(seen, ['walk', 'marketplace', 'army', 'arena', 'war-gate', 'siege'])
assert.ok(p.over)
assert.ok(!finishStep(all, p, 'walk', true))

// everything done but no faction: it is still asked for
p = newProgress()
for (const s of all) if (s.id !== 'faction') finishStep(all, p, s.id, false)
assert.ok(!p.over)
assert.equal(currentStep(all, p, false)?.id, 'faction')

// stored and read back; rubbish starts over
assert.deepEqual(readProgress(JSON.stringify({ over: false, done: ['army', 'walk'] })), { over: false, done: ['walk', 'army'] })
assert.deepEqual(readProgress('{"over":true,"done":[]}'), { over: true, done: [] })
for (const bad of [null, '', '{', '3', '[]', '{"over":1,"done":"walk"}', '{"done":["nope",4,null]}']) assert.deepEqual(readProgress(bad), newProgress(), String(bad))

// ---- marker: a camera at the origin looking along -z, 90 degrees high, square picture
const unit = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
const cam = { matrixWorldInverse: { elements: unit }, projectionMatrix: { elements: unit } }
const room = { top: 100, side: 40, bottom: 80 }
const out: MarkerSpot = { x: 0, y: 0, edge: false, turn: 0 }
placeMarker(cam, 0, 0, -10, 800, 400, room, out)
assert.deepEqual(out, { x: 400, y: 200, edge: false, turn: 0 })
placeMarker(cam, 5, 0, -10, 800, 400, room, out)
assert.ok(out.x === 600 && !out.edge)
placeMarker(cam, 0, 9, -10, 800, 400, room, out)
assert.ok(out.y === 100 && !out.edge, 'waits under the hint')
placeMarker(cam, 30, 0, -10, 800, 400, room, out)
assert.ok(out.edge && out.x > 400 && out.turn > 0, 'to the right')
placeMarker(cam, -1, 0, 10, 800, 400, room, out)
assert.ok(out.edge && out.x < 400 && out.y > 210 && out.turn < -Math.PI / 2, 'behind, to the left')
for (let i = 0; i < 360; i++) {
  const a = (i * Math.PI) / 180
  placeMarker(cam, Math.sin(a) * 20, 0, Math.cos(a) * 20, 800, 400, room, out)
  assert.ok(out.x >= 39.9 && out.x <= 760.1 && out.y >= 99.9 && out.y <= 320.1, `${i} degrees stays on the screen`)
}

// ---- practice siege
const s = newPractice()
const run = (seconds: number): void => { for (let i = 0; i < seconds * 60; i++) stepPractice(s, 1 / 60) }
run(30)
assert.ok(s.x === PRACTICE.start && s.hits === 0 && s.at === 0, 'it waits for as long as it takes to read')
let time = 0
for (const [i, d] of DRILLS.entries()) {
  assert.equal(practiceLine(s), d.ask)
  for (const other of DRILLS) if (other !== d) assert.equal(giveOrder(s, other.order), d.not)
  assert.ok(d.ask.includes(d.name), 'it says which order')
  assert.equal(giveOrder(s, d.order), null)
  assert.notEqual(giveOrder(s, d.order), null, 'not twice')
  assert.equal(practiceLine(s), d.doing)
  let t = 0
  while (s.at === i && t < 20) {
    stepPractice(s, 1 / 60)
    t += 1 / 60
  }
  assert.equal(s.at, i + 1)
  time += t
  if (i === 0) assert.ok(s.hits >= 3, 'the shield took shots on the way')
  if (i < DRILLS.length - 1) run(3)
}
assert.ok(practiceWon(s) && practiceLine(s) === '')
assert.ok(s.wall === 0 && s.turret === 0 && s.shield === 0 && s.x === PRACTICE.inside)
assert.ok(time < 25, `short: ${time.toFixed(1)} s`)
assert.notEqual(giveOrder(s, 'shield-march'), null)
stepPractice(s, 1)

console.log('bases onboarding: ok')
