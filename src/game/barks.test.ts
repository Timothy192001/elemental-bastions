// Tests for barks.ts (node --experimental-strip-types)
import assert from 'node:assert/strict'
import { BARK, bedCount, cancelBark, newBarks, normalizeChatter, pickBark, voiceKind, type BarkAsk } from './barks.ts'

function ask(o: Partial<BarkAsk> = {}): BarkAsk {
  return { event: 'push', side: 'ally', seed: 1, now: 10, dist: 10, chatter: 'lots', roll: 0, pick: 0, ...o }
}

// a push makes someone shout a push line, with the war cry to fall back on
{
  const st = newBarks()
  const r = pickBark(st, ask())
  assert.ok(r)
  assert.ok((BARK.rules.push.ally as readonly string[]).includes(r!.line))
  assert.equal(r!.fallback, 'warCry')
}
// chatter off: silence; too far: silence; a failed roll: silence
assert.equal(pickBark(newBarks(), ask({ chatter: 'off' })), null)
assert.equal(pickBark(newBarks(), ask({ dist: 500 })), null)
assert.equal(pickBark(newBarks(), ask({ roll: 0.99 })), null)

// sparse: the same speaker waits, the field waits a moment, the same line waits
{
  const st = newBarks()
  assert.ok(pickBark(st, ask({ seed: 1, now: 10 })))
  assert.equal(pickBark(st, ask({ seed: 1, now: 11, event: 'hurt' })), null, 'speaker gap')
  assert.equal(pickBark(st, ask({ seed: 2, now: 10.2, event: 'hurt' })), null, 'field gap')
  assert.ok(pickBark(st, ask({ seed: 2, now: 11.5, event: 'hurt' })), 'someone else, a moment later')
  assert.equal(pickBark(st, ask({ seed: 3, now: 12.5, event: 'push' })), null, 'the same push line too soon')
  assert.ok(pickBark(st, ask({ seed: 3, now: 12.5, event: 'push', pick: 0.99 })), 'another push line is fine')
}
// big moments get through a busy field
{
  const st = newBarks()
  assert.ok(pickBark(st, ask({ seed: 1, now: 10 })))
  assert.ok(pickBark(st, ask({ seed: 2, now: 10.1, event: 'gateOpen' })))
}
// some chatter: fewer shouts than lots
{
  let some = 0
  let lots = 0
  for (let i = 0; i < 200; i++) {
    const roll = i / 200
    if (pickBark(newBarks(), ask({ roll, chatter: 'some' }))) some++
    if (pickBark(newBarks(), ask({ roll, chatter: 'lots' }))) lots++
  }
  assert.ok(some < lots && some > 0)
}
// a side with no lines for it stays quiet (the foe does not revive the player's heroes)
assert.equal(pickBark(newBarks(), ask({ event: 'revive', side: 'foe' })), null)
// cancel: nothing played, the speaker may try again
{
  const st = newBarks()
  const r = pickBark(st, ask({ event: 'hurt', now: 10 }))!
  cancelBark(st, 1, r.line)
  assert.ok(pickBark(st, ask({ event: 'hurt', now: 11 })))
}
// voices
assert.equal(voiceKind({ hero: false, legion: 'warlord', playerSide: false }), 'warlord')
assert.equal(voiceKind({ hero: false, legion: 'brute', playerSide: false }), 'brute')
assert.equal(voiceKind({ hero: true, legion: null, playerSide: true }), 'hero')
assert.equal(voiceKind({ hero: false, legion: null, playerSide: true }), 'ally')
assert.equal(voiceKind({ hero: false, legion: 'raider', playerSide: false }), 'foe')
// the battle bed's count
assert.deepEqual(bedCount([{ d: 5 }, { d: 19 }, { d: 40 }, { d: 300 }]), { near: 2, far: 1 })
assert.equal(normalizeChatter('x'), 'lots')
assert.equal(normalizeChatter('some'), 'some')

console.log('barks tests passed')
