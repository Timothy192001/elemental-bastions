// The Seismic Slam in the real game (Trial 2, the built files): pictures of the double-arm slam and the running fissure at
// fixed moments of the move, from the side and from the game's own camera, and what it did (PASS / FAIL).
// env: ROOT (dist), PORT (any free one), QUALITY (high), SHOTS=<folder>, VIEW=WxH (1280x720), SCALE (device pixels, 2),
//   AT=0.2,0.5 (seconds after the press), CAM=side,front,game
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')

const env = process.env
const root = path.resolve(__dirname, '../..', env.ROOT || 'dist')
const out = env.SHOTS || '/tmp/seismic-slam'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' }
const [width, height] = (env.VIEW || '1280x720').split('x').map(Number)
const AT = (env.AT || '0.3,0.5,0.62,0.7,0.8,0.95,1.15,1.5,2.4').split(',').map(Number)
const FAR = 9

;(async () => {
  fs.mkdirSync(out, { recursive: true })
  const server = http.createServer((q, r) => {
    let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
    if (f.endsWith('/')) f += 'index.html'
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end() }
    r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
    fs.createReadStream(f).pipe(r)
  })
  await new Promise((r) => server.listen(Number(env.PORT || 0), '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: Number(env.SCALE || 2) })).newPage()
  page.setDefaultTimeout(300000) // (software drawing is slow)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((q) => { try { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: q })) } catch {} }, env.QUALITY || 'high')
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  const B = (f, a) => page.evaluate(f, a)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { timeout: 300000, polling: 200 })
  await B(() => window.__bastions.menuMode('trial2'))
  await page.waitForSelector('.ebq-start')
  await B(() => { for (const k of ['side:earth', 'fight:duel']) document.querySelector(`[data-key="${k}"]`)?.click(); document.querySelector('.ebq-start').click() })
  await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { timeout: 600000, polling: 200 })
  await B(() => { const H = window.__bastions; H.skipIntro(); H.freezeSim(true); H.advanceSim(0.1); H.skipIntro() })
  const results = []
  await page.addStyleTag({ content: 'body.pinned #hud, body.pinned #touch, body.pinned > :not(#app):not(canvas):not(script) { visibility: hidden !important }' })
  for (const cam of (env.CAM || 'side,front,game').split(',')) {
    const before = await B(([far, cam]) => {
      const H = window.__bastions
      H.trial2Hold(true); H.hold({}); H.warp(0, 0); H.warpFoe(far, 0); H.advanceSim(4)
      H.warp(0, 0); H.warpFoe(far, 0); H.setHealth(1); H.duelHeal(); H.advanceSim(0.3)
      // (they stand along +X)
      if (cam === 'side') H.pinCamera([4.4, 3, 9.6], [4.2, 0.7, 0])
      else if (cam === 'front') H.pinCamera([5.4, 1.5, 2.6], [0.6, 0.9, 0])
      else H.pinCamera(null)
      document.body.classList.toggle('pinned', cam !== 'game')
      const hp = H.trial2Info().foe.hp
      H.trial2Force('me', 'seismic-slam', true)
      return hp
    }, [FAR, cam])
    let t = 0
    let last = null
    for (const at of AT) {
      last = await B(([n]) => {
        const H = window.__bastions
        for (let i = 0; i < n; i++) H.advanceSim(1 / 60, 1 / 60)
        H.frameCost(1, false)
        const v = H.trial2Info()
        return { frame: v.me.frame, clip: v.me.clip, hp: v.foe.hp, looks: v.looks?.[3], things: v.things.map((k) => k.kind) }
      }, [Math.round((at - t) * 60)])
      t = at
      console.log(cam, at, JSON.stringify(last))
      results.push(last)
      await page.screenshot({ path: path.join(out, `${cam}-${String(Math.round(at * 100)).padStart(3, '0')}.jpg`), quality: 84, timeout: 180000 })
    }
    console.log(last.hp < before ? 'PASS' : 'FAIL', `${cam}: the fissure hurt the foe ${FAR} m off by ${(before - last.hp).toFixed(1)}`)
  }
  console.log(results.some((r) => r.clip === 'Seismic_Slam') ? 'PASS' : 'FAIL', 'the body plays its own clip')
  console.log(results.some((r) => r.things.includes('fissure')) ? 'PASS' : 'FAIL', 'the fissure is on the field')
  console.log(errors.length ? 'FAIL' : 'PASS', 'no errors', errors.slice(0, 4))
  await browser.close()
  server.close()
})()
