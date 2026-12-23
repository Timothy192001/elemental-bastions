import assert from 'node:assert/strict'
import { BOOT_ORDER, LOAD, LOAD_TIPS, MATCH_ORDER, SHOWCASE, SHOWCASE_LENGTH, barShare, captainsFor, openingShot, pickTip, settleWaited, settled, stageShare } from './load-plan.ts'

// the stages run up the bar in order, from near 0 to 1
for (const [plan, order] of [[LOAD.boot, BOOT_ORDER], [LOAD.match, MATCH_ORDER]] as const) {
  let last = -1
  for (const s of order as readonly string[]) {
    const v = (plan as Record<string, number>)[s]
    assert.ok(v > last && v <= 1, `${s} ${v}`)
    last = v
  }
  assert.equal(last, 1)
}
assert.equal(stageShare(LOAD.boot, BOOT_ORDER, 'captains', 0), LOAD.boot.captains)
assert.equal(stageShare(LOAD.boot, BOOT_ORDER, 'captains', 1), LOAD.boot.shaders)
const mid = stageShare(LOAD.match, MATCH_ORDER, 'captains', 0.5)
assert.ok(mid > LOAD.match.captains && mid < LOAD.match.forms)
assert.equal(stageShare(LOAD.match, MATCH_ORDER, 'done', 0.3), 1)
assert.equal(stageShare(LOAD.match, MATCH_ORDER, 'captains', 7), LOAD.match.forms)

// the bar never goes backwards
assert.equal(barShare(0.5, 0.3), 0.5)
assert.equal(barShare(0.5, 0.7), 0.7)
assert.equal(barShare(0.5, 3), 1)

// lifting: captains first, then a few smooth frames; the cap always lifts it
const v = { pending: 1, frames: 10, lastMs: 16, waited: 2 }
assert.equal(settled(v), false)
assert.equal(settled({ ...v, pending: 0, frames: 1 }), false)
assert.equal(settled({ ...v, pending: 0 }), true)
assert.equal(settled({ ...v, pending: 0, lastMs: 400 }), false)
assert.equal(settled({ ...v, pending: 0, lastMs: 400, frames: LOAD.settleMax }), true)
assert.equal(settled({ ...v, pending: 3, waited: LOAD.matchCap }), true)
assert.equal(settled({ ...v, pending: 0, lastMs: 400, quiet: LOAD.settleQuiet - 0.1 }), false)
assert.equal(settled({ ...v, pending: 0, lastMs: 400, quiet: LOAD.settleQuiet }), true)

// a quick start counts as it is; after slow downloads the first frames still get their few seconds, and no more
assert.equal(settleWaited(10, 2), 10)
for (const late of [LOAD.matchCap, 45, 90]) {
  assert.ok(!settled({ ...v, pending: 0, lastMs: 400, quiet: 0.5, waited: settleWaited(late, 0.5) }))
  assert.ok(settled({ ...v, pending: 1, waited: settleWaited(late, LOAD.settleQuiet + 1) }))
}

// which captains a match waits for
assert.deepEqual(captainsFor(true, 'earth', 'fire', ['earth', 'fire', 'water', 'air']), ['earth', 'fire'])
assert.deepEqual(captainsFor(true, 'earth', 'earth', ['earth', 'fire']), ['earth'])
assert.deepEqual(captainsFor(false, 'earth', null, ['earth', 'fire', 'water', 'air']), ['earth', 'fire', 'water', 'air'])

// tips
assert.equal(pickTip(0), LOAD_TIPS[0])
assert.equal(pickTip(0.9999), LOAD_TIPS[LOAD_TIPS.length - 1])
assert.equal(pickTip(1), LOAD_TIPS[LOAD_TIPS.length - 1])
for (const t of LOAD_TIPS) assert.ok(t.length > 10 && t.length < 120)

// the film: the page's own copy of the times, its pictures and captions agree with the plan
const { readFileSync } = (await import('node:fs' as string)) as { readFileSync(path: URL): Uint8Array }
const page = new TextDecoder().decode(readFileSync(new URL('../../index.html', import.meta.url)))
assert.deepEqual(JSON.parse(/var AT = (\[[^\]]*\])/.exec(page)![1]), [...SHOWCASE.map((s) => s.at), SHOWCASE_LENGTH])
assert.deepEqual([...page.matchAll(/class="ebl-still"[^>]*src="\.\/loading\/(\w+)\.webp"/g)].map((m) => m[1]), SHOWCASE.map((s) => s.id))
assert.equal([...page.matchAll(/<p style="--c: /g)].length, SHOWCASE.length)
for (const s of SHOWCASE) readFileSync(new URL(`../../public/loading/${s.id}.webp`, import.meta.url))
// it opens on the player's own element
for (const el of ['earth', 'water', 'fire', 'air']) assert.equal(SHOWCASE.find((s) => s.at === openingShot(el))!.el, el)
assert.equal(openingShot('nobody'), 0)

console.log('load-plan tests passed')
