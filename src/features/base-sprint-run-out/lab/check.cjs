// The end of a sprint in the walkable base of the built game (npm run build first): PASS / FAIL, about a minute, most of it loading.
//   OUT=<folder> node src/features/base-sprint-run-out/lab/check.cjs
// env: OWN=flame, SIZE=844x390 (the picture of the page as the hero runs out), ROOT=dist (a build from before shows what it was)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'flame', SIZE = '844x390', ROOT = 'dist', OUT } = process.env
const [width, height] = SIZE.split('x').map(Number)
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] })
  const page = await browser.newPage({ viewport: { width: 300, height: 300 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    window.__key = (code, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true }))
    window.__sprint = (down) => { window.__key('KeyW', down); window.__key('ShiftLeft', down) }
    /** into a full sprint up the open middle of the yard; `s` seconds in, so that another foot is down */
    window.__off = (s) => { const H = window.__bastions; H.cityWarp(0, 16, Math.PI); H.cityRun(1); window.__sprint(true); H.cityRun(s) }
  }, OWN)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await page.evaluate((f) => window.__bastions.openCity(f, { quality: 'medium', time: 'midday' }), OWN)
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.cityHold(true))
  const got = await page.evaluate(() => {
    const H = window.__bastions
    const buttons = document.querySelectorAll('button').length
    const tick = 1 / 30
    const end = (go, stop) => {
      go()
      const at = () => H.cityInfo().at.z
      const before = at()
      H.cityRun(tick - 1e-6)
      const top = (before - at()) / tick
      stop()
      const from = at()
      let was = from
      let long = 0
      for (let i = 0; i < 45; i++) {
        H.cityRun(tick - 1e-6)
        if (was - at() > 0.002) long = (i + 1) * tick
        was = at()
      }
      return { top: +top.toFixed(2), far: +(from - was).toFixed(2), long: +long.toFixed(2) }
    }
    const sprint = end(() => window.__off(1.6), () => window.__sprint(false))
    const walk = end(() => { H.cityWarp(0, 16, Math.PI); H.cityRun(1); window.__key('KeyW', true); H.cityRun(1.5) }, () => window.__key('KeyW', false))
    return { sprint, walk, buttons }
  })
  say('a sprint is as fast as ever', Math.abs(got.sprint.top - 7.2) < 0.3, `${got.sprint.top} m/s`)
  say('it is run out', got.sprint.far > 1.6 && got.sprint.far < 2.6 && got.sprint.long > 0.4 && got.sprint.long < 0.7, `${got.sprint.far} m in ${got.sprint.long} s`)
  say('a walk is a walk, and stops where it is let go', Math.abs(got.walk.top - 1.6) < 0.05 && got.walk.far < 0.1, JSON.stringify(got.walk))
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    // eight looks from the side, a fifteenth of a second apart, let go at two places of the stride
    const strip = await page.evaluate(() => {
      const H = window.__bastions
      const w = 225
      const sheet = document.createElement('canvas')
      sheet.width = w * 8
      sheet.height = w * 2
      const g = sheet.getContext('2d')
      const c = document.querySelector('.ebct-root > canvas')
      ;[1.5, 1.62].forEach((s, row) => {
        window.__off(s)
        window.__sprint(false)
        for (let k = 0; k < 8; k++) {
          H.cityRun(k ? 1 / 15 - 1e-6 : 1 / 30 - 1e-6)
          const { x, y, z } = H.cityInfo().at
          H.cityView([x + 2.7, y + 1, z], [x, y + 0.9, z])
          H.cityRun(1e-3, true)
          const q = Math.min(c.width, c.height)
          g.drawImage(c, (c.width - q) / 2, (c.height - q) / 2, q, q, w * k, w * row, w - 2, w - 2)
        }
        H.cityView(null)
      })
      return sheet.toDataURL('image/jpeg', 0.92)
    })
    fs.writeFileSync(path.join(OUT, `strip-${OWN}.jpg`), Buffer.from(strip.split(',')[1], 'base64'))
    await page.setViewportSize({ width, height })
    await page.evaluate(() => { window.__off(1.6); window.__sprint(false); window.__bastions.cityRun(0.2); window.__bastions.cityRun(1e-3, true) })
    await page.screenshot({ path: path.join(OUT, `page-${OWN}-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
  }
  say('no new button', (await page.evaluate(() => document.querySelectorAll('button').length)) === got.buttons)
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
