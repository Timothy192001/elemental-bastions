// Every model, texture and effect file the game ships has a source record with a licence the game may use
// (realism upgrade, Stage 1). Fails when a file is added without running tools/assets/fetch.mjs / process.mjs.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { type AssetRecord, licenceProblems, missingFiles, needsRecord, uncredited } from './asset-rules.ts'
import { publicFiles, sourceRecords } from './asset-files.ts'
import { creditText } from './credits-panel.ts'

const rec = (over: Partial<AssetRecord>): AssetRecord => ({
  id: 'x:a', name: 'A', author: 'Someone', source: 'Somewhere', url: 'https://example.org/a', license: 'CC0-1.0', fetched: '2026-12-11', aiAssisted: false, files: [], ...over,
})

// the rules on made-up records
assert.ok(needsRecord('models/japan/keep.glb'))
assert.ok(needsRecord('textures/real/roof/roof_col_512.webp'))
assert.ok(!needsRecord('textures/LICENSE.txt'), 'licence notes need no record')
assert.ok(!needsRecord('icons/icon-192.png'), 'own icons need no record')
assert.deepEqual(uncredited(['models/a.glb', 'models/b.glb', 'models/LICENSE.txt'], [rec({ files: ['models/a.glb'] })]), ['models/b.glb'])
assert.deepEqual(missingFiles(['models/a.glb'], [rec({ files: ['models/a.glb', 'models/gone.glb'] })]), ['models/gone.glb'])
assert.equal(licenceProblems([rec({})]).length, 0)
assert.equal(licenceProblems([rec({ license: 'CC-BY-NC-4.0' })]).length, 2, 'NC is refused')
assert.equal(licenceProblems([rec({ license: '' })]).length, 1, 'no licence is refused')
assert.equal(licenceProblems([rec({ license: 'CC-BY-4.0', url: '' })]).length, 1, 'CC BY needs a page')
assert.equal(creditText({ by: 'Q', from: 'Quaternius', license: 'CC0-1.0', what: 'Clips' }), 'Clips by Q (Quaternius), CC0 (public domain)')
assert.match(creditText({ by: 'S', from: '3D Assets', license: 'CC0-1.0', what: 'Keep', ai: true }), /AI-assisted/)

// the real files
const files = publicFiles().map((f) => f.path)
const records = sourceRecords()
const ids = records.map((r) => r.id)
assert.equal(new Set(ids).size, ids.length, 'record ids are unique')
assert.deepEqual(uncredited(files, records), [], 'files under public/models, public/textures or public/fx with no record in tools/assets/sources.json')
assert.deepEqual(missingFiles(files, records), [], 'records pointing at files that are not in public/')
assert.deepEqual(licenceProblems(records), [])
// the Credits screen's list is built from the records (node tools/assets/build-credits.mjs)
const credits = (JSON.parse(readFileSync('public/credits.json', 'utf8')) as { credits: { by: string; license: string; what: string }[] }).credits
for (const r of records.filter((x) => x.files.length)) assert.ok(credits.some((c) => c.what.includes(r.name) && c.by === r.author), `public/credits.json is missing ${r.id}: run node tools/assets/build-credits.mjs`)
for (const r of records.filter((x) => x.license.startsWith('CC-BY'))) assert.ok(credits.some((c) => c.license === r.license && c.what.includes(r.name)), `${r.id} is CC BY and must be on the Credits screen`)

console.log('credits ok')
