import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import path from 'node:path'
import { parseArgs } from 'node:util'

const require = createRequire(import.meta.url)
const presets = {
  'phone-landscape': { width: 844, height: 390, touch: true },
  'phone-portrait': { width: 390, height: 844, touch: true },
  desktop: { width: 1280, height: 720, touch: false },
}
const screens = ['menu', 'modes', 'base', 'defense', 'duel']

function options() {
  const str = { type: 'string' }
  const { values: args } = parseArgs({ options: {
    root: str, out: str, port: str, views: str, sizes: str, 'timeout-scale': str, strict: { type: 'boolean' },
  } })
  function select(key, choices) {
    const selected = args[key]?.split(',') ?? choices
    if (selected.some(s => !choices.includes(s))) throw Error(`--${key} expects a list from ${choices}`)
    return choices.filter(s => selected.includes(s))
  }
  const scale = Number(args['timeout-scale'] ?? 1)
  const port = Number(args.port ?? 0)
  if (!(scale > 0 && scale * 180000 <= 2147483647)) throw Error('Invalid --timeout-scale')
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw Error('Invalid --port')
  const root = path.resolve(args.root ?? 'dist')
  if (!statSync(path.join(root, 'index.html'), { throwIfNoEntry: false })?.isFile()) {
    throw Error(`No build in ${root}. Run npm run build first.`)
  }
  return {
    root, port, strict: args.strict, ms: n => Math.ceil(n * scale),
    out: path.resolve(args.out || process.env.OUT || path.join(import.meta.dirname, 'out')),
    sizes: select('sizes', Object.keys(presets)), views: select('views', screens),
  }
}

function playwright() {
  for (const id of [
    'playwright', 'playwright-core', process.env.PLAYWRIGHT_MODULE, '/node_modules/playwright-core',
    '/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright',
  ]) {
    if (!id) continue
    try {
      const { chromium } = require(id)
      if (chromium) return chromium
    } catch (e) {
      if (e.code !== 'MODULE_NOT_FOUND') throw e
    }
  }
  throw Error('Install Playwright with npm i --no-save playwright or set PLAYWRIGHT_MODULE.')
}

async function launch() {
  const chromium = playwright()
  const args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  try {
    return await chromium.launch({ args })
  } catch (e) {
    const executablePath = [process.env.CHROME_PATH, '/usr/bin/google-chrome'].find(p => p && existsSync(p))
    if (!executablePath) throw e
    return chromium.launch({ args, executablePath })
  }
}

const types = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm',
  '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg',
}

async function serve({ root, port }) {
  function asset(url) {
    try {
      const pathname = new URL(url, 'http://127.0.0.1').pathname
      const file = path.resolve(root, '.' + decodeURIComponent(pathname === '/' ? '/index.html' : pathname))
      if (!file.startsWith(root + path.sep)) return null
      const stat = statSync(file, { throwIfNoEntry: false })
      if (!stat?.isFile()) return null
      return { path: file, contentType: types[path.extname(file)] || 'application/octet-stream', size: stat.size }
    } catch { return null }
  }
  const server = createServer((req, res) => {
    const file = asset(req.url)
    if (!file) return res.writeHead(404).end()
    res.writeHead(200, { 'Content-Type': file.contentType, 'Content-Length': file.size })
    createReadStream(file.path).on('error', () => res.destroy()).pipe(res)
  })
  try {
    server.listen(port, '127.0.0.1')
    await once(server, 'listening')
    return { url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() }
  } catch (e) {
    if (e.code !== 'EPERM') throw e
    // Sandboxed runners may disallow even loopback sockets. Keep the same origin and assets.
    console.warn('Loopback unavailable. Serving the build through Playwright routes.')
    const url = `http://127.0.0.1:${port || 47430}/`
    return { url, route: async route => {
      const file = asset(route.request().url())
      await route.fulfill(file ? { path: file.path, contentType: file.contentType } : { status: 404 })
    } }
  }
}

// Runs in the page. Keep DOM references local so nested controls can be excluded.
function measure(touch) {
  const visible = []
  const overlaps = [], offscreen = [], smallTargets = []
  const samples = [[.5, .5], [.1, .1], [.9, .1], [.1, .9], [.9, .9]]
  for (const el of document.querySelectorAll('button,[role="button"],a,input,select,[data-act],[data-do]')) {
    if (!el.getClientRects().length || getComputedStyle(el).visibility !== 'visible') continue
    let opacity = 1
    for (let p = el; p; p = p.parentElement) {
      const style = getComputedStyle(p)
      opacity *= style.display === 'none' ? 0 : Number(style.opacity)
      if (opacity <= .05) break
    }
    if (opacity <= .05) continue
    const { x, y, width: w, height: h, right, bottom } = el.getBoundingClientRect()
    if (!w || !h) continue
    const label = [el.innerText, el.getAttribute('aria-label'), el.title, el.dataset.act, el.dataset.do,
      el.value, el.id, el.tagName].find(s => typeof s === 'string' && s.trim()).trim().replace(/\s+/g, ' ')
    const item = { label, box: { x, y, w, h } }
    const l = Math.max(x, 0), t = Math.max(y, 0)
    const width = Math.min(right, innerWidth) - l, height = Math.min(bottom, innerHeight) - t
    // Fully offscreen controls cannot be hit-tested. Only warn about their geometry.
    if (width <= 0 || height <= 0) {
      offscreen.push({ ...item, fully: true })
      continue
    }
    // A nearly covered control may have only a narrow clickable strip along one edge.
    const hit = (u, v) => el.contains(document.elementFromPoint(l + u * width, t + v * height))
    const ex = Math.min(.1, 1 / width), ey = Math.min(.1, 1 / height)
    if (!samples.some(([u, v]) => hit(u, v)) &&
        !hit(.5, ey) && !hit(.5, 1 - ey) && !hit(ex, .5) && !hit(1 - ex, .5)) continue
    if (x < 0 || y < 0 || right > innerWidth || bottom > innerHeight) offscreen.push({ ...item, fully: false })
    if (touch && (w < 32 || h < 32)) smallTargets.push(item)
    for (const other of visible) {
      if (other.el.contains(el) || el.contains(other.el)) continue
      const a = other.item.box
      const dx = Math.min(right, a.x + a.w, innerWidth) - Math.max(l, a.x)
      const dy = Math.min(bottom, a.y + a.h, innerHeight) - Math.max(t, a.y)
      if (dx > 2 && dy > 2 && dx * dy > .04 * Math.min(w * h, a.w * a.h)) {
        overlaps.push({ a: other.item, b: item, area: dx * dy })
      }
    }
    visible.push({ el, item })
  }
  return { overlaps, offscreen, smallTargets }
}

// Playwright's default timeout doesn't cover evaluate() or promises returned by game hooks.
async function bounded(promise, ms, label) {
  let timer
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error(`${label} timed out after ${ms} ms`)), ms)
    })])
  } finally { clearTimeout(timer) }
}

async function reach(page, site, screen, previous, ms) {
  const wait = fn => page.waitForFunction(fn, null, { polling: 200, timeout: ms(90000) })
  if (!previous) {
    await page.goto(site.url, { waitUntil: 'domcontentloaded' })
    await wait(() => window.__bastions && document.getElementById('boot')?.hidden && !window.__bastions.loadInfo().up)
    await page.locator('[data-act="modes"]').waitFor()
  }
  if (screen === 'menu') return
  if (!previous || previous === 'menu') {
    await page.evaluate(() => document.querySelector('[data-act="modes"]').click())
    await page.locator('[data-act="modes"]').waitFor({ state: 'hidden' })
  }
  if (screen === 'modes') {
    await page.locator('.ebhub-mode').first().waitFor()
    await page.waitForFunction(() => !document.querySelector('.ebhub-wait')?.innerText,
      null, { timeout: ms(10000) }).catch(() => {})
    return
  }
  if (screen === 'duel') {
    if (previous === 'base' || previous === 'defense') await page.evaluate(() => window.__bastions.closeCity())
    await page.evaluate(() => window.__bastions.startMode('earth', {
      mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai',
      weather: 'clear', army: 'standard', duel: { foe: 'fire', rounds: 3, standoff: false, dojo: null },
    }))
    await wait(() => {
      const h = window.__bastions, s = h.snapshot()
      return s.mode === 'duel' && ['play', 'intro'].includes(s.state) && !h.loadInfo().up
    })
    await page.evaluate(() => window.__bastions.skipIntro())
    await wait(() => window.__bastions.snapshot().state === 'play')
    await page.evaluate(() => {
      const h = window.__bastions
      h.skipIntro()
      h.freezeSim(true)
      h.advanceSim(4, 1 / 30)
    })
    return
  }
  if (previous !== 'base') {
    const opened = await page.evaluate(() => window.__bastions.openCity(undefined, { quality: 'low', time: 'goldenHour' }))
    if (opened === false) throw Error('The game declined to open the city')
    await wait(() => {
      const city = window.__bastions.cityInfo()
      if (city?.failed) throw Error(String(city.failed))
      return city?.ready
    })
    await page.evaluate(() => window.__bastions.cityHold(true))
  }
  if (screen === 'defense') {
    await page.click('.ebct-views [data-do="defend"]')
    await wait(() => document.querySelector('.ebct-root.ebct-defend:not(.ebct-manning)') &&
      window.__bastions.cityInfo()?.view === 'defend')
  }
  await page.evaluate(() => window.__bastions.cityRun(.3, true))
}

function describe({ label, box: { x, y, w, h } }) {
  return `"${label}" [${[x, y, w, h].map(Math.round)}]`
}

async function captureSize(browser, site, opts, size, data) {
  const { width, height, touch } = presets[size]
  const { ms, out } = opts
  let page, previous, row
  const error = (kind, message) => {
    if (!/KHR_parallel_shader_compile|already non-indexed/i.test(message)) row.consoleErrors.push(`${kind}: ${message}`)
  }
  async function openPage() {
    const p = await browser.newPage({
      viewport: { width, height }, hasTouch: touch, isMobile: touch, serviceWorkers: 'block',
    })
    p.setDefaultTimeout(ms(60000))
    p.on('pageerror', e => error('pageerror', e.message))
    p.on('console', m => { if (m.type() === 'error') error('console', m.text()) })
    p.on('response', r => { if (r.status() >= 400) row.failedRequests.push(`${r.status()} ${r.url()}`) })
    p.on('requestfailed', r => row.failedRequests.push(`${r.failure()?.errorText} ${r.url()}`))
    if (site.route) await p.route(site.url + '**', site.route)
    await p.addInitScript(() => {
      localStorage.setItem('eb_tutorial_seen', '1')
      localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
      localStorage.setItem('elemental-bases-save-v1', JSON.stringify({
        version: 1, faction: 'tide', resources: { gold: 250, essence: 50 },
      }))
    })
    return p
  }

  try {
    for (const screen of opts.views) {
      const name = `${size}/${screen}`
      if (page && !previous) {
        await page.close()
        page = null
      }
      row = { size, screen, png: null, reached: false, skipped: null,
        overlaps: [], offscreen: [], smallTargets: [], consoleErrors: [], failedRequests: [],
        drawCalls: null, triangles: null }
      page ??= await bounded(openPage(), ms(30000), 'Opening page')
      try {
        await bounded(reach(page, site, screen, previous, ms), ms(screen === 'duel' ? 180000 : 90000), name)
        const stats = await bounded(page.evaluate(screen => {
          const h = window.__bastions
          const info = screen === 'duel' ? h.frameCost?.(1, false) : h.cityInfo?.()
          return { drawCalls: info?.calls ?? null, triangles: info?.triangles ?? info?.tris ?? null }
        }, screen), ms(15000), 'Renderer stats').catch(() => null)
        Object.assign(row, stats)
        await page.waitForTimeout(600)
      } catch (e) {
        row.skipped = e.message.split('\n')[0]
      }
      try {
        Object.assign(row, await bounded(page.evaluate(measure, touch), ms(10000), 'Layout check'))
      } catch (e) {
        row.skipped ??= e.message.split('\n')[0]
      }
      try {
        const png = `${size}-${screen}.png`
        await page.screenshot({ path: path.join(out, png), timeout: ms(20000) })
        row.png = png
      } catch (e) {
        row.skipped = [row.skipped, e.message.split('\n')[0]].filter(Boolean).join(' / ')
      }
      row.reached = !row.skipped
      previous = row.reached ? screen : null
      // Keep the artifact usable if CI stops the job partway through a slow WebGL run.
      data.results.push(row)
      report(out, data)
      console.log(`${name}: ${row.skipped ? 'skipped ' + row.skipped : 'reached'}`)
      for (const { a, b } of row.overlaps) console.log(`OVERLAP ${name}: ${describe(a)} <-> ${describe(b)}`)
    }
  } finally { await page?.close() }
}

function report(out, data) {
  const { results } = data
  const total = key => results.reduce((sum, r) => sum + r[key].length, 0)
  const totals = {
    screens: results.length, overlaps: total('overlaps'), consoleErrors: total('consoleErrors'),
    skipped: results.filter(r => !r.reached).length, failedRequests: total('failedRequests'),
  }
  const summary = Object.entries(totals).map(([key, n]) => `${key}: ${n}`).join(', ')
  const md = ['# Visual QA', '', `${data.timestamp} · ${data.commit ?? 'unknown commit'}`, '', summary, '',
    '| Size | Screen | Status | Overlaps | Offscreen | Small | Errors | Failed requests | Calls | Triangles |',
    '| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |']
  for (const r of results) {
    const link = r.png ? `[${r.screen}](${r.png})` : r.screen
    md.push('| ' + [r.size, link, r.skipped ? 'skipped' : 'reached', r.overlaps.length, r.offscreen.length,
      r.smallTargets.length, r.consoleErrors.length, r.failedRequests.length, r.drawCalls ?? '—',
      r.triangles ?? '—'].join(' | ') + ' |')
  }
  md.push('')
  for (const r of results) {
    const name = `${r.size}/${r.screen}`
    if (r.skipped) md.push(`- ${name} skipped. ${r.skipped}`)
    for (const { a, b, area } of r.overlaps) {
      md.push(`- ${name} — ${describe(a)} ↔ ${describe(b)} (${Math.round(area)} px²)`)
    }
  }
  writeFileSync(path.join(out, 'report.json'), JSON.stringify({ ...data, totals }, null, 2) + '\n')
  writeFileSync(path.join(out, 'report.md'), md.join('\n') + '\n')
  return { summary, totals }
}

async function main() {
  const opts = options()
  mkdirSync(opts.out, { recursive: true })
  let commit = null
  try {
    commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000,
    }).trim()
  } catch { /* A source archive can run without Git metadata. */ }
  const data = { timestamp: new Date().toISOString(), commit,
    sizes: opts.sizes.map(name => ({ name, ...presets[name] })), results: [] }
  const site = await serve(opts)
  let browser
  try {
    browser = await launch()
    for (const size of opts.sizes) await captureSize(browser, site, opts, size, data)
  } finally {
    site.close?.()
    await browser?.close()
    const { summary, totals } = report(opts.out, data)
    console.log(summary)
    if (opts.strict && (totals.overlaps || totals.consoleErrors)) process.exitCode = 1
  }
}

main().catch(e => {
  console.error(e.message)
  process.exitCode = 2
})
