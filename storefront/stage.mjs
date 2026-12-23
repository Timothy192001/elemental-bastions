// The web build a store gets: built fresh into its own folder, development files left out, checked. Used by
// web-portals/package-web-portal.mjs and capacitor/app.mjs. Reads the game, never changes it (nor the repo's dist/).
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, extname, join, posix, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export const STORE = dirname(fileURLToPath(import.meta.url))
export const REPO = dirname(STORE)
const BUILD = join(STORE, '.build')

/** Development files: nothing the game asks for. */
const DEV = [/(^|\/)\.[^/]+$/, /\.map$/i, /(^|\/)README[^/]*$/i, /\.(md|ts|tsx|cjs|mjs|py|blend|psd|log)$/i, /(^|\/)Thumbs\.db$/i]
/**
 * Left out of every store build until somebody can say where they come from (docs/LICENSES.md, "Open questions").
 * The game only asks for them when the rigged captains fail to load, and then plays on with its simple figures.
 */
const HELD = /^models\/(Earth|Fire|Water|Wind)_Male_01_samurai\.glb$/

/** A service worker of the site's kind keeps old files over an app or portal update: this one only takes itself away. */
const SW = `// Store builds keep no offline cache of their own: the portal or the app holds the files.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.registration.unregister()))
`

export function filesIn(dir, at = dir) {
  return readdirSync(at, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? filesIn(dir, join(at, e.name)) : [relative(dir, join(at, e.name)).split(sep).join('/')],
  ).sort()
}

function build() {
  const vite = join(REPO, 'node_modules/vite/bin/vite.js')
  if (!existsSync(vite)) {
    console.log('Installing the game\'s packages (npm ci) ...')
    execFileSync('npm', ['ci'], { cwd: REPO, stdio: 'inherit', shell: process.platform === 'win32' })
  }
  console.log('Building the game ...')
  // PAGES_BASE would root every address at the GitHub Pages folder; empty gives relative ones
  execFileSync(process.execPath, [vite, 'build', '--outDir', BUILD, '--emptyOutDir', '--logLevel', 'error'], {
    cwd: REPO, stdio: 'inherit', env: { ...process.env, PAGES_BASE: '' },
  })
}

/** Everybody's names and terms in one file, as three.js's MIT licence and the CMU database ask for. */
function notices(out) {
  const credits = filesIn(out).filter((f) => /(^|\/)(CREDITS|[^/]*LICENSE)[^/]*\.txt$/i.test(f) && f !== 'THIRD-PARTY-NOTICES.txt')
  const part = (title, text) => `${'='.repeat(78)}\n${title}\n${'='.repeat(78)}\n\n${text.trim()}\n\n`
  const text = [
    part('three.js (the 3D engine)', readFileSync(join(REPO, 'node_modules/three/LICENSE'), 'utf8')),
    part('meshoptimizer decoder (part of three.js\'s add-ons)', 'MIT License. Copyright (C) 2016-2022, by Arseny Kapoulkine (arseny.kapoulkine@gmail.com). The terms are those of the MIT License above.'),
    ...credits.map((f) => part(f, readFileSync(join(out, f), 'utf8'))),
  ]
  writeFileSync(join(out, 'THIRD-PARTY-NOTICES.txt'), `Elemental Bastions: third-party software and assets\n\n${text.join('')}`)
}

/**
 * Build and lay the game out in `out` (emptied first). `reuse` takes the last build here again.
 * Returns what was left out.
 */
export function stage(out, { reuse = false } = {}) {
  if (!reuse || !existsSync(join(BUILD, 'index.html'))) build()
  rmSync(out, { recursive: true, force: true })
  mkdirSync(out, { recursive: true })
  const gone = []
  for (const f of filesIn(BUILD)) {
    if (HELD.test(f) || DEV.some((rx) => rx.test(f)) || f === 'sw.js') {
      if (f !== 'sw.js') gone.push(f)
      continue
    }
    mkdirSync(dirname(join(out, f)), { recursive: true })
    cpSync(join(BUILD, f), join(out, f))
  }
  writeFileSync(join(out, 'sw.js'), SW)
  notices(out)
  return gone
}

/** Hosts that stand in the files as names, not addresses anything is fetched from. */
const NAMES_ONLY = new Set(['www.w3.org', 'ns.adobe.com'])

/**
 * What would break in a sub-folder on somebody else's server: absolute addresses, missing or outside files, other
 * hosts, names that differ only in case, development files. `hosts`: other hosts this build may load from.
 */
export function check(out, { hosts = [] } = {}) {
  const files = filesIn(out)
  const have = new Set(files)
  const bad = []
  if (!have.has('index.html')) bad.push('index.html is not at the top')
  const lower = new Map()
  for (const f of files) {
    const l = f.toLowerCase()
    if (lower.has(l)) bad.push(`${f} and ${lower.get(l)} differ only in upper and lower case`)
    lower.set(l, f)
    if (DEV.some((rx) => rx.test(f)) || HELD.test(f)) bad.push(`${f}: should have been left out`)
    if (/[^\x20-\x7e]|[\\:*?"<>|]/.test(f)) bad.push(`${f}: a name some systems cannot store`)
  }
  // an address written in a page, a style sheet or the manifest: relative, and there
  const point = (from, url) => {
    if (!url || /^(data:|blob:|#|about:)/i.test(url)) return
    if (/^([a-z][a-z0-9+.-]*:)?\/\//i.test(url)) {
      const host = new URL(url, 'https://x').hostname
      if (!hosts.includes(host)) bad.push(`${from}: loads from another host: ${url}`)
      return
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return void bad.push(`${from}: unexpected address ${url}`)
    if (url.startsWith('/')) return void bad.push(`${from}: absolute path ${url}`)
    const at = posix.normalize(posix.join(posix.dirname(from), decodeURIComponent(url.split(/[?#]/)[0])))
    if (at === '.' || at === './') return
    if (at.startsWith('..')) bad.push(`${from}: points outside the game: ${url}`)
    else if (!have.has(at)) bad.push(`${from}: ${url} is not in the build`)
  }
  const tops = [...new Set(files.map((f) => f.split('/')[0]))].map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
  const rooted = new RegExp(`["'\`(]/(?:${tops})(?:[/"'\`?)]|$)`, 'g')
  for (const f of files) {
    const ext = extname(f).toLowerCase()
    if (!['.html', '.css', '.js', '.json', '.webmanifest'].includes(ext)) continue
    const text = readFileSync(join(out, f), 'utf8')
    if (ext === '.html') for (const m of text.matchAll(/\s(?:src|href|poster|data-src)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) point(f, m[1] ?? m[2])
    if (ext === '.html' || ext === '.css') for (const m of text.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) if (!m[1].startsWith('data:')) point(f, m[1])
    if (ext === '.webmanifest') {
      const m = JSON.parse(text)
      for (const u of [m.start_url, m.scope, ...(m.icons ?? []).map((i) => i.src)]) point(f, u)
    }
    for (const m of text.matchAll(rooted)) bad.push(`${f}: absolute path ${m[0].slice(1)}`)
    for (const m of text.matchAll(/(?:https?|wss?):\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)) {
      if (!NAMES_ONLY.has(m[1].toLowerCase()) && !hosts.includes(m[1].toLowerCase())) bad.push(`${f}: names another host: ${m[0]}`)
    }
    if (/sourceMappingURL=(?!data:)/.test(text)) bad.push(`${f}: names a source map`)
  }
  const sizes = files.map((f) => [f, statSync(join(out, f)).size])
  return { files, bytes: sizes.reduce((n, [, b]) => n + b, 0), largest: sizes.sort((a, b) => b[1] - a[1])[0], bad: [...new Set(bad)] }
}

export const mb = (n) => `${(n / 1e6).toFixed(1)} MB`
/** `--name value`, `--name=value` or `--name`. */
export function options(argv) {
  const o = {}
  argv.forEach((a, i) => {
    const m = /^--([\w-]+)(?:=(.*))?$/.exec(a)
    if (m) o[m[1]] = m[2] ?? (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true)
  })
  return o
}
