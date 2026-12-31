// The stones and stores along the road of an attack in the built game (npm run build first): PASS / FAIL, about a minute, most of
// it the game loading. The siege stands still while it is looked at.
//   OUT=<folder> node src/features/siege-waymarks/lab/check.cjs
// env: OWN / FOE (tide / flame), OUT (sheet of close looks; PAGE=1 adds the page at 844x390 and 390x844), ROOT=<folder> (dist; a
// build from before shows what it was), QUALITY=low|medium|high (low)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'tide', FOE = 'flame', ROOT = 'dist', QUALITY = 'low', OUT, PAGE } = process.env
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
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${OWN} attacks ${FOE}:`, what, more) }
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (small while it loads: drawing in software is what takes the time)
  const page = await browser.newPage({ viewport: { width: 160, height: 120 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off|road details/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(([f, quality]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made)
    const scenes = (window.__labScenes = [])
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
  }, [OWN, QUALITY])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await page.evaluate(([a, b]) => void window.__bastions.startSiege('attacker', a, b, { wallLevel: 5, turretLevel: 5 }), [OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  const programs = await page.evaluate(() => window.__bastions.programList().length)
  if (OUT && PAGE) {
    fs.mkdirSync(OUT, { recursive: true })
    for (const [width, height] of [[844, 390], [390, 844]]) {
      await page.setViewportSize({ width, height })
      await page.evaluate(async () => {
        const H = window.__bastions
        const f = H.siegeMatch().ground.field
        H.hold({ yaw: 0 })
        H.warp(-3, f.camp.maxZ + 32)
        for (let i = 0; i < 4; i++) await new Promise((r) => requestAnimationFrame(r))
      })
      await page.screenshot({ path: path.join(OUT, `page-${OWN}-${FOE}-${width}x${height}.jpg`), type: 'jpeg', quality: 88 })
    }
  }
  await page.setViewportSize({ width: 420, height: 300 })
  const got = await page.evaluate(() => {
    const H = window.__bastions
    H.filmLook(true)
    H.advanceSim(0.3)
    const m = H.siegeMatch()
    m.step = () => {}
    const f = m.ground.field
    let road
    for (const s of window.__labScenes) road ??= s.getObjectByName('siege-outwatch')
    const roadX = (z) => {
      const l = f.lanes.center.line
      let i = 1
      while (i + 1 < l.length && z > l[i].z) i++
      const [a, b] = [l[i - 1], l[i]]
      return a.x + (b.x - a.x) * (z - a.z) / (b.z - a.z)
    }
    const [W, HH] = [420, 300]
    const sheet = document.createElement('canvas')
    sheet.width = W * 3
    sheet.height = HH * 2
    const g = sheet.getContext('2d', { willReadFrequently: true })
    let n = 0
    const look = (from, to) => {
      const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]
      H.pinCamera(from, to)
      H.frameCost(1, false, H.filmClock())
      const k = Math.min(c.width / W, c.height / HH)
      const [x, y] = [(n % 3) * W, Math.floor(n / 3) * HH]
      g.drawImage(c, (c.width - W * k) / 2, (c.height - HH * k) / 2, W * k, HH * k, x, y, W - 2, HH - 2)
      n++
      return [x, y]
    }
    const pale = []
    for (const row of [0, 4, 6, 8]) {
      const z = f.camp.maxZ + 10 + row * 10
      const x = roadX(z) + 4.65
      const y = H.groundHere(x, z).h
      const at = look([x - 1.2, y + 1, z - 1.7], [x, y + 0.35, z])
      // the middle of the picture, where the stone stands
      const d = g.getImageData(at[0] + 185, at[1] + 90, 50, 110).data
      let k = 0
      for (let i = 0; i < d.length; i += 4) if (Math.min(d[i], d[i + 1], d[i + 2]) > 165) k++
      pale.push(k / (d.length / 4))
    }
    const l = f.lanes.center.line[1]
    const y = H.groundHere(l.x + 5.3, l.z + 1).h
    look([l.x + 3.3, y + 2.2, l.z - 4], [l.x + 5.3, y + 1.7, l.z + 1])
    const z = f.camp.maxZ + 19
    const x = roadX(z) + 8.3
    const h = H.groundHere(x, z).h
    look([x - 2.6, h + 1.8, z - 6], [x, h + 1, z])
    H.pinCamera(null)
    H.hold({})
    return { pale, map: !!road?.children[0].material.map, tris: road ? road.children[0].geometry.index.count / 3 : 0, sheet: sheet.toDataURL('image/jpeg', 0.92) }
  })
  say('the pieces along the road wear the painted sheet', got.map)
  say('no stone is near white', Math.max(...got.pale) < 0.02, `${got.pale.map((k) => (k * 100).toFixed(1)).join(' ')} % of the middle of the picture`)
  const after = await page.evaluate(() => window.__bastions.programList().length)
  console.log(`${got.tris} triangles along the road; ${programs} programs as play began, ${after} after these looks`)
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    fs.writeFileSync(path.join(OUT, `road-${OWN}-${FOE}.jpg`), Buffer.from(got.sheet.split(',')[1], 'base64'))
  }
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
