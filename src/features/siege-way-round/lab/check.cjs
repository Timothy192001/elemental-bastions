// The way round in the built game (npm run build first): PASS / FAIL, about a minute, most of it the game loading.
// The siege stands still; the hero sprints straight at every row of stakes and from 48 places at the enemy base.
//   OUT=<folder> node src/features/siege-way-round/lab/check.cjs
// env: OWN / FOE (tide / flame), SIZE=844x390 (the picture of the page), ROOT=dist (a build from before shows what it was)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'tide', FOE = 'flame', SIZE = '844x390', ROOT = 'dist', OUT } = process.env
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
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 300 })
  await page.evaluate(([a, b]) => void window.__bastions.startSiege('attacker', a, b, { wallLevel: 5, turretLevel: 5 }), [OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
  const got = await page.evaluate(() => {
    const H = window.__bastions
    H.filmLook(true)
    H.advanceSim(0.5)
    const m = H.siegeMatch()
    m.step = () => {} // (nobody marches, nobody strikes)
    const at = () => ({ x: m.hero.x, z: m.hero.z })
    /** four seconds of sprint toward the base from (x, z); `held`: still short of its wall and on the spot at the end */
    const go = (x, z) => {
      H.setHealth(1)
      H.hold({ yaw: 0 })
      H.warp(x, z)
      H.advanceSim(0.3)
      H.hold({ yaw: 0, forward: 1, sprint: true })
      let was = at()
      let top = 0
      const way = []
      for (let i = 0; i < 8; i++) {
        H.advanceSim(0.5)
        const p = at()
        // (a half second straight on, with nothing in the way)
        if (Math.abs(p.x - was.x) < 0.01) top = Math.max(top, (p.z - was.z) / 0.5)
        way.push((was = p))
      }
      const [a, b] = [way[4], way[7]]
      return { x: +x.toFixed(1), z: +z.toFixed(1), end: [+b.x.toFixed(1), +b.z.toFixed(1)], top, held: b.z < -46 && Math.hypot(a.x - b.x, a.z - b.z) < 1.5 }
    }
    const rows = m.ground && H.siegeInfo().followers.find((f) => f.id === 'siege-field-works').works.flatMap((w) => w.rows)
    const stakes = rows.flatMap(([x, z]) => [-0.7, 0, 0.7].map((k) => go(x + k, z - 7)))
    let s = 7
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
    const field = Array.from({ length: 48 }, () => go((rnd() - 0.5) * 110, m.ground.field.camp.maxZ + 8 + rnd() * 95))
    // (straight at the gate: that is still where a run ends)
    const gate = go(0, -56)
    H.hold({})
    return { rows, stakes, field, gate }
  })
  const held = (l) => l.filter((r) => r.held)
  say('the hero runs round stakes', held(got.stakes).length <= got.stakes.length * 0.15, `${held(got.stakes).length} of ${got.stakes.length} runs end on the spot`)
  say('a run at the base gets there', held(got.field).length <= got.field.length * 0.15, `${held(got.field).length} of ${got.field.length} end on the spot: ${JSON.stringify(held(got.field).map((r) => r.end))}`)
  say('the gate is still shut', got.gate.end[1] < -38 && Math.abs(got.gate.end[0]) < 6, JSON.stringify(got.gate.end))
  console.log('the sprint where nothing is in the way:', Math.max(...got.field.map((r) => r.top)).toFixed(2), 'm/s')
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    await page.setViewportSize({ width: 420, height: 420 })
    // six looks at one run at the middle of a row, from up behind where it starts
    const strip = await page.evaluate(async ([x, z]) => {
      const H = window.__bastions
      const sheet = document.createElement('canvas')
      sheet.width = 260 * 6
      sheet.height = 260
      const g = sheet.getContext('2d')
      const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]
      const y = H.groundHere(x, z).h
      H.hold({ yaw: 0 })
      H.warp(x, z - 7)
      H.playOut(0.6)
      H.hold({ yaw: 0, forward: 1, sprint: true })
      for (let k = 0; k < 6; k++) {
        H.playOut(0.27)
        H.pinCamera([x + 2.5, y + 5.2, z - 9.5], [x, y + 0.4, z])
        H.frameCost(1, false, H.filmClock())
        const s = Math.min(c.width, c.height)
        g.drawImage(c, (c.width - s) / 2, (c.height - s) / 2, s, s, 260 * k, 0, 258, 260)
      }
      H.pinCamera(null)
      return sheet.toDataURL('image/jpeg', 0.92)
    }, got.rows[0])
    fs.writeFileSync(path.join(OUT, `strip-${OWN}-${SIZE}.jpg`), Buffer.from(strip.split(',')[1], 'base64'))
    await page.setViewportSize({ width, height })
    // the page as it is played, on the way round
    await page.evaluate(async ([x, z]) => {
      const H = window.__bastions
      H.filmLook(false)
      H.hold({ yaw: 0 })
      H.warp(x, z - 7)
      H.playOut(0.6)
      H.hold({ yaw: 0, forward: 1, sprint: true })
      H.playOut(0.8)
      H.freezeSim(true)
      for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r))
    }, got.rows[0])
    await page.screenshot({ path: path.join(OUT, `page-${OWN}-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
