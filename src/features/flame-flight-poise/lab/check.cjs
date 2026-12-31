// A flight on jets in the built game (npm run build first), measured on the bones that are drawn: PASS / FAIL, a minute to a minute and a half, most of
// it the game loading. Flame rises from a stand and hangs still, flies ahead, and lets go of the stick. The opponent stands far off.
//   OUT=<folder> node src/features/flame-flight-poise/lab/check.cjs
// env: OUT (a film strip from the side, and the page at 844x390 and 390x844), ROOT=<folder> (dist; a build from before shows what it was).
// No more than two at once.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { ROOT = 'dist', OUT } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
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
  const page = await browser.newPage({ viewport: { width: 240, height: 240 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn skeleton is found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    const H = () => window.__bastions
    const find = () => {
      const p = H().duelInfo().player
      let hips = null
      for (const s of scenes) s.traverse((o) => {
        if (hips || o.name !== 'pelvis') return
        for (let t = o; t; t = t.parent) if (!t.visible) return
        o.updateWorldMatrix(true, false)
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - p.x, e[14] - p.z) < 0.8) hips = o
      })
      let top = hips
      while (!top.getObjectByName('neck_01') || !top.getObjectByName('foot_l')) top = top.parent
      return ['pelvis', 'neck_01', 'foot_l', 'foot_r'].map((n) => top.getObjectByName(n))
    }
    /** Jump at frame 0 and held; the stick ahead from frame `from` to `to`. `each` is called after every frame. */
    window.__fly = (from, to, end, each) => {
      H().hold({ yaw: 0 })
      H().stillFoes(999, true)
      H().duelHeal()
      H().warp(7, -14)
      H().warpFoe(7, 20)
      H().playOut(1.5, 1 / 30)
      const bones = find()
      const rows = []
      for (let i = 0; i < end; i++) {
        H().hold({ yaw: 0, jump: true, forward: i >= from && i < to ? 1 : 0 })
        if (i === 0) H().act('jump')
        H().playOut(1 / 60 - 1e-5, 1 / 60)
        const p = H().duelInfo().player
        const at = bones.map((b) => { b.updateWorldMatrix(true, false); const e = b.matrixWorld.elements; return [e[12], e[13], e[14]] })
        const lean = (Math.atan2(at[1][2] - at[0][2], at[1][1] - at[0][1]) * 180) / Math.PI
        const feet = (Math.atan2((at[2][2] + at[3][2]) / 2 - at[0][2], at[0][1] - (at[2][1] + at[3][1]) / 2) * 180) / Math.PI
        rows.push({ i, lean, feet })
        each?.(i, p, at[0])
      }
      H().hold({ yaw: 0 })
      return rows
    }
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await B(() => void window.__bastions.startMode('fire', { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe: 'earth', rounds: 3, standoff: false, dojo: null } }))
  await page.waitForFunction(() => window.__bastions.duelInfo().active && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await B(async () => {
    const H = window.__bastions
    for (let i = 0; i < 60; i++) {
      if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
      H.skipIntro()
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    H.filmLook(true)
    H.freezeSim(true)
  })
  const still = await B(() => window.__fly(0, 0, 130))
  const gone = await B(() => window.__fly(0, 70, 130))
  const of = (rows, a, b, k) => rows.filter((r) => r.i >= a && r.i < b).map((r) => r[k])
  const mean = (l) => l.reduce((n, v) => n + v, 0) / l.length
  const [hover, back] = [mean(of(still, 60, 130, 'lean')), mean(of(still, 60, 130, 'feet'))]
  say('hanging still they are upright over the jets', Math.abs(hover) < 10 && Math.abs(back) < 12, `the trunk leans ${hover.toFixed(0)} deg, the feet hang ${back.toFixed(0)} deg ahead of the hips`)
  const cruise = mean(of(gone, 58, 70, 'lean'))
  say('at speed they lie in the wind', cruise > 36 && cruise < 56, `${cruise.toFixed(0)} deg`)
  const brake = Math.min(...of(gone, 70, 105, 'lean'))
  say('to brake they throw the body back', brake < -3 && brake > -30, `${brake.toFixed(0)} deg at most`)
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    fs.writeFileSync(path.join(OUT, 'strip.jpg'), Buffer.from((await B(() => {
      const H = window.__bastions
      const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]
      const [w, h] = [170, 210]
      const sheet = document.createElement('canvas')
      sheet.width = w * 9
      sheet.height = h
      const g = sheet.getContext('2d')
      window.__fly(24, 72, 118, (i, p, hips) => {
        const n = [18, 23, 32, 60, 76, 82, 88, 95, 117].indexOf(i)
        if (n < 0) return
        const y = hips[1] - H.groundHere(p.x, p.z).h
        H.pinCamera([p.x + 2.9, y + 0.15, p.z + 0.2], [p.x, y - 0.08, p.z])
        H.frameCost(1, false, H.filmClock())
        const s = Math.min(c.width / w, c.height / h)
        g.drawImage(c, (c.width - w * s) / 2, (c.height - h * s) / 2, w * s, h * s, w * n, 0, w - 2, h - 2)
      })
      H.pinCamera(null)
      return sheet.toDataURL('image/jpeg', 0.92)
    })).split(',')[1], 'base64'))
    for (const [width, height] of [[844, 390], [390, 844]]) {
      // (now and then the browser is not ready to be resized)
      for (let k = 0; ; k++) {
        try { await page.setViewportSize({ width, height }); break } catch (e) { if (k > 4) throw e }
        await page.waitForTimeout(400)
      }
      // (the last stretch in the game's own frames: the camera has to come after the warp, and `filmLook` draws none)
      await B(async () => {
        const H = window.__bastions
        window.__fly(0, 0, 40)
        H.warpFoe(7, -6)
        H.filmLook(false)
        H.hold({ yaw: 0, jump: true })
        H.freezeSim(false)
        for (let i = 0; i < 6; i++) await new Promise((r) => requestAnimationFrame(r))
        H.freezeSim(true)
        await new Promise((r) => requestAnimationFrame(r))
      })
      await page.screenshot({ path: path.join(OUT, `page-${width}x${height}.jpg`), type: 'jpeg', quality: 88 })
      await B(() => window.__bastions.filmLook(true))
    }
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
