// The gauge over the real game's HUD: node src/bases/city-expansion/elemental-ultimate-surge/lab/hud.cjs <out dir>
// (after `npm run build`: it serves `dist/` itself). Starts a base siege, or `MODE=<mode>` of the menu, puts the gauge on the
// page as a host would, and says what it lies on, that one press of a finger, mouse or key answers once, and how big it is.
// Env: ROOT (the built folder), PHONE=1 (844x390, touch), MODE.
const { chromium } = require('playwright')
const { buildSync } = require('esbuild')
const http = require('http')
const fs = require('fs')
const path = require('path')
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp4': 'video/mp4' }
let bad = 0
const say = (what, ok, more = '') => {
  if (!ok) bad++
  console.log(ok ? 'PASS' : 'FAIL', what, more)
}
;(async () => {
  const out = process.argv[2] || 'shots'
  const { ROOT = 'dist', PHONE, MODE = 'base-siege' } = process.env
  const root = path.resolve(ROOT)
  const server = http.createServer((req, res) => {
    let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
    if (f.endsWith('/')) f += 'index.html'
    if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' })
    fs.createReadStream(f).pipe(res)
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const gauge = buildSync({ entryPoints: [path.join(__dirname, '../surgeHudGauge.ts')], bundle: true, write: false, format: 'iife', globalName: 'surgeGauge' }).outputFiles[0].text
  fs.mkdirSync(out, { recursive: true })
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await b.newContext({ viewport: PHONE ? { width: 844, height: 390 } : { width: 1280, height: 800 }, deviceScaleFactor: 1, serviceWorkers: 'block', ...(PHONE ? { isMobile: true, hasTouch: true } : {}) })
  const p = await ctx.newPage()
  p.setDefaultTimeout(90000)
  const errors = []
  p.on('pageerror', (e) => errors.push(String(e)))
  await p.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 420, essence: 80 } }))
  })
  await p.goto(`http://127.0.0.1:${server.address().port}/`)
  await p.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await p.evaluate((mode) => {
    const g = window.__bastions
    if (mode === 'base-siege') return void g.startSiege('attacker', 'flame', 'stone')
    g.menuMode(mode)
  }, MODE)
  if (MODE !== 'base-siege') await p.evaluate(() => [...document.querySelectorAll('button')].filter((x) => x.getClientRects().length).find((x) => /^(start|fight|begin)/i.test(x.textContent.trim()))?.click())
  await p.waitForFunction(() => document.body.dataset.state !== 'menu' && document.getElementById('boot').hidden, null, { polling: 200 })
  // (a skip is only taken once the walk-up is under way: ask until it is)
  await p.waitForFunction(() => { const g = window.__bastions; if (g.siegeInfo()) g.siegeSkip(); else g.skipIntro(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
  await p.waitForTimeout(3000)
  // the HUD is up; the field need not be drawn again for the rest
  await p.evaluate(() => window.__bastions.filmLook(true))
  await p.addScriptTag({ content: gauge })
  await p.evaluate(() => {
    const m = window.surgeGauge
    window.pressed = 0
    window.gauge = m.createSurgeGauge({ faction: 'flame', keyHint: 'U', onUnleash: () => { window.pressed++; window.gauge.update({ share: 0 }) } })
    window.gauge.update({ share: 0.6 })
  })
  const lies = () => p.evaluate(() => {
    const own = window.gauge.root
    const boxes = [own.querySelector('.ebus-dial'), ...(own.classList.contains('ebus-full') ? [own.querySelector('.ebus-name')] : [])].map((e) => e.getBoundingClientRect())
    const hit = []
    for (const e of document.body.querySelectorAll('*')) {
      if (own.contains(e) || e.contains(own) || !e.getClientRects().length) continue
      const st = getComputedStyle(e)
      // something that shows by itself: words, a button, a picture
      const shows = e.matches('button,svg,img,canvas') || [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
      let seen = shows && st.visibility !== 'hidden'
      for (let a = e; a && seen; a = a.parentElement) if (getComputedStyle(a).opacity === '0') seen = false
      const r = e.getBoundingClientRect()
      if (!seen || r.width * r.height > innerWidth * innerHeight * 0.3) continue
      if (boxes.some((q) => r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top)) hit.push(`${e.tagName.toLowerCase()}#${e.id}.${e.getAttribute('class') ?? ''} "${e.textContent.trim().slice(0, 30)}"`)
    }
    return hit
  })
  const name = `hud-${MODE}${PHONE ? '-phone' : ''}`
  let on = await lies()
  say('filling: on nothing', !on.length, on.join(' | '))
  await p.screenshot({ path: path.join(out, `${name}-filling.jpg`), type: 'jpeg', quality: 86 })
  await p.evaluate(() => window.gauge.update({ share: 1 }))
  await p.waitForTimeout(700)
  on = await lies()
  say('full: on nothing', !on.length, on.join(' | '))
  await p.screenshot({ path: path.join(out, `${name}-full.jpg`), type: 'jpeg', quality: 86 })
  const r = await p.evaluate(() => { const q = window.gauge.root.querySelector('.ebus-dial').getBoundingClientRect(); return { x: q.x + q.width / 2, y: q.y + q.height / 2, w: q.width, h: q.height, in: q.left >= 0 && q.top >= 0 && q.right <= innerWidth && q.bottom <= innerHeight } })
  say('44 px and on the page', r.w >= 44 && r.h >= 44 && r.in, `${r.w} x ${r.h}`)
  const press = async (what, go) => {
    await p.evaluate(() => { window.pressed = 0; window.gauge.update({ share: 1 }) })
    await go()
    await p.waitForTimeout(200)
    const n = await p.evaluate(() => window.pressed)
    say(`${what}: answers once`, n === 1, String(n))
  }
  const tap = () => (PHONE ? p.touchscreen.tap(r.x, r.y) : p.mouse.click(r.x, r.y))
  await press(PHONE ? 'finger' : 'mouse', tap)
  await press('and again', tap)
  await press('a key (or a screen reader)', () => p.evaluate(() => window.gauge.root.click()))
  await p.evaluate(() => { window.pressed = 0; window.gauge.update({ share: 0.99999 }) })
  await tap()
  say('nothing before it is full', (await p.evaluate(() => window.pressed)) === 0)
  say('no page errors', !errors.length, errors.join('\n'))
  await b.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
