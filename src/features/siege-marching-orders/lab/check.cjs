// Squads that are ordered away go, in the built game (npm run build first): PASS / FAIL, under two minutes, nearly all of it
// the game loading. The hero stands in the camp; the orders are given with real taps on the Orders tray.
//   ORDER=left OUT=<folder> node src/features/siege-marching-orders/lab/check.cjs
// env: ORDER (left, right, gate), OWN / FOE (tide / flame), SIZE=844x390 (or 390x844), OUT=<folder> for pictures,
//      ROOT=dist (a build from before fails)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { ORDER = 'left', OWN = 'tide', FOE = 'flame', SIZE = '844x390', ROOT = 'dist', OUT } = process.env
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
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (small while it loads and runs: drawing in software is what takes the time)
  const page = await browser.newPage({ viewport: { width: 240, height: 150 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(170000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
  }, OWN)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.evaluate(([a, b]) => void window.__bastions.startSiege('attacker', a, b, { wallLevel: 5, turretLevel: 5 }), [OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 250 })
  await page.setViewportSize({ width, height })
  await page.evaluate(() => { const H = window.__bastions; H.hold({ yaw: 0 }); H.playOut(1.5, 1 / 20) })
  for (const tap of ['.ebod-siege .ebod-open', '.eblo-open', '.eblo-grid [data-squad=""]', `.eblo-grid [data-lane="${ORDER}"]`]) await page.locator(tap).tap()
  await page.setViewportSize({ width: 240, height: 150 })
  const got = await page.evaluate(async () => {
    const H = window.__bastions
    H.filmLook(true)
    const m = H.siegeMatch()
    const at = () => [...m.bands.values()].filter((b) => b.q.side === 'attack').map((b) => [b.id, b.q.members.map((s) => [s.id, s.x, s.z])])
    const was = new Map(at().flatMap(([, l]) => l.map(([id, x, z]) => [id, [x, z]])))
    const told = [...m.bands.values()].filter((b) => b.q.side === 'attack').map((b) => m.told.get(b.id)?.command ?? 'nothing')
    for (let i = 0; i < 16; i++) {
      H.setHealth(1)
      H.playOut(1, 1 / 20)
    }
    return { told, hero: [m.hero.x, m.hero.z], far: at().map(([id, l]) => [id, l.filter(([k]) => was.has(k)).map(([k, x, z]) => Math.hypot(x - was.get(k)[0], z - was.get(k)[1]))]).map(([id, l]) => [id, l.reduce((a, b) => a + b, 0) / Math.max(1, l.length)]) }
  })
  say('the taps gave the order to all four squads', got.told.length >= 4 && !got.told.includes('nothing'), got.told.join(', '))
  say('every squad has set out in 16 s', got.far.every(([, d]) => d > 15), got.far.map(([id, d]) => `${id} ${d.toFixed(0)} m`).join(', '))
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    const frames = (n) => page.evaluate((k) => new Promise((r) => { const f = () => (--k ? requestAnimationFrame(f) : r()); requestAnimationFrame(f) }), n)
    const name = path.join(OUT, `${path.basename(ROOT)}-${ORDER}-${SIZE}`)
    await page.setViewportSize({ width, height })
    await page.evaluate(() => { window.__bastions.filmLook(false); window.__bastions.freezeSim(true) })
    await frames(4)
    await page.screenshot({ path: `${name}.jpg`, type: 'jpeg', quality: 86 })
    // (and from above the camp, without the page)
    await page.evaluate(([x, z]) => window.__bastions.pinCamera([x, 34, z - 26], [x, 0, z + 4]), got.hero)
    await page.addStyleTag({ content: 'body *{visibility:hidden!important} canvas{visibility:visible!important}' })
    await frames(4)
    await page.screenshot({ path: `${name}-above.jpg`, type: 'jpeg', quality: 86 })
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
