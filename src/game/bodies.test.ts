import assert from 'node:assert/strict'
import { BODY, bodyGone, bodySink } from './bodies.ts'

// lies still, then sinks smoothly, then is gone
assert.equal(bodySink(0), 0)
assert.equal(bodySink(BODY.stay), 0)
assert.ok(bodySink(BODY.stay + 0.3) > 0)
assert.ok(bodySink(BODY.stay + 0.3) < bodySink(BODY.stay + 0.9))
assert.equal(bodySink(BODY.stay + BODY.sink), BODY.depth)
assert.equal(bodySink(99), BODY.depth)
assert.ok(!bodyGone(BODY.stay + BODY.sink - 0.01))
assert.ok(bodyGone(BODY.stay + BODY.sink))
// the plan: bodies stay about 4 s; the death fall (react.ts, ~1 s) is over well before they sink
assert.ok(BODY.stay >= 3 && BODY.stay <= 5)

console.log('bodies tests passed')
