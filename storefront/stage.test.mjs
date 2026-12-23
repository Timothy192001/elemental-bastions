// node --test storefront/stage.test.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { inflateRawSync } from 'node:zlib'
import { plistSet } from './capacitor/native.mjs'
import { png } from './capacitor/icons.mjs'
import { check, filesIn, options } from './stage.mjs'
import { checkListing } from './web-portals/listing.mjs'
import { zipFolder } from './web-portals/zip.mjs'

function folder(files) {
  const dir = mkdtempSync(join(tmpdir(), 'eb-store-'))
  for (const [f, text] of Object.entries(files)) {
    mkdirSync(join(dir, f, '..'), { recursive: true })
    writeFileSync(join(dir, f), text)
  }
  return dir
}
const GOOD = {
  'index.html': '<link href="./a/x.css"><script type="module" src="./a/x.js"></script><link rel="icon" href="data:image/svg+xml,x">',
  'a/x.css': 'p{background:url(../pic.webp)}', 'a/x.js': 'fetch("./models/m.glb");"http://www.w3.org/2000/svg"', 'pic.webp': 'x', 'models/m.glb': 'x',
}
const badIn = (more, o) => {
  const dir = folder({ ...GOOD, ...more })
  try {
    return check(dir, o).bad.join('\n')
  } finally {
    rmSync(dir, { recursive: true })
  }
}

test('a sound build passes, and what would break on a portal does not', () => {
  assert.equal(badIn({}), '')
  assert.match(badIn({ 'index.html': '<script src="/a/x.js"></script>' }), /absolute path/)
  assert.match(badIn({ 'index.html': '<img src="./gone.webp">' }), /not in the build/)
  assert.match(badIn({ 'index.html': '<img src="../pic.webp">' }), /outside the game/)
  assert.match(badIn({ 'a/x.css': 'p{background:url(/pic.webp)}' }), /absolute path/)
  assert.match(badIn({ 'a/x.js': 'fetch(`/models/${id}.glb`)' }), /absolute path/)
  assert.match(badIn({ 'a/x.js': 'new WebSocket("wss://duel.example.com")' }), /another host/)
  assert.match(badIn({ 'a/x.js.map': '{}' }), /left out/)
  assert.match(badIn({ 'Pic.webp': 'x' }), /upper and lower case/)
  const sdk = { 'index.html': '<script src="https://sdk.example.com/s.js"></script>' }
  assert.match(badIn(sdk), /another host/)
  assert.equal(badIn(sdk, { hosts: ['sdk.example.com'] }), '')
})

test('the zip holds the same bytes', () => {
  const dir = folder({ ...GOOD, 'long.txt': 'stone '.repeat(5000) })
  const out = join(dir, '..', `eb-${process.pid}.zip`)
  zipFolder(dir, filesIn(dir), out)
  const z = readFileSync(out)
  let at = 0
  let n = 0
  while (z.readUInt32LE(at) === 0x04034b50) {
    const [how, packed, name] = [z.readUInt16LE(at + 8), z.readUInt32LE(at + 18), z.readUInt16LE(at + 26)]
    const f = z.toString('utf8', at + 30, at + 30 + name)
    const body = z.subarray(at + 30 + name, at + 30 + name + packed)
    assert.deepEqual(how ? inflateRawSync(body) : Buffer.from(body), readFileSync(join(dir, f)), f)
    at += 30 + name + packed
    n++
  }
  assert.equal(n, 6)
  assert.equal(z.readUInt32LE(at), 0x02014b50)
  rmSync(out)
  rmSync(dir, { recursive: true })
})

test('Info.plist: a key is changed where it is, added where it is not, and twice is once', () => {
  const t = '<plist version="1.0">\n<dict>\n\t<key>A</key>\n\t<array>\n\t\t<string>x</string>\n\t</array>\n</dict>\n</plist>\n'
  const once = plistSet(plistSet(t, 'A', '<true/>'), 'B', '<false/>')
  assert.match(once, /<key>A<\/key>\n\t<true\/>\n\t<key>B<\/key>\n\t<false\/>\n<\/dict>/)
  assert.equal(plistSet(plistSet(once, 'A', '<true/>'), 'B', '<false/>'), once)
})

test('icons: the size asked for, no alpha channel for Apple; options; the listing', () => {
  const p = png(64, 32)
  assert.deepEqual([p.readUInt32BE(16), p.readUInt32BE(20), p[25]], [64, 32, 2])
  assert.equal(png(16, 16, { ground: 'round' })[25], 6)
  assert.deepEqual(options(['--portal', 'poki', '--reuse', '--out=x.zip']), { portal: 'poki', reuse: true, out: 'x.zip' })
  assert.deepEqual(checkListing(), [])
})

test('the bridge is plain script', () => {
  execFileSync(process.execPath, ['--check', new URL('./web-portals/portal-bridge.js', import.meta.url).pathname])
})
