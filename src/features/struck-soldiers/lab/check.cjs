// A soldier of each side in a siege of the built game (npm run build first), at rest and in the moment a blow lands: do they keep the
// colours of what they wear? PASS / FAIL, about a minute, nearly all of it the game loading.
//   OUT=<folder> OWN=tide FOE=flame node src/features/struck-soldiers/lab/check.cjs
// env: OWN / FOE (stone, tide, flame, gale), SIZE=844x390 (the picture of the page), ROOT=dist (a build from before shows what it was)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'tide', FOE = 'flame', SIZE = '844x390', ROOT = 'dist', OUT } = process.env
const [width, height] = SIZE.split('x').map(Number)
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((q, r) => {
  const f = path.join(root, q.url === '/' ? 'index.html' : decodeURIComponent(q.url.split('?')[0]))
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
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
    Element.prototype.requestFullscreen = () => Promise.resolve()
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
  }, OWN)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await page.evaluate(([a, b]) => void window.__bastions.startSiege('attacker', a, b, { wallLevel: 3, turretLevel: 3 }), [OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  await page.setViewportSize({ width: 480, height: 480 })
  const got = await page.evaluate(async () => {
    const H = window.__bastions
    H.filmLook(true)
    H.advanceSim(0.5)
    const m = H.siegeMatch()
    m.step = () => {} // (nobody marches: the same soldier can be drawn twice)
    H.freezeSim(true)
    const frame = () => new Promise((r) => requestAnimationFrame(r))
    await frame()
    const c = [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]
    const sheet = Object.assign(document.createElement('canvas'), { width: 960, height: 960 })
    const g = sheet.getContext('2d', { willReadFrequently: true })
    const out = []
    for (const [row, side] of ['attacker', 'defender'].entries()) {
      // somebody on open ground with nobody close before them
      const all = [...m.figures()].filter((f) => f.alive && f.soldier && !f.lift)
      const clear = (f) => Math.min(...all.map((o) => (o === f ? 99 : Math.hypot(o.x - f.x - Math.sin(f.yaw) * 1.8, o.z - f.z - Math.cos(f.yaw) * 1.8))))
      const f = all.filter((o) => o.side === side).sort((a, b) => clear(b) - clear(a))[0]
      const y = H.groundHere(f.x, f.z).h
      const a = f.yaw + 0.5
      // (the crowd's nearer shape is chosen by the camera: a frame for it to settle)
      const take = async (hit, col) => {
        // (the light goes out after 0.12 s: the same flinch with it and just without it)
        f.soldier.hitT = f.hitT = hit ? 0.119 : 0.121
        H.pinCamera([f.x + Math.sin(a) * 2.9, y + 1.5, f.z + Math.cos(a) * 2.9], [f.x, y + 0.95, f.z])
        H.frameCost(2, false, H.filmClock())
        g.drawImage(c, 0, 0, c.width, c.height, col * 480, row * 480, 480, 480)
        return g.getImageData(col * 480, row * 480, 480, 480).data
      }
      const rest = await take(false, 0)
      const hit = await take(true, 1)
      // where the blow shows: how much brighter it is, of 255
      let n = 0, up = 0
      for (let i = 0; i < rest.length; i += 4) {
        const d = [0, 1, 2].map((k) => hit[i + k] - rest[i + k])
        if (Math.abs(d[0]) + Math.abs(d[1]) + Math.abs(d[2]) < 24) continue
        n++
        up += 0.3 * d[0] + 0.59 * d[1] + 0.11 * d[2]
      }
      f.soldier.hitT = f.hitT = 9
      out.push({ side, role: f.role, shows: +((100 * n) / (480 * 480)).toFixed(1), brighter: +(up / n).toFixed(0) })
    }
    H.pinCamera(null)
    return { out, url: sheet.toDataURL('image/jpeg', 0.92) }
  })
  for (const o of got.out) {
    say(`${o.side} (${o.role}): the blow is seen`, o.shows > 1 && o.brighter > 10, JSON.stringify(o))
    say(`${o.side} (${o.role}): they keep their own colours`, o.brighter < 35, `${o.brighter} of 255 brighter`)
  }
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    fs.writeFileSync(path.join(OUT, `soldiers-${OWN}-${FOE}.jpg`), Buffer.from(got.url.split(',')[1], 'base64'))
    // the page as it is played, everybody near the hero struck at once
    await page.setViewportSize({ width, height })
    await page.evaluate(async () => {
      const H = window.__bastions
      const m = H.siegeMatch()
      H.filmLook(false)
      const men = [...m.figures()].filter((f) => f.alive && f.side === 'attacker' && f.soldier)
      const f = men[Math.floor(men.length / 2)]
      H.hold({ yaw: 0 })
      H.warp(f.x, f.z - 4)
      H.playOut(0.8)
      for (let i = 0; i < 4; i++) await new Promise((r) => requestAnimationFrame(r))
      for (const o of m.figures()) if (o.soldier) o.soldier.hitT = o.hitT = 0.03
      for (let i = 0; i < 2; i++) await new Promise((r) => requestAnimationFrame(r))
    })
    await page.screenshot({ path: path.join(OUT, `page-${OWN}-${FOE}-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
