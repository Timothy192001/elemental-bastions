// Finds words of other people's franchises, with file and line, and says where each stands: on screen, in a file name
// or id that ships, in code, in a comment. Writes FINDINGS.csv and BY_FILE.md beside itself. From the repository's root:
//   node docs/ip-audit/scan.mjs            write both and print the counts
//   node docs/ip-audit/scan.mjs --strict   also end with an error while anything stands on screen or names a franchise
// Reads only what git knows (`git ls-files`). IP_AUDIT.md explains the groups and what to put instead.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '../..')
const ts = createRequire(join(ROOT, 'package.json'))('typescript')

/** The show itself: names, places, phrases. ("nation" for one of the four cities is its wording too.) */
const SHOW = /\bavatar(?:s|-style)?\b|\b(?:air|fire|water|earth|metal|lava|blood|sand)[- ]?bend(?:er|ers|ing|s)?\b|\b(?:korra|aang|katara|sokka|zuko|toph|azula|iroh|ozai|appa|momo|sozin|kyoshi|kuvira)\b|\bba sing se\b|\bomashu\b|\bfire nation\b|\bearth[- ]kingdom\b|\bearth[- ]nation\b|\bwater tribes?\b|\bair (?:nomads?|temples?)\b|\bagni kai\b|\bwhite lotus\b|\bdai li\b|\bpro-?bending\b|\blion turtles?\b|\bnations?(?:'s?)?\b|\bnickelodeon\b/gi
/** A move that is the show's own invention by name. */
const MOVE = /\bair[-_. ]?scooters?\b|\bscooters?\b/gi
/** Other games, named as models for a rule or a look. */
const GAMES = /\b(?:sekiro|ghosts? of (?:tsushima|yotei)|nioh(?: 2)?|sifu|nine sols|wo long|absolver|for honor|ninja gaiden|shinobi (?:art|iii)|naruto(?: ultimate ninja storm)?|mortal kombat(?: 1)?|mk1|tekken(?: 8)?|street fighter(?: 6)?|sf6|super smash bros|genshin(?: impact)?|star wars|battlefront(?: ii)?|bloodborne|zelda|overwatch|state of decay(?: 3)?|battlefield)\b/gi
/** The craft word and everything built on it. */
const BEND = /[A-Za-z0-9_]*bend[A-Za-z0-9_]*/gi
/** ... but not a thing that curves: elbows, wind in grass, light in water, a word that only holds the letters. */
const CURVES = /^(?:ARM_BEND|armBend|limbEnd|jumpBend|bendLo|bendHi|bendMat|bendA|uBend|windBend|ebWindBend|unbend|bendy|backbend|kneeBend|elbowBend)$/

// on screen and in comments
const clean = { bender: 'warrior', benders: 'warriors', bending: 'elemental arts', Bender: 'Warrior', Benders: 'Warriors', Bending: 'Elemental arts' }
function instead(word, group, where) {
  if (group === 'move') return /[_.-]/.test(word) ? word.replace(/air([-_.])scooter/i, (_, s) => `gale${s}orb`) : /^air/i.test(word) ? 'Gale Orb' : 'Orb'
  if (group === 'game') return 'say the rule without the name'
  if (group === 'show') {
    if (/nation/i.test(word) && !/fire|earth/i.test(word)) return 'city / bastion'
    const el = /^(air|fire|water|earth)/i.exec(word)?.[1].toLowerCase()
    const own = { air: 'Gale', fire: 'Flame', water: 'Tide', earth: 'Stone' }[el]
    if (own && /bend/i.test(word)) return `${own} warrior / ${own} arts`
    if (own) return `${own} bastion`
    return 'take out'
  }
  if (clean[word] && where !== 'code' && where !== 'id') return clean[word]
  if (/^bends?$/i.test(word) && where !== 'code' && where !== 'id') return 'shape / throw / move'
  // code: BendWorld -> CraftWorld, bendEl -> craftEl, BEND_MOVES -> CRAFT_MOVES, bending-run -> craft-run ("craft" is
  // free in src/ today; "art" is not: ART, ART_FX, castArt are the older Art button)
  return word.replace(/BENDING|BENDER|BENDS|BEND/g, 'CRAFT').replace(/Bending|Benders?|Bends?/g, 'Craft').replace(/bending|benders?|bends?/g, 'craft')
}

const SKIP = /^(?:docs\/ip-audit\/|docs\/LICENSES\.md$|package-lock\.json$|storefront\/(?:capacitor\/package-lock\.json|web-portals\/listing\.mjs)$)|\.(?:jpg|png|webp|mp3|mp4|skill)$/
const rows = []
const files = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\0').filter(Boolean)

function words(text) {
  const out = []
  for (const [group, rx] of [['show', SHOW], ['move', MOVE], ['game', GAMES], ['bend', BEND]]) {
    for (const m of text.matchAll(rx)) {
      if (group === 'bend' && (CURVES.test(m[0]) || /^[A-Z]?[a-z]*bEnd/.test(m[0]))) continue
      if (group === 'show' && /[a-z]Bend/.test(m[0])) continue // fireBend(): a name in code, counted with the craft word
      if (m[0] === 'battlefield') continue
      // (what an earlier group took is not counted again)
      if (out.some((o) => m.index < o.at + o.word.length && m.index + m[0].length > o.at)) continue
      out.push({ at: m.index, word: m[0], group })
    }
  }
  return out
}

/** For .ts: what every character stands in ('comment', 'screen', 'id', 'shader', else code). */
function lay(file, text) {
  const kinds = []
  const src = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
  const seen = new Set()
  const comments = (at, end) => {
    for (const c of [...(ts.getLeadingCommentRanges(text, at) ?? []), ...(ts.getTrailingCommentRanges(text, end) ?? [])]) {
      if (!seen.has(c.pos)) kinds.push([c.pos, c.end, 'comment'])
      seen.add(c.pos)
    }
  }
  const visit = (n) => {
    if (n.getChildCount(src) === 0) comments(n.getFullStart(), n.getEnd())
    if (ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) {
      const s = n.text
      const css = /\{[^}]*:[^}]*\}|@media|#ebe-/.test(s)
      const glsl = /\b(?:vec[234]|float|uniform|mat3)\b/.test(s)
      const file = ts.isImportDeclaration(n.parent) || ts.isExportDeclaration(n.parent) || /^\.{0,2}\/|\.(?:ts|glb|json)$/.test(s)
      // words for people: a space or a capital with nothing technical about it, and not a list a parser matches with |
      const spoken = !css && !glsl && !file && !/[|_]/.test(s) && (/\s/.test(s) || /^[A-Z][a-z]+$/.test(s))
      kinds.push([n.getStart(src), n.getEnd(), glsl ? 'shader' : spoken || (/<(?:p|div|b|span|button)\b/.test(s) && !css) ? 'screen' : 'id'])
    }
    ts.forEachChild(n, visit)
  }
  visit(src)
  // (forEachChild leaves punctuation out: comments before a closing bracket)
  const scan = (n) => n.getChildren(src).forEach((c) => { comments(c.getFullStart(), c.getEnd()); scan(c) })
  scan(src)
  return (at) => {
    let best = 'code'
    let size = Infinity
    for (const [a, b, k] of kinds) if (at >= a && at < b && b - a < size) [best, size] = [k, b - a]
    return best
  }
}

const LAB = /^(?:tools|docs|ai-team|\.claude)\/|^[^/]+\.(?:md|command)$|\.test\.ts$/
for (const f of files) {
  if (SKIP.test(f)) continue
  for (const w of words(f.replace(/\.[^.]+$/, ''))) {
    rows.push({ file: f, line: 0, ...w, where: LAB.test(f) ? 'tools and papers' : f.startsWith('public/') ? 'shipped name' : 'file name', text: '(the file\'s own name)' })
  }
  let text
  if (f.endsWith('.glb')) {
    // the names inside a model: scenes, animations, nodes
    const b = readFileSync(join(ROOT, f))
    text = JSON.stringify(JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8')))
    for (const w of new Map(words(text).map((x) => [x.word, x])).values()) {
      rows.push({ file: f, line: 0, ...w, where: LAB.test(f) ? 'tools and papers' : 'shipped name', text: '(a name inside the model file)' })
    }
    continue
  }
  text = readFileSync(join(ROOT, f), 'utf8')
  const found = words(text)
  if (!found.length) continue
  const kind = /\.ts$/.test(f) && !LAB.test(f) ? lay(f, text) : null
  const starts = [0]
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) starts.push(i + 1)
  for (const w of found) {
    let lo = 0
    let hi = starts.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (starts[mid] <= w.at) lo = mid
      else hi = mid - 1
    }
    const line = text.slice(starts[lo], (starts[lo + 1] ?? text.length + 1) - 1)
    const k = kind?.(w.at)
    // a plain "bend" in a comment or a shader is nearly always a knee, a stalk or a ray of light
    if (w.group === 'bend' && /^bends?$/i.test(w.word) && (k === 'shader' || k === 'comment' || LAB.test(f))) continue
    const where = LAB.test(f) ? 'tools and papers' : k === 'screen' ? 'on screen' : k === 'comment' ? 'comment' : k === 'id' ? 'id' : f.startsWith('public/') ? (/\.json$/.test(f) ? 'shipped name' : 'comment') : /\.(?:css|html)$/.test(f) ? 'id' : 'code'
    const from = Math.max(0, w.at - starts[lo] - 60)
    rows.push({ file: f, line: lo + 1, ...w, where, text: line.slice(from, from + 140).trim() })
  }
}

const RANK = ['on screen', 'shipped name', 'id', 'code', 'file name', 'comment', 'tools and papers']
rows.sort((a, b) => RANK.indexOf(a.where) - RANK.indexOf(b.where) || (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line || a.at - b.at))
const cell = (s) => (/[",\n]/.test(String(s)) ? `"${String(s).replace(/"/g, '""')}"` : s)
// one row a word a line
const once = [...new Map(rows.map((r) => [`${r.file}:${r.line}:${r.word}`, r])).values()]
writeFileSync(join(HERE, 'FINDINGS.csv'), ['where,group,file,line,found,instead,text', ...once.map((r) => [r.where, r.group, r.file, r.line || '', r.word, instead(r.word, r.group, r.where), r.text].map(cell).join(','))].join('\n') + '\n')

// the same by file, for whoever does the renaming
const by = new Map()
for (const r of once) {
  const f = by.get(r.file) ?? by.set(r.file, new Map()).get(r.file)
  const lines = f.get(r.where) ?? f.set(r.where, new Set()).get(r.where)
  lines.add(r.line || 'name')
}
const md = ['# Every file and line, by file', '', 'Written by `scan.mjs`; do not edit. `name`: the file\'s own name, or a name inside a model. The words themselves and what to put instead are in `FINDINGS.csv`.', '', '| File | Where | Lines |', '| --- | --- | --- |']
for (const f of [...by.keys()].sort()) for (const [where, lines] of by.get(f)) md.push(`| \`${f}\` | ${where} | ${[...lines].join(', ')} |`)
writeFileSync(join(HERE, 'BY_FILE.md'), `${md.join('\n')}\n`)

const table = {}
for (const r of once) (table[r.where] ??= { show: 0, move: 0, bend: 0, game: 0, files: new Set() })[r.group]++, table[r.where].files.add(r.file)
console.log('where               show  move   bend  games  files')
for (const w of RANK) if (table[w]) console.log(w.padEnd(18), ...['show', 'move', 'bend', 'game'].map((g) => String(table[w][g]).padStart(5)), String(table[w].files.size).padStart(6))
console.log(`${once.length} findings in ${new Set(once.map((r) => r.file)).size} files: docs/ip-audit/FINDINGS.csv`)
if (process.argv.includes('--strict') && once.some((r) => r.where === 'on screen' || (r.group === 'show' && r.where !== 'tools and papers' && r.word !== 'avatars'))) process.exitCode = 1
