// The IP audit's list, fresh for the commit you are on. From the repository's root, after `npm ci`:
//   node docs/elemental-bases/ip-audit/audit.mjs            write FINDINGS.csv beside this file, print the counts
//   node docs/elemental-bases/ip-audit/audit.mjs --screen   also print every line a player can read
//   node docs/elemental-bases/ip-audit/audit.mjs --strict   also fail while one is left (for the launch check)
// It runs docs/ip-audit/scan.mjs in a throw-away worktree of HEAD (that script writes beside itself), so only what is
// committed is read. Then it adds what that scan passes over: "kingdom" in the game's texts, plain "bend" in comments
// and papers, and names of picture files. What to write instead comes from safe.mjs.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { place, safe } from './safe.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '../../..')
const run = (cmd, args, cwd = ROOT) => execFileSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 1 << 26 })
/** The audits themselves are full of the words. */
const OURS = /^docs\/(?:elemental-bases\/)?ip-audit\//

function cells(line) {
  return [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => m[1]?.replace(/""/g, '"') ?? m[2])
}

const base = mkdtempSync(join(tmpdir(), 'eb-ip-'))
const tree = join(base, 'tree')
const rows = []
try {
  run('git', ['worktree', 'add', '-q', '--detach', tree, 'HEAD'])
  symlinkSync(join(ROOT, 'node_modules'), join(tree, 'node_modules'))
  run('node', ['docs/ip-audit/scan.mjs'], tree)
  for (const l of readFileSync(join(tree, 'docs/ip-audit/FINDINGS.csv'), 'utf8').trim().split('\n').slice(1)) {
    const [where, group, file, line, found, instead, text] = cells(l)
    if (!OURS.test(file)) rows.push({ where, group, file, line: line || 'name', found, instead, text })
  }
  const had = new Set(rows.map((r) => `${r.file}:${r.line}`))
  const papers = /^(?:tools|docs|ai-team|\.claude)\/|^[^/]+\.(?:md|command)$|\.test\.m?ts$/
  for (const file of run('git', ['ls-files'], tree).split('\n')) {
    if (!file || OURS.test(file) || file.endsWith('package-lock.json')) continue
    const named = /[A-Za-z0-9-]*bend[a-z]*[A-Za-z0-9-]*/i.exec(file.split('/').pop())
    if (named && !had.has(`${file}:name`)) rows.push({ where: papers.test(file) ? 'tools and papers' : 'file name', group: 'bend', file, line: 'name', found: named[0], text: '' })
    if (!/\.(?:ts|js|mjs|cjs|py|md|css|html|json|txt|webmanifest|glsl|sh|yml)$/.test(file)) continue
    readFileSync(join(tree, file), 'utf8').split('\n').forEach((text, i) => {
      const k = !papers.test(file) && /\bkingdoms?\b/i.exec(text)
      if (k) rows.push({ where: /^\s*(?:\/\/|\*|\/\*)/.test(text) ? 'comment' : 'on screen', group: 'kingdom', file, line: String(i + 1), found: k[0], text })
      const b = /(?<![\w-])bends?(?![\w-])/i.exec(text)
      if (b && !had.has(`${file}:${i + 1}`)) rows.push({ where: papers.test(file) ? 'tools and papers' : 'comment', group: 'plain', file, line: String(i + 1), found: b[0], text })
    })
  }
} finally {
  try { run('git', ['worktree', 'remove', '--force', tree]) } catch { /* never made */ }
  rmSync(base, { recursive: true, force: true })
}

const RANK = ['on screen', 'shipped name', 'id', 'code', 'file name', 'comment', 'tools and papers']
const byWord = new Map()
for (const r of rows) {
  r.where = place(r)
  r.instead = safe(r)
  const key = [r.where, r.group, r.file, r.found].join('\t')
  const one = byWord.get(key) ?? byWord.set(key, { ...r, lines: [] }).get(key)
  if (!one.lines.includes(r.line)) one.lines.push(r.line)
}
const list = [...byWord.values()].sort((a, b) => RANK.indexOf(a.where) - RANK.indexOf(b.where) || (a.file < b.file ? -1 : a.file > b.file ? 1 : a.found < b.found ? -1 : 1))
const cell = (s) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)
writeFileSync(join(HERE, 'FINDINGS.csv'), ['where,group,file,found,instead,lines', ...list.map((r) => [r.where, r.group, r.file, r.found, r.instead, r.lines.join(' ')].map(cell).join(','))].join('\n') + '\n')

const groups = ['show', 'kingdom', 'move', 'bend', 'plain', 'game']
console.log(`${run('git', ['rev-parse', '--short', 'HEAD']).trim()}\n${'where'.padEnd(18)}${groups.map((g) => g.padStart(9)).join('')}    files`)
for (const w of RANK) {
  const here = rows.filter((r) => r.where === w)
  console.log(w.padEnd(18) + groups.map((g) => String(here.filter((r) => r.group === g).length).padStart(9)).join('') + String(new Set(here.map((r) => r.file)).size).padStart(9))
}
console.log(`${rows.length} findings in ${new Set(rows.map((r) => r.file)).size} files`)
const screen = rows.filter((r) => r.where === 'on screen')
if (process.argv.includes('--screen')) for (const r of screen) console.log(`${r.file}:${r.line}  ${r.found} -> ${r.instead}`)
if (process.argv.includes('--strict') && screen.length) process.exitCode = 1
