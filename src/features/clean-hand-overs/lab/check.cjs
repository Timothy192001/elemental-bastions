// The boots of the player's chain of blows in a duel in the built game (npm run build first), measured on the bones that are drawn:
// PASS / FAIL, about a minute, most of it the game loading.
//   node src/features/clean-hand-overs/lab/check.cjs
// env: OWN=air (fire, water, earth), FOE=water, ROOT=dist (a build from before shows what it was), OUT=<folder> for a film strip from
// the side and the page as it is played, SIZE=844x390 (or 390x844) for that page. No more than two at once.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'air', FOE = 'water', SIZE = '844x390', OUT, ROOT = 'dist' } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const [width, height] = SIZE.split('x').map(Number)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${OWN}: ${what}`, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 96, height: 96 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text()) ? errors.push(m.text().slice(0, 300)) : 0)
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn skeleton is found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    /** the hips and the balls of both feet of whoever stands at (x, z) */
    window.__bones = (x, z) => {
      let hips = null
      for (const s of scenes) s.traverse((o) => {
        if (hips || o.name !== 'pelvis') return
        for (let a = o; a; a = a.parent) if (!a.visible) return
        o.updateWorldMatrix(true, false)
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - x, e[14] - z) < 0.6) hips = o
      })
      return hips && [hips, hips.getObjectByName('ball_l'), hips.getObjectByName('ball_r')]
    }
    /** the player on their feet, 2 m from a foe who stands */
    window.__ready = async () => {
      const H = window.__bastions
      H.filmLook(false)
      H.hold({ yaw: 0 })
      // (some features go by the frames that are drawn: without a few of them no second blow comes)
      for (let i = 0; i < 8; i++) await new Promise((r) => requestAnimationFrame(r))
      H.filmLook(true)
      H.stillFoes(999, true)
      H.healFoes()
      H.duelHeal()
      H.warp(0, 9)
      H.warpFoe(0, 11)
      H.hold({ yaw: 0 })
      H.playOut(1.2, 1 / 60)
    }
    /** tick `i` of a chain: the button is tapped five times a second */
    window.__tick = (i, last) => {
      const H = window.__bastions
      H.hold(i % 12 < 4 && i < last ? { yaw: 0, attack: true } : { yaw: 0 })
      H.playOut(1 / 60 - 1e-5, 1 / 60)
    }
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false, dojo: null } }), [OWN, FOE])
  await page.waitForFunction(() => ['intro', 'play'].includes(window.__bastions.state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(async () => {
    const H = window.__bastions
    H.skipIntro()
    for (let i = 0; i < 60; i++) {
      if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
      H.skipIntro()
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
  })
  const got = await B(async () => {
    const H = window.__bastions
    let worst = { jolt: 0, at: '' }
    let blows = 0
    for (const last of [8, 22, 34, 50]) {
      await window.__ready()
      const { x, z } = H.duelInfo().player
      const bones = window.__bones(x, z)
      if (!bones) return null
      const rows = []
      let was = -1
      for (let i = 0; i < 110; i++) {
        window.__tick(i, last)
        rows.push(bones.map((b) => { b.updateWorldMatrix(true, false); return [12, 13, 14].map((k) => b.matrixWorld.elements[k]) }))
        const { step } = H.punchInfo()
        if (step !== was && step >= 0) blows++
        was = step
        if (i < 2) continue
        const [a, b, c] = rows.slice(-3)
        // (against the hips: a blow carries the whole body in)
        for (const k of [1, 2]) {
          const jolt = Math.hypot(...[0, 1, 2].map((n) => c[k][n] - c[0][n] - 2 * (b[k][n] - b[0][n]) + a[k][n] - a[0][n]))
          if (jolt > worst.jolt) worst = { jolt, at: `tick ${i}, blow ${step + 1}` }
        }
      }
    }
    return { ...worst, blows }
  })
  say('blows are struck', !!got && got.blows >= 6, got ? `${got.blows}` : 'no body')
  say('no boot jumps', !!got && got.jolt < 0.36, got && `the hardest jolt is ${Math.round(got.jolt * 100)} cm (${got.at})`)
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    await page.setViewportSize({ width: 640, height: 640 })
    const strip = await B(async () => {
      const H = window.__bastions
      await new Promise((r) => setTimeout(r, 300))
      await window.__ready()
      const n = 9
      const sheet = document.createElement('canvas')
      sheet.width = 240 * n
      sheet.height = 300
      const g = sheet.getContext('2d')
      const c = [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]
      for (let i = 0; i < 18 + n; i++) {
        window.__tick(i, 34)
        if (i < 18) continue
        const { x, z } = H.duelInfo().player
        const y = H.groundHere(x, z).h
        H.pinCamera([x + 1.7, y + 0.45, z + 0.1], [x, y + 0.38, z + 0.1])
        H.frameCost(1, false, H.filmClock())
        const h = c.height
        g.drawImage(c, (c.width - h * 0.8) / 2, 0, h * 0.8, h, 240 * (i - 18), 0, 240, 300)
      }
      H.pinCamera(null)
      H.hold({})
      return sheet.toDataURL('image/jpeg', 0.92)
    })
    fs.writeFileSync(path.join(OUT, `strip-${OWN}.jpg`), Buffer.from(strip.split(',')[1], 'base64'))
    // the page as it is played, HUD and all, in the middle of the chain
    await page.setViewportSize({ width, height })
    await B(async () => {
      const H = window.__bastions
      await window.__ready()
      H.filmLook(false)
      for (let i = 0; i < 15; i++) await new Promise((r) => requestAnimationFrame(r))
      for (let i = 0; i < 24; i++) window.__tick(i, 34)
      H.freezeSim(true)
      await new Promise((r) => requestAnimationFrame(r))
    })
    await page.screenshot({ path: path.join(OUT, `page-${OWN}-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
