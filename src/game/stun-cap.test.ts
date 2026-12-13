import assert from 'node:assert/strict'
import { STUN_CAP, makeStunCap, stepStunCap } from './stun-cap.ts'

const dt = 1 / 30
// a short stun runs its course
let s = makeStunCap()
let cleared = 0
for (let t = 0; t < 1.5; t += dt) if (stepStunCap(s, true, dt)) cleared++
assert.equal(cleared, 0, 'a 1.5 s stun is left alone')
stepStunCap(s, false, dt)
assert.equal(s.held, 0, 'held resets when free')
// a chain of stuns is cut at the cap, then the fighter is immune for a moment
s = makeStunCap()
let at = -1
for (let i = 0; i < 300; i++) {
  if (stepStunCap(s, true, dt)) { at = i * dt; break }
}
assert.ok(at > STUN_CAP.max - 0.05 && at < 3, `cut at ${at}`)
let held = 0
for (let t = 0; t < STUN_CAP.immune - 0.05; t += dt) if (stepStunCap(s, true, dt)) held++
assert.ok(held > 20, 'every new stun is cleared while immune')
// after the immunity a new stun counts from zero again
for (let t = 0; t < 0.2; t += dt) stepStunCap(s, false, dt)
assert.equal(stepStunCap(s, true, dt), false)
// the longest anyone can be held in a row stays under 3 s however the stuns are chained
s = makeStunCap()
let run = 0
let longest = 0
for (let i = 0; i < 3000; i++) {
  const stunned = true // a fresh stun every frame: the worst case
  const clear = stepStunCap(s, stunned, dt)
  run = clear ? 0 : run + dt
  longest = Math.max(longest, run)
}
assert.ok(longest < 3, `longest ${longest}`)
console.log('stun-cap ok')
