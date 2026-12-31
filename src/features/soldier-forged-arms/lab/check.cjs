// What a siege's soldiers carry, in the built game (npm run build first): PASS / FAIL, about a minute, most of it loading.
//   OUT=<folder> node src/features/soldier-forged-arms/lab/check.cjs
// env: SIDE attacker | defender, OWN / FOE (tide / flame), OUT (close.jpg, and the page at 844x390 and 390x844), ROOT=<folder>
// (dist; a build from before fails, as it should), QUALITY=low|medium|high (low)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { SIDE = 'attacker', OWN = 'tide', FOE = 'flame', ROOT = 'dist', QUALITY = 'low', OUT } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
const name = `${SIDE}-${OWN}`
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${name}:`, what, more) }
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (small while it loads: drawing in software is what takes the time)
  const page = await browser.newPage({ viewport: { width: 160, height: 120 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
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
  await page.evaluate(([s, a, b]) => void window.__bastions.startSiege(s, a, b, { wallLevel: 5, turretLevel: 5 }), [SIDE, OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  const programs = () => page.evaluate(() => window.__bastions.programList().length)
  const before = await programs()
  await page.evaluate(() => window.__bastions.hold({ yaw: 0 }))
  for (const [width, height] of [[844, 390], [390, 844]]) {
    await page.setViewportSize({ width, height })
    await page.evaluate(async () => {
      window.__bastions.advanceSim(1)
      for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r))
    })
    if (OUT) {
      fs.mkdirSync(OUT, { recursive: true })
      await page.screenshot({ path: path.join(OUT, `page-${name}-${width}x${height}.jpg`), type: 'jpeg', quality: 88 })
    }
  }
  if (OUT && SIDE === 'attacker') {
    // the ranks hold: shields before them, spears level
    await page.setViewportSize({ width: 844, height: 390 })
    await page.evaluate(async () => {
      const H = window.__bastions
      H.siegeMatch().command({ command: 'regroup' })
      H.advanceSim(2.5)
      const me = H.snapshot().player
      H.pinCamera([me.x + 2.5, 1.9, me.z + 14], [me.x, 1.1, me.z + 6])
      for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r))
    })
    await page.screenshot({ path: path.join(OUT, `wall-${name}.jpg`), type: 'jpeg', quality: 88 })
  }
  await page.setViewportSize({ width: 420, height: 320 })
  const got = await page.evaluate(() => {
    const H = window.__bastions
    H.filmLook(true)
    H.siegeMatch().step = () => {}
    let group
    for (const s of window.__labScenes) group ??= s.getObjectByName('siege-soldier-arms')
    const [W, HH] = [420, 320]
    const sheet = document.createElement('canvas')
    sheet.width = W * 3
    sheet.height = HH * 2
    const g = sheet.getContext('2d', { willReadFrequently: true })
    const me = H.snapshot().player
    const white = []
    let shields = 0
    ;[['siege-mauls', 0.79, 1.15], ['siege-shields', 0, 1.7]].forEach(([thing, up, off], row) => {
      const m = group.children.find((o) => o.name === thing)
      // (only who is in the picture is handed anything: the player's own view first)
      H.pinCamera(null)
      H.frameCost(1, false, H.filmClock())
      const a = m.instanceMatrix.array
      // the three nearest, each from before the face of what is held, or from a little over the ranks
      const all = Array.from({ length: m.count }, (_, i) => {
        const at = [0, 1, 2].map((k) => a[i * 16 + 12 + k] + a[i * 16 + 4 + k] * up)
        const n = Math.hypot(a[i * 16 + 8], a[i * 16 + 10]) || 1
        return { at, face: [a[i * 16 + 8] / n, a[i * 16 + 10] / n], d: Math.hypot(at[0] - me.x, at[2] - me.z) }
      }).filter((q) => q.d > 2.5).sort((p, q) => p.d - q.d).slice(0, 3)
      all.forEach(({ at, face }, col) => {
        // (the pinned camera counts its heights from the ground)
        const eye = [at[0] + (face[0] * 0.8 + face[1] * 0.5) * off, 0, at[2] + (face[1] * 0.8 - face[0] * 0.5) * off]
        eye[1] = at[1] + (row ? 0.25 : 0.45) - H.groundHere(eye[0], eye[2]).h
        H.pinCamera(eye, [at[0], at[1] - H.groundHere(at[0], at[2]).h, at[2]])
        H.frameCost(1, false, H.filmClock())
        const c = [...document.querySelectorAll('canvas')].sort((p, q) => q.width * q.height - p.width * p.height)[0]
        const k = Math.min(c.width / W, c.height / HH)
        g.drawImage(c, (c.width - W * k) / 2, (c.height - HH * k) / 2, W * k, HH * k, col * W, row * HH, W - 2, HH - 2)
        if (row) return void shields++
        const d = g.getImageData(col * W + W / 2 - 14, HH / 2 - 14, 28, 28).data
        let n = 0
        for (let i = 0; i < d.length; i += 4) if (Math.min(d[i], d[i + 1], d[i + 2]) > 150) n++
        white.push(n / (d.length / 4))
      })
    })
    H.pinCamera(null)
    const extra = window.__labScenes.map((s) => s.getObjectByName('Grand army')).find(Boolean)
    const twice = extra ? extra.children.filter((m) => m.visible && m.name !== 'Volley').map((m) => m.name) : []
    return { white, shields, twice, extra: !!extra, stuff: group.children.every((m) => !!m.geometry.getAttribute('aStuff')), tris: group.children.map((m) => m.geometry.getAttribute('position').count / 3), sheet: sheet.toDataURL('image/jpeg', 0.92) }
  })
  if (OUT) fs.writeFileSync(path.join(OUT, `close-${name}.jpg`), Buffer.from(got.sheet.split(',')[1], 'base64'))
  say('all six things know what they are made of', got.stuff, `${got.tris.join(' ')} triangles`)
  say('no maul has a white head', got.white.length > 0 && Math.max(...got.white) < 0.1, `${got.white.map((k) => (k * 100).toFixed(0)).join(' ')} % of its middle`)
  say('shields were seen', got.shields > 0)
  say('nobody carries a thing twice', !got.twice.length && got.extra === (SIDE === 'attacker'), got.twice.join(' '))
  const after = await programs()
  console.log(`${before} programs as play began, ${after} after these looks`)
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
