import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { EXTRA_CLIPS, getupPace } from './extra-clips.ts'
import { REACT } from './react.ts'

const file = 'public/models/rigged/captain_extra.glb'
const anims = 'public/models/rigged/captain_anims.glb'
// the glTF JSON chunk is plain ASCII at the front of the file
const text = readFileSync(file, 'utf8')
const json = text.slice(text.indexOf('{'), text.lastIndexOf('}', text.indexOf('BIN') > 0 ? text.indexOf('BIN') : text.length) + 1)
const names = (s: string) => [...s.matchAll(/"name":"([^"]+)"/g)].map((m) => m[1])

// every clip in the table is in the file
for (const c of EXTRA_CLIPS.names) assert.ok(json.includes(`"name":"${c}"`), `${c} in ${file}`)
assert.ok((EXTRA_CLIPS.names as readonly string[]).includes(EXTRA_CLIPS.getup.clip))

// same skeleton as the captains' clips: the bone names match (so the tracks bind)
const base = readFileSync(anims, 'utf8')
const baseNodes = names(base.slice(base.indexOf('"nodes"'), base.indexOf('"animations"')))
const ourNodes = names(json.slice(json.indexOf('"nodes"'), json.indexOf('"animations"')))
assert.ok(baseNodes.length > 60, 'captain skeleton read')
assert.deepEqual(ourNodes, baseNodes)

// the file stays small (budget: 1.5 MB a file; this one is meant to be tiny)
assert.ok(statSync(file).size < 300 * 1024)

// the get-up fits the rise: a sensible pace, never slow motion and never a blur
const { from, to } = EXTRA_CLIPS.getup
assert.ok(from >= 0 && to > from && to <= 1.6)
const pace = getupPace(REACT.down.rise)
assert.ok(pace >= 1 && pace <= 2.4, `get-up pace ${pace}`)
assert.equal(getupPace(0), 1)

// recorded with a licence (credits)
const sources = readFileSync('tools/assets/sources.json', 'utf8')
assert.ok(sources.includes('"models/rigged/captain_extra.glb"'))

console.log('extra-clips tests passed')
