// The game as one .zip for a web portal. From the repository's root:
//   node storefront/web-portals/package-web-portal.mjs                       any portal, no SDK (itch.io, a first try)
//   node storefront/web-portals/package-web-portal.mjs --portal crazygames   with CrazyGames' SDK
//   node storefront/web-portals/package-web-portal.mjs --portal poki         with Poki's SDK
// More: --out <file.zip>; --reuse (pack the last build again). Ends with an error if anything would break there.
import { copyFileSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { REPO, STORE, check, mb, options, stage } from '../stage.mjs'
import { zipFolder } from './zip.mjs'
import { checkListing } from './listing.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
// Limits as found on 23 December 2026 (storefront/README.md, "Limits"); portals change them, so look again before sending.
const PORTALS = {
  web: { name: 'any portal', files: 1000, total: 500e6, one: 200e6 }, // (itch.io's, the tightest on the number of files)
  itch: { name: 'itch.io', files: 1000, total: 500e6, one: 200e6 },
  crazygames: { name: 'CrazyGames', files: 1500, total: 250e6, one: 250e6, sdk: 'https://sdk.crazygames.com/crazygames-sdk-v3.js' },
  poki: { name: 'Poki', files: Infinity, total: Infinity, one: Infinity, sdk: 'https://game-cdn.poki.com/scripts/v2/poki-sdk.js', note: 'Poki advises a first download of 5 to 8 MB. The game takes 10 to 21 MB by its menu and about 45 MB with a first match: speak to Poki before sending it.' },
}

const opt = options(process.argv.slice(2))
const id = opt.portal ?? 'web'
const portal = PORTALS[id]
if (!portal) {
  console.error(`No portal "${id}". There are: ${Object.keys(PORTALS).join(', ')}.`)
  process.exit(1)
}
const out = resolve(typeof opt.out === 'string' ? opt.out : join(HERE, 'dist-portal.zip'))
const dir = join(STORE, '.build-portal')

try {
  const gone = stage(dir, { reuse: !!opt.reuse })
  if (portal.sdk) {
    const page = join(dir, 'index.html')
    const html = readFileSync(page, 'utf8')
    const tags = `<script defer src="${portal.sdk}"></script>\n    <script defer src="./portal-bridge.js"></script>\n    `
    // deferred, before the game's own script: they run in this order
    const at = html.search(/<script type="module"/)
    if (at < 0) throw new Error('index.html has no module script to put the SDK before.')
    writeFileSync(page, html.slice(0, at) + tags + html.slice(at))
    copyFileSync(join(HERE, 'portal-bridge.js'), join(dir, 'portal-bridge.js'))
    const bridge = join(dir, 'portal-bridge.js')
    writeFileSync(bridge, readFileSync(bridge, 'utf8').replace('__PORTAL__', id))
  }
  const r = check(dir, { hosts: portal.sdk ? [new URL(portal.sdk).hostname] : [] })
  if (r.files.length > portal.files) r.bad.push(`${r.files.length} files; ${portal.name} takes ${portal.files}`)
  if (r.bytes > portal.total) r.bad.push(`${mb(r.bytes)} unpacked; ${portal.name} takes ${mb(portal.total)}`)
  if (r.largest[1] > portal.one) r.bad.push(`${r.largest[0]} is ${mb(r.largest[1])}; ${portal.name} takes ${mb(portal.one)} a file`)
  r.bad.push(...checkListing())
  if (r.bad.length) {
    console.error(`\nNot packed. ${r.bad.length} problem(s):\n${r.bad.map((b) => `  - ${b}`).join('\n')}`)
    process.exitCode = 1
  } else {
    const size = zipFolder(dir, r.files, out)
    console.log(`\nLeft out: ${gone.join(', ') || 'nothing'}`)
    console.log(`Checked: every address relative and there, no other host${portal.sdk ? ` but ${new URL(portal.sdk).hostname}` : ''}.`)
    console.log(`${relative(REPO, out)}: ${mb(size)} for ${portal.name} (${r.files.length} files, ${mb(r.bytes)} unpacked).`)
    if (portal.note) console.log(`Note: ${portal.note}`)
  }
} finally {
  rmSync(dir, { recursive: true, force: true })
}
