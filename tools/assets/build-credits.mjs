// sources.json -> public/credits.json (the in-game Credits screen reads it; small, no tracking).
// Dev only (realism upgrade, Stage 1). Run after adding assets: node tools/assets/build-credits.mjs
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, readSources } from './lib.mjs'

const s = readSources()
const groups = new Map()
// only assets that ship files (a fetched set not processed yet is not in the game)
for (const a of s.assets.filter((x) => x.files.length)) {
  const key = `${a.source}|${a.author}|${a.license}`
  const g = groups.get(key) || { source: a.source, author: a.author, license: a.license, url: a.url, ai: false, names: [] }
  g.names.push(a.name)
  g.ai = g.ai || !!a.aiAssisted
  groups.set(key, g)
}
const credits = [...groups.values()]
  .sort((a, b) => (a.license === b.license ? a.source.localeCompare(b.source) : a.license.startsWith('CC-BY') ? -1 : 1))
  .map((g) => ({
    by: g.author,
    from: g.source,
    license: g.license,
    what: g.names.sort().join(', '),
    // a single asset links to its page; a group links to the source
    url: g.names.length === 1 ? g.url : '',
    ai: g.ai || undefined,
  }))
const out = path.join(ROOT, 'public/credits.json')
fs.writeFileSync(out, JSON.stringify({ credits }) + '\n')
console.log(`public/credits.json: ${credits.length} lines from ${s.assets.length} assets`)
