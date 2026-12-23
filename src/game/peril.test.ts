import assert from 'node:assert/strict'
import { REDIRECT, canRedirect, redirectTarget } from './peril.ts'

assert.equal(canRedirect(true, 99, 'earth', false, 0.9), true, 'anyone in the air')
assert.equal(canRedirect(false, 99, 'fire', false, 0.9), false)
assert.equal(canRedirect(false, 0.2, 'fire', false, 0.9), true, 'Fire, heavy as it strikes')
assert.equal(canRedirect(false, 0.3, 'fire', false, 0.9), false, 'too early')
assert.equal(canRedirect(false, 0.1, 'water', false, 0.9), false, 'only Fire on the ground')
assert.equal(canRedirect(false, 99, 'water', true, 0.2), true, 'a shogun bot sometimes')
assert.equal(canRedirect(false, 99, 'water', true, 0.8), false)
assert.equal(REDIRECT.damage, 1.2)
// nearest in front, nobody behind, nobody past the range
assert.equal(redirectTarget(0, 1, [{ dx: 0, dz: 8 }, { dx: 0.5, dz: 4 }, { dx: 0, dz: -2 }]), 1)
assert.equal(redirectTarget(0, 1, [{ dx: 0, dz: -3 }]), -1)
assert.equal(redirectTarget(0, 1, [{ dx: 0, dz: 20 }]), -1)
console.log('peril ok')

// ---- Step 31: perils and tokens ----
{
  const { PERIL, perilOutcome, headStomp, takeToken, TURN_MODES, tokenCap, perilAnswer } = await import('./peril.ts')
  const none = { airborne: false, dodging: false, dodgeDot: NaN, blocking: false }
  const block = { ...none, blocking: true }
  const jump = { ...none, airborne: true }
  const side = { ...none, dodging: true, dodgeDot: 0 }
  const fwd = { ...none, dodging: true, dodgeDot: 0.9 }
  const back = { ...none, dodging: true, dodgeDot: -0.9 }
  // every kind: a block takes the whole blow
  for (const k of ['thrust', 'sweep', 'grab', 'storm'] as const) assert.equal(perilOutcome(k, block), 'hit', k)
  // thrust: Read Counter forward, sidestep avoids, a back dodge or a jump does not
  assert.equal(perilOutcome('thrust', fwd), 'countered')
  assert.equal(perilOutcome('thrust', side), 'avoided')
  assert.equal(perilOutcome('thrust', back), 'hit')
  assert.equal(perilOutcome('thrust', jump), 'hit')
  // sweep: only a jump
  assert.equal(perilOutcome('sweep', jump), 'avoided')
  assert.equal(perilOutcome('sweep', side), 'hit')
  // grab: side dodge or jump
  assert.equal(perilOutcome('grab', side), 'avoided')
  assert.equal(perilOutcome('grab', jump), 'avoided')
  assert.equal(perilOutcome('grab', fwd), 'hit')
  // storm: jump = redirect, roll out
  assert.equal(perilOutcome('storm', jump), 'countered')
  assert.equal(perilOutcome('storm', back), 'avoided')
  assert.equal(perilOutcome('storm', none), 'hit')
  // head stomp
  assert.equal(headStomp(0.3, 1.5, true), true)
  assert.equal(headStomp(0.5, 1.5, true), false)
  assert.equal(headStomp(0.3, 3, true), false)
  assert.equal(headStomp(0.3, 1.5, false), false)
  assert.equal(PERIL.warn, 0.6)
  assert.equal(perilAnswer('sweep'), 'jump')
  assert.equal(perilAnswer('grab'), 'sidestep')
  // tokens: samurai 2 at once, a third waits until one runs out
  const h = new Map<number, number>()
  assert.equal(tokenCap('recruit'), 1)
  assert.equal(takeToken(h, 1, 0, 'samurai'), true)
  assert.equal(takeToken(h, 2, 0.1, 'samurai'), true)
  assert.equal(takeToken(h, 3, 0.2, 'samurai'), false)
  assert.equal(takeToken(h, 1, 0.3, 'samurai'), true) // a holder keeps its token
  assert.equal(takeToken(h, 3, 1.05, 'samurai'), true) // id 2's ran out at 1.0
  assert.equal(takeToken(new Map([[9, 5]]), 4, 0, 'recruit'), false)
  // the open battles take turns too; Last Stand and the fortress are meant to swarm
  assert.ok(TURN_MODES.includes('siege') && TURN_MODES.includes('conquest') && !TURN_MODES.includes('stand') && !TURN_MODES.includes('assault'))
  console.log('perils ok')
}
