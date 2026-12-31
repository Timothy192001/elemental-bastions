// Fighters who circle, in the built game (npm run build first): PASS / FAIL, about a minute, most of it the game loading.
// The hero steps round and back in a duel, slowly and at a run, with and without a guard, and the drawn boots are measured.
//   node src/features/circling-steps/lab/check.cjs
// env: OWN=fire FOE=earth, ROOT=dist (a build from before shows what it was), OUT=<folder> for a film strip and the page at both
//      phone sizes instead of measuring
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'fire', FOE = 'earth', OUT, ROOT = 'dist' } = process.env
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
/** the stick (right, ahead), a guard, and the most of the way (%) that both boots may be on the move */
const CASES = {
  'aside, slowly': [0.3, 0, false, 24],
  'the other way': [-0.3, 0, false, 24],
  'aside, half a stick': [0.5, 0, false, 24],
  'aside, a full stick': [1, 0, false, 50],
  'slantwise back': [0.4, -0.4, false, 12],
  'straight back': [0, -0.5, false, 8],
  'aside behind a guard': [1, 0, true, 24],
}
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (small while it loads: drawing in software is what takes the time; a window of 96 px cannot always be made larger again)
  const page = await browser.newPage({ viewport: OUT ? { width: 240, height: 150 } : { width: 96, height: 96 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(100000)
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
    const boots = () => {
      const p = H().duelInfo().player
      let hips = null
      for (const s of scenes) s.traverse((o) => {
        if (hips || o.name !== 'pelvis') return
        for (let t = o; t; t = t.parent) if (!t.visible) return
        o.updateWorldMatrix(true, false)
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - p.x, e[14] - p.z) < 0.8) hips = o
      })
      return ['ball_l', 'ball_r'].map((n) => hips.getObjectByName(n))
    }
    /** Two and a half seconds of it (a few strides) after it has got going; `each` is called after every frame. */
    window.__go = ([strafe, forward, block], each) => {
      H().stillFoes(999, true)
      H().duelHeal()
      H().hold({ yaw: 0 })
      H().warp(8, -8)
      H().warpFoe(8, 14)
      H().playOut(1.2, 1 / 30)
      H().hold({ yaw: 0, strafe, forward, block })
      H().playOut(0.7, 1 / 60)
      const bones = boots()
      let [way, both, was] = [0, 0, null]
      for (let i = 0; i < 150; i++) {
        H().playOut(1 / 60 - 1e-5, 1 / 60)
        const p = H().duelInfo().player
        const at = [[p.x, p.z], ...bones.map((b) => { b.updateWorldMatrix(true, false); const e = b.matrixWorld.elements; return [e[12], e[14]] })]
        if (was) {
          const [body, l, r] = at.map((a, k) => Math.hypot(a[0] - was[k][0], a[1] - was[k][1]))
          way += body
          both += Math.min(l, r)
        }
        was = at
        each?.(i, p)
      }
      return (both / way) * 100
    }
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', map: 'sanctuary', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false } }), [OWN, FOE])
  await page.waitForFunction(() => ['intro', 'play'].includes(window.__bastions.state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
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
  /** (now and then the browser takes its window for a minimized one, and will not resize it) */
  const size = async (width, height) => {
    for (let k = 0; ; k++) {
      try { return await page.setViewportSize({ width, height }) } catch (e) { if (k > 8) throw e }
      const cdp = await page.context().newCDPSession(page)
      const { windowId } = await cdp.send('Browser.getWindowForTarget')
      await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } }).catch(() => {})
      await page.waitForTimeout(300)
    }
  }
  if (!OUT) {
    for (const [name, [x, z, block, most]] of Object.entries(CASES)) {
      const got = await B((c) => window.__go(c), [x, z, block])
      say(`${name}: a boot stands`, got < most, `both on the move for ${got.toFixed(0)}% of the way`)
    }
  } else {
    fs.mkdirSync(OUT, { recursive: true })
    await size(340, 300)
    const strip = await B(() => {
      const H = window.__bastions
      const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]
      const [w, h, n] = [200, 170, 9]
      const sheet = document.createElement('canvas')
      sheet.width = w * n
      sheet.height = h * 2
      const g = sheet.getContext('2d')
      ;[[0.5, 0, false], [-0.3, 0, false]].forEach((way, row) => {
        // the camera stands still, before their legs: a boot that stands is in the same place from picture to picture
        let from = null
        window.__go(way, (i, p) => {
          if (i % 4 || i >= n * 4) return
          const y = H.groundHere(p.x, p.z).h
          from ??= [p.x - way[0] * 1.4, p.z]
          H.pinCamera([from[0], y + 0.75, from[1] + 2.6], [from[0], y + 0.5, from[1]])
          H.frameCost(1, false, H.filmClock())
          const s = Math.min(c.width / w, c.height / h)
          g.drawImage(c, (c.width - w * s) / 2, (c.height - h * s) / 2, w * s, h * s, w * (i / 4), h * row, w - 2, h - 2)
        })
      })
      H.pinCamera(null)
      return sheet.toDataURL('image/jpeg', 0.92)
    })
    fs.writeFileSync(path.join(OUT, `strip-${OWN}.jpg`), Buffer.from(strip.split(',')[1], 'base64'))
    // the page as it is played, by the game's own frames (`filmLook` draws none; the camera follows only in them)
    await size(240, 150)
    await B(async () => {
      const H = window.__bastions
      H.filmLook(false)
      H.hold({ yaw: 0 })
      H.warp(8, -8)
      H.warpFoe(8, -3)
      H.freezeSim(false)
      const until = performance.now() + 4000
      for (let i = 0; i < 90 && performance.now() < until; i++) {
        if (i === 50) H.hold({ yaw: 0, strafe: 0.5 })
        await new Promise((r) => requestAnimationFrame(r))
      }
      H.freezeSim(true)
    })
    for (const [width, height] of [[844, 390], [390, 844]]) {
      await size(width, height)
      await B(async () => { for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r)) })
      await page.screenshot({ path: path.join(OUT, `page-${OWN}-${width}x${height}.jpg`), type: 'jpeg', quality: 88 })
    }
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
