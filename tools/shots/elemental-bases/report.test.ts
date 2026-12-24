// node --experimental-strip-types tools/shots/elemental-bases/report.test.ts
import assert from 'node:assert/strict'
import report from './report.cjs'

const { readLines, judge, summary, exitCode } = report
const job = { id: 'walk', area: 'Base walk', size: 'desktop' }

assert.deepEqual(readLines('noise\nPASS a b \r\nFAIL c\n  SKIP d\nPASSED x\nPASS\n'), [
  { result: 'PASS', what: 'a b' }, { result: 'FAIL', what: 'c' }, { result: 'SKIP', what: 'd' },
])
assert.equal(judge(job, 'PASS a\nSKIP b', 0).result, 'PASS')
assert.equal(judge(job, 'SKIP b', 0).result, 'SKIP')
assert.equal(judge(job, 'PASS a\nFAIL b', 1).result, 'FAIL')
// a FAIL line counts even when the script forgets its exit code
assert.equal(judge(job, 'PASS a\nFAIL b', 0).result, 'FAIL')
// passing lines do not hide a crash, a timeout or silence
assert.deepEqual(judge(job, 'PASS a\nError: boom', 1).failures, ['stopped with exit code 1: Error: boom'])
assert.deepEqual(judge(job, 'PASS a', 'timeout').failures, ['ran out of time'])
assert.deepEqual(judge(job, '', 0).failures, ['checked nothing'])

const good = judge(job, 'PASS a', 0)
const none = judge(job, 'SKIP later | step', 0)
const bad = judge(job, 'FAIL c', 1)
assert.equal(exitCode([good, none]), 0)
assert.equal(exitCode([good, bad]), 1)
assert.equal(exitCode([none]), 1)
assert.equal(exitCode([]), 1)
const text = summary([{ ...good, shots: ['a.jpg'], seconds: 2.4 }, none, bad])
assert.match(text, /QA: FAIL/)
assert.match(text, /1 passed, 1 failed, 1 skipped, 1 pictures/)
assert.match(text, /\| walk \| Base walk \| desktop \| PASS \| 1 \| 0 \| 0 \| 1 \| 2 \|/)
assert.match(text, /later \/ step/)
assert.match(summary([none]), /NOTHING CHECKED/)
console.log('qa report ok')
