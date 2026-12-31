// A beaten fighter looks up, in the built game (`npm run build` first): PASS / FAIL, about a minute, most of it the game loading.
// Loses a duel of one round, lets the game run on by itself, and measures the lashes on the hero's drawn head: while they lie
// there (eyes shut), and with the head up again.
//   node src/features/rise-from-defeat/lab/check.cjs
// env: OWN=fire|earth|water|air, SIZE=844x390 (or 390x844), OUT=<folder> for the page as a player sees it,
//      ROOT=dist (a build from before fails)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'fire', SIZE = '844x390', ROOT = 'dist', OUT } = process.env
const FOE = OWN === 'earth' ? 'air' : 'earth'
const [width, height] = SIZE.split('x').map(Number)
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const t0 = Date.now()
const mark = (what) => process.env.TIMES && console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s: ${what}`)
const say = (what, good, more = '') => { if (!good) bad++; console.log(good ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (small while it loads and runs: drawing in software is what takes the time)
  const page = await browser.newPage({ viewport: { width: 200, height: 120 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(100000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off|could not be moved/.test(m.text()) ? errors.push(m.text().slice(0, 300)) : 0)
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn body is found)
    const scenes = (window.__scenes = [])
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    /** the hero's root: the visible body nearest to them */
    window.__hero = () => {
      const { x, z } = window.__bastions.duelInfo().player
      let hips = null
      for (const s of scenes) s.traverse((o) => {
        if (hips || o.name !== 'pelvis') return
        for (let a = o; a; a = a.parent) if (!a.visible) return
        o.updateWorldMatrix(true, false)
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - x, e[14] - z) < 0.8) hips = o
      })
      let top = hips
      while (top?.parent && !top.parent.isScene) top = top.parent
      return top && { top, head: hips.getObjectByName('Head') }
    }
    /** how high the lashes are on the head as it was made (mm): they ride on the upper lids */
    window.__lashes = (top) => {
      let sum = 0
      let n = 0
      top.traverse((o) => {
        const parts = o.geometry?.userData.parts
        if (n || !o.isMesh || !o.visible || !parts) return
        const p = o.geometry.attributes.position
        for (let i = 0; i < p.count; i++) if ((parts.names ? parts.names[parts.of[i]] : parts[i]) === 'Lashes') { sum += p.getY(i); n++ }
      })
      return n ? (sum / n) * 1000 : NaN
    }
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await B(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 1, standoff: false, dojo: null } }), [OWN, FOE])
  await page.waitForFunction(() => window.__bastions.duelInfo().active && !window.__bastions.loadInfo().up, null, { polling: 100 })
  mark('in the duel')
  await B(async (hold) => {
    const H = window.__bastions
    // (without drawing it a frame takes next to no time; but the ending's camera goes by where a drawn body stands)
    const { post, camera } = H.debug()
    const place = () => { camera.updateMatrixWorld(); for (const s of window.__scenes) s.updateMatrixWorld() }
    const draw = post.render
    window.__draw = (on) => { post.render = on ? draw : place }
    window.__draw(false)
    for (let i = 0; i < 60; i++) {
      if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
      H.skipIntro()
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    H.stillFoes(999, true)
    H.warp(0, -14)
    H.warpFoe(0, -11)
    H.playOut(1, 1 / 60)
    // (a fight opens with a glide of the camera on the page's own frames; while it lasts the ending cannot have the camera)
    for (let i = 0; i < 80; i++) await new Promise((r) => requestAnimationFrame(r))
    window.__body = window.__hero()
    window.__open = window.__lashes(window.__body.top)
    H.hurtPlayer(9999, 0)
    // from here on the game runs by itself, as a player has it
    window.__rows = []
    const t0 = performance.now()
    let seen = 0
    window.__held = false
    const look = () => {
      requestAnimationFrame(look)
      if (performance.now() - seen < 60) return
      seen = performance.now()
      const { top, head } = window.__body
      head.updateWorldMatrix(true, false)
      const e = head.matrixWorld.elements
      window.__rows.push({ t: (performance.now() - t0) / 1000, lash: window.__lashes(top), up: e[9], state: H.snapshot().state })
      if (hold && !window.__held && H.duelInfo().status === 'lost' && window.__rows[window.__rows.length - 1].t > hold) {
        window.__held = true
        H.filmLook(true)
      }
    }
    look()
  }, OUT ? +(process.env.AT || 3.7) : 0)
  if (OUT) {
    // the last moment before the end sheet: the game is held in it until the picture is taken
    await page.waitForFunction(() => window.__held, null, { polling: 50 })
    fs.mkdirSync(OUT, { recursive: true })
    await page.setViewportSize({ width, height })
    await B(async () => { window.__draw(true); await new Promise((r) => setTimeout(r, 200)); const H = window.__bastions; H.frameCost(1, false, H.filmClock()) })
    await page.screenshot({ path: path.join(OUT, `page-${OWN}-${SIZE}.jpg`), type: 'jpeg', quality: 90 })
    await page.setViewportSize({ width: 200, height: 120 })
    await B(() => { window.__draw(false); window.__bastions.filmLook(false) })
  }
  await page.waitForFunction(() => window.__rows[window.__rows.length - 1].state === 'ended', null, { polling: 100 })
  await page.waitForTimeout(2500)
  mark('the end sheet')
  const got = await B(() => ({ open: window.__open, rows: window.__rows }))
  if (process.env.ROWS) for (const r of got.rows) console.log(JSON.stringify(r))
  const shut = Math.min(...got.rows.map((r) => r.lash))
  const range = got.open - shut
  const share = (r) => (r.lash - shut) / range
  const end = got.rows.filter((r) => r.state === 'ended').map(share).sort((a, b) => a - b)
  say('they fall with their eyes shut', range > 1.5, `the lashes come down ${range.toFixed(1)} mm`)
  say('with the head up again, the eyes are open', end.length > 3 && end[end.length >> 1] > 0.6, `${(100 * end[end.length >> 1]).toFixed(0)}% as far as in the fight`)
  const sheet = got.rows.findIndex((r) => r.state === 'ended')
  const last = got.rows[sheet - 1]
  if (!OUT) say('the head is up, eyes open, before the end sheet comes', last.up > -0.6 && share(last) > 0.6, `the face looks ${(Math.asin(Math.min(1, -last.up)) * 57.3).toFixed(0)} degrees down, eyes ${(100 * share(last)).toFixed(0)}% open`)
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
