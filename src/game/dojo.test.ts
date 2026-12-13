import assert from 'node:assert/strict'
import { dojoRead, dojoStrip } from './dojo.ts'

const W = 0.18
const P = 0.067
assert.equal(dojoRead({ kind: 'parried', toPlayer: true, pressAgo: 0.03, note: 'PERFECT' }, W, P).line, 'PERFECT')
assert.equal(dojoRead({ kind: 'parried', toPlayer: true, pressAgo: 0.117, note: 'NORMAL' }, W, P).line, 'parry · 0.05 s early for PERFECT')
assert.equal(dojoRead({ kind: 'blocked', toPlayer: true, pressAgo: 0.3 }, W, P).line, 'block · 0.12 s too early to parry')
assert.equal(dojoRead({ kind: 'hit', toPlayer: true }, W, P).tone, 'miss')
assert.equal(dojoRead({ kind: 'hit', toPlayer: false, dmg: 46.4 }, W, P).line, 'hit · 46 damage')
assert.equal(dojoRead({ kind: 'peril-avoided', toPlayer: true }, W, P).tone, 'perfect')
// the mark: 0 at the blow, 1 at two windows before
assert.equal(dojoRead({ kind: 'parried', toPlayer: true, pressAgo: 0, note: 'PERFECT' }, W, P).mark, 0)
assert.equal(dojoRead({ kind: 'blocked', toPlayer: true, pressAgo: 1 }, W, P).mark, 1)
const s = dojoStrip(W, P)
assert.ok(Math.abs(s.parry - 0.5) < 1e-9)
assert.ok(s.perfect > 0 && s.perfect < s.parry)
console.log('dojo ok')
