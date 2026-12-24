// node docs/elemental-bases/ip-audit/safe.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BANNED, place, safe } from './safe.mjs'

const s = (group, found, where) => safe({ group, found, where, instead: 'Gale Orb' })
assert.equal(s('bend', 'BendWorld', 'code'), 'WieldWorld')
assert.equal(s('bend', 'BEND_MOVES', 'code'), 'WIELD_MOVES')
assert.equal(s('bend', 'bending_anims', 'shipped name'), 'wield_anims')
assert.equal(s('bend', 'benders', 'on screen'), 'warriors')
assert.equal(s('show', 'water bender', 'comment'), 'Tide warrior')
assert.equal(s('show', 'Fire bending', 'shipped name'), 'Flame arts')
assert.equal(place({ where: 'id', found: 'Bend', file: 'x.ts', text: "addLine('Bend:', 'Hold" }), 'on screen')

// no replacement in the list may be a banned word itself (the one kept word aside)
const rows = readFileSync(new URL('./FINDINGS.csv', import.meta.url), 'utf8').trim().split('\n').slice(1)
assert.ok(rows.length > 1000)
for (const r of rows) {
  const instead = r.match(/(?:"(?:[^"]|"")*"|[^,]*)(?:,|$)/g)[4]
  assert.ok(instead.length > 1, `no replacement: ${r}`)
  assert.ok(!BANNED.test(instead), `a banned word as replacement: ${r}`)
}
console.log(`safe.test.mjs: ok (${rows.length} rows)`)
