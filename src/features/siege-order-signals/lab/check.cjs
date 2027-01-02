// The hero's arm signals in the built game (npm run build first), with real taps on a phone's page: PASS / FAIL, about a minute, most
// of it the game loading. Opens the Orders drawer, taps an order, and measures the drawn hand.
//   node src/features/siege-order-signals/lab/check.cjs
// env: SIDE=attacker|defender, OWN / FOE (flame / stone), SIZE=844x390 (or 390x844), OUT=<folder> for the page at the height of each
// signal, ROOT=dist (a build from before fails)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { SIDE = 'attacker', OWN = 'flame', FOE = 'stone', SIZE = '844x390', ROOT = 'dist', OUT } = process.env
const [width, height] = SIZE.split('x').map(Number)
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
// the tile, and what the hand has to do: over the head, or this far out from the shoulder (m)
const ORDERS = SIDE === 'attacker'
  ? [['[data-tactic=charge]', 'over'], ['[data-tactic=hold]', 'over'], ['[data-tactic=rally]', 'over']]
  : [['[data-id=rally]', 'over'], ['[data-id=flank]', 'out'], ['[data-id=hold]', 'over']]
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (small while it loads: drawing in software is what takes the time)
  const page = await browser.newPage({ viewport: { width: 240, height: 150 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn skeleton is found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    let hips = null
    const at = (n) => { const e = hips.getObjectByName(n).matrixWorld.elements; return [e[12], e[13], e[14]] }
    /** how high the higher hand is over the head joint, and how far the further one is out from its shoulder over the ground */
    window.__hands = ({ x, z }) => {
      const near = (o) => Math.hypot(o.matrixWorld.elements[12] - x, o.matrixWorld.elements[14] - z) < 0.7
      if (!hips || !near(hips)) {
        hips = null
        for (const s of scenes) s.traverse((o) => {
          if (hips || o.name !== 'pelvis' || !near(o)) return
          for (let a = o; a; a = a.parent) if (!a.visible) return
          hips = o
        })
      }
      if (!hips) return null
      const head = at('Head')[1]
      const out = ['l', 'r'].map((s) => { const [a, b] = [at(`hand_${s}`), at(`upperarm_${s}`)]; return Math.hypot(a[0] - b[0], a[2] - b[2]) })
      return { over: Math.max(at('hand_l')[1], at('hand_r')[1]) - head, out: Math.max(...out) }
    }
  }, OWN)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.evaluate(([s, a, b]) => void window.__bastions.startSiege(s, a, b, { wallLevel: 3, turretLevel: 3 }), [SIDE, OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  // (the gate of a base is not ready to turn at once)
  await page.evaluate((s) => { const H = window.__bastions; H.filmLook(true); H.advanceSim(s); H.filmLook(false) }, SIDE === 'attacker' ? 1 : 12)
  await page.setViewportSize({ width, height })
  await page.waitForTimeout(600)
  if (OUT) fs.mkdirSync(OUT, { recursive: true })
  const buttons = () => page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.checkVisibility({ opacityProperty: true, visibilityProperty: true })).length)
  const had = await buttons()
  const box = (sel) => page.evaluate((s) => { const b = document.querySelector(`.ebsg-root ${s}`)?.getBoundingClientRect(); return b && b.width ? [b.x + b.width / 2, b.y + b.height / 2] : null }, sel)
  for (const [tile, what] of ORDERS) {
    await page.evaluate(() => { window.__bastions.setHealth(1); window.__bastions.hold({}) })
    const open = await box('.ebod-open')
    if ((await page.evaluate(() => document.querySelector('.ebod-open').getAttribute('aria-expanded'))) !== 'true') await page.touchscreen.tap(...open)
    await page.waitForTimeout(400)
    const at = await box(`.ebod ${tile}`)
    if (!at) { say(tile, false, 'is not on the page'); continue }
    // watched from before the tap, in the game's own frames; it stands still once the hand is where it belongs
    const seen = page.evaluate((what) => new Promise((done) => {
      const H = window.__bastions
      const first = window.__hands(H.siegeMatch().hero)
      let most = -9
      let since = 0
      const from = performance.now()
      const look = () => {
        const h = window.__hands(H.siegeMatch().hero)
        if (h) most = Math.max(most, h[what])
        const there = h && (what === 'over' ? h.over > 0.12 : h.out > 0.42 && h.out > first.out + 0.05)
        if (there) since++
        if (since > 2 || performance.now() - from > 7000) { H.freezeSim(true); done({ before: first?.[what], most, there: since > 2 }) } else requestAnimationFrame(look)
      }
      look()
    }), what)
    await page.touchscreen.tap(...at)
    const got = await seen
    const cm = (v) => `${(v * 100).toFixed(0)} cm`
    say(`${SIDE} ${OWN} ${SIZE} ${tile}`, got.there, `the hand is ${cm(got.most)} ${what === 'over' ? 'over the head joint' : 'out from the shoulder'}, ${cm(got.before)} before the order`)
    if (OUT) await page.screenshot({ path: path.join(OUT, `${SIDE}-${OWN}-${width}-${tile.replace(/\W+/g, '')}.jpg`), type: 'jpeg', quality: 88 })
    await page.evaluate(() => { window.__bastions.freezeSim(false); window.__bastions.filmLook(true); window.__bastions.advanceSim(3); window.__bastions.filmLook(false) })
  }
  const has = await buttons()
  say('no button is added', has <= had, `${had} before, ${has} after`)
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
