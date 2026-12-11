// The realism upgrade's files stay inside Tim's size budget (rule 6: 12 MB in all, 1.5 MB a file unless agreed).
import assert from 'node:assert/strict'
import { ASSET_BUDGET, type AssetRecord, budgetProblems, newBytes, newFiles } from './asset-rules.ts'
import { publicFiles, sourceRecords } from './asset-files.ts'

const MB = 1024 * 1024
const rec = (id: string, stage: string | undefined, files: string[]): AssetRecord => ({
  id, name: id, author: 'a', source: 's', url: '', license: 'CC0-1.0', fetched: '2026-12-11', aiAssisted: false, stage, files,
})

// the rules on made-up files
const recs = [rec('old', 'existing', ['models/old.glb', 'models/shared.glb']), rec('new', 'realism-2', ['textures/real/a.webp', 'models/shared.glb', 'models/big.glb'])]
const fake = [
  { path: 'models/old.glb', bytes: 9 * MB },
  { path: 'models/shared.glb', bytes: 3 * MB },
  { path: 'textures/real/a.webp', bytes: 0.2 * MB },
  { path: 'models/big.glb', bytes: 2 * MB },
]
assert.deepEqual(newFiles(fake, recs).map((f) => f.path), ['textures/real/a.webp', 'models/big.glb'], 'existing and shared files are not new')
assert.equal(budgetProblems(fake, recs).length, 1, 'a 2 MB new file is over the per-file limit')
assert.equal(budgetProblems(fake, recs, { ...ASSET_BUDGET, oversize: { 'models/big.glb': 'agreed' } }).length, 0, 'an agreed file passes')
assert.equal(budgetProblems([{ path: 'textures/real/a.webp', bytes: 13 * MB }], recs, { ...ASSET_BUDGET, fileBytes: 20 * MB }).length, 1, 'the total is capped')

// the real files
const files = publicFiles()
const records = sourceRecords()
assert.deepEqual(budgetProblems(files, records), [])
console.log(`assets budget ok (realism files: ${(newBytes(files, records) / MB).toFixed(2)} MB of ${ASSET_BUDGET.totalNewBytes / MB} MB)`)
