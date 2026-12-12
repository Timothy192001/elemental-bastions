import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { FLIPBOOK_ATLAS, atlasCells, atlasSize } from './flipbook-atlas.ts'

// the layout of look-and-move's coded atlas (fx.ts FLIPBOOK): 4 x 4 cells of 128 px
assert.equal(atlasSize(), 512)
assert.deepEqual(atlasCells('disc'), [0])
assert.deepEqual(atlasCells('smoke'), [1, 2, 3, 4, 5, 6, 7])
assert.deepEqual(atlasCells('flame'), [8, 9, 10, 11, 12, 13, 14, 15])
// every cell used once, none past the grid
const all = [...atlasCells('disc'), ...atlasCells('smoke'), ...atlasCells('flame')]
assert.equal(new Set(all).size, all.length)
assert.ok(all.every((c) => c >= 0 && c < FLIPBOOK_ATLAS.cells ** 2))

// the picture is there, small (phone), a WebP, and recorded with its licence
const file = 'public' + FLIPBOOK_ATLAS.file.slice(1)
assert.ok(statSync(file).size < 120 * 1024)
assert.ok(readFileSync(file, 'utf8').startsWith('RIFF'))
assert.ok(readFileSync('tools/assets/sources.json', 'utf8').includes('"fx/flipbook.webp"'))

console.log('flipbook-atlas tests passed')
