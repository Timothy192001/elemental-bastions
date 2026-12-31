// Skills thrown while circling a foe in the built game (npm run build first): PASS / FAIL, about a minute, most of it the game loading.
// Do the boots step on under the skill, or skate along?
//   OUT=<folder> node src/features/cast-on-the-move/lab/check.cjs
// env: OWN=fire|water|earth|air, MOVE=<one of OWN's skills>, FOE, WAY=side|ahead|back, SIZE=844x390 (the picture of the page), ROOT=dist (a build from before
//      shows what it was), OUT=<folder> for pictures
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'fire', FOE = 'earth', WAY = 'side', SIZE = '844x390', ROOT = 'dist', OUT } = process.env
const MOVE = process.env.MOVE || { fire: 'fire-ball', water: 'water-jet', earth: 'slab-shot', air: 'air-push' }[OWN]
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
const say = (what, good, more = '') => { if (!good) bad++; console.log(good ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ // (small while it loads: drawing in software is what takes the time)
    viewport: { width: 160, height: 160 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text()) ? errors.push(m.text().slice(0, 300)) : 0)
  await page.addInitScript(([way, move]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn skeleton is found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    /** the balls of both feet of whoever stands at (x, z) */
    window.__feet = (x, z) => {
      let hips = null
      for (const s of scenes) s.traverse((o) => {
        if (hips || o.name !== 'pelvis') return
        for (let a = o; a; a = a.parent) if (!a.visible) return
        o.updateWorldMatrix(true, false)
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - x, e[14] - z) < 0.6) hips = o
      })
      return hips && [hips.getObjectByName('ball_l'), hips.getObjectByName('ball_r')]
    }
    /** on their feet, 9 m from a foe who stands (out of reach: nobody is thrown at anybody) */
    window.__ready = async () => {
      const H = window.__bastions
      H.filmLook(false)
      H.hold({ yaw: 0 })
      for (let i = 0; i < 8; i++) await new Promise((r) => requestAnimationFrame(r))
      H.filmLook(true)
      H.stillFoes(999, true)
      H.healFoes()
      H.duelHeal()
      H.warp(0, -12)
      H.warpFoe(0, -3)
      H.hold({ yaw: 0 })
      H.playOut(1.4, 1 / 60)
    }
    /** tick `i`: on their way, and at the 40th the skill; true while it has the arms */
    window.__tick = (i) => {
      const H = window.__bastions
      const go = { side: { strafe: 1 }, ahead: { forward: 0.45 }, back: { forward: -1 } }[way]
      H.hold({ yaw: 0, ...go })
      if (i === 40) H.trial2Force('me', move, true)
      const [state, clip] = H.playOut(1 / 60 - 1e-5, 1 / 60)[0].me.split(' ')
      return state.startsWith('move') ? clip : ''
    }
  }, [WAY, MOVE])
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await B(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false, dojo: null } }), [OWN, FOE])
  await page.waitForFunction(() => window.__bastions.duelInfo().active && !window.__bastions.loadInfo().up, null, { polling: 100 })
  const got = await B(async () => {
    const H = window.__bastions
    for (let i = 0; i < 60; i++) {
      if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
      H.skipIntro()
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    const all = { blows: 0, slid: 0, way: 0, walkSlid: 0, walkWay: 0, jolt: 0, fast: 0, slow: 9 }
    for (let round = 0; round < 2; round++) {
      await window.__ready()
      let p = H.duelInfo().player
      const feet = window.__feet(p.x, p.z)
      if (!feet) return null
      const pos = () => feet.map((b) => { b.updateWorldMatrix(true, false); return [12, 13, 14].map((k) => b.matrixWorld.elements[k]) })
      const over = (q) => q[1] - H.groundHere(q[0], q[2]).h
      const rest = pos().map(over)
      let was = pos()
      let was2 = was
      let step = ''
      for (let i = 0; i < 130; i++) {
        const on = window.__tick(i)
        const q = H.duelInfo().player
        const now = pos()
        if (on && !step) { all.blows++; all.clip = on }
        const go = Math.hypot(q.x - p.x, q.z - p.z)
        let s = 0
        for (const k of [0, 1]) {
          const d = Math.hypot(now[k][0] - was[k][0], now[k][2] - was[k][2])
          if (over(now[k]) - rest[k] < 0.025 && d * 60 > 0.5) s += d
          if (on) all.jolt = Math.max(all.jolt, Math.hypot(...[0, 1, 2].map((n) => now[k][n] - 2 * was[k][n] + was2[k][n])))
        }
        if (on) {
          all.slid += s
          all.way += go
          all.fast = Math.max(all.fast, go * 60)
          all.slow = Math.min(all.slow, go * 60)
        } else if (i >= 20 && i < 40) {
          all.walkSlid += s
          all.walkWay += go
        }
        step = on
        was2 = was
        was = now
        p = q
      }
    }
    H.hold({})
    return { clip: all.clip, casts: all.blows, slides: Math.round((all.slid / all.way) * 100), walking: Math.round((all.walkSlid / all.walkWay) * 100), jolt: Math.round(all.jolt * 100), speed: `${all.slow.toFixed(1)}-${all.fast.toFixed(1)}` }
  })
  say(`${MOVE} is thrown on the move`, !!got && got.casts >= 2, JSON.stringify(got))
  say('the boots step on under them', !!got && got.slides < 85, got && `they slide ${got.slides}% of the way (a walk as slow as that: 30 to 60; ${got.walking} before it, going faster)`)
  say('no boot is torn along', !!got && got.jolt < 25, got && `${got.jolt} cm`)
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    await page.setViewportSize({ width: 400, height: 400 })
    const strip = await B(async (way) => {
      const H = window.__bastions
      await window.__ready()
      const n = 9
      const sheet = document.createElement('canvas')
      sheet.width = 190 * n
      sheet.height = 260
      const g = sheet.getContext('2d')
      const c = [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]
      let spot = null
      // (they go 1 to 2 m in it: the middle of the way)
      const on = way === 'back' ? -1 : 0.7
      for (let i = 0; i < 40 + 3 * n; i++) {
        window.__tick(i)
        if (i < 40 || (i - 40) % 3) continue
        const { x, z } = H.duelInfo().player
        const y = H.groundHere(x, z).h
        spot ??= [x, z]
        // (the camera stands, so that a boot that stands does so in the picture)
        const by = way === 'side' ? [spot[0] - 0.6, 0.9, spot[1] - 3.1] : [spot[0] + 4, 0.9, spot[1] + on]
        H.pinCamera([by[0], y + by[1], by[2]], way === 'side' ? [spot[0] - 0.6, y + 0.85, spot[1]] : [spot[0], y + 0.85, spot[1] + on])
        H.frameCost(1, false, H.filmClock())
        const w = (c.height * 190) / 260
        g.drawImage(c, (c.width - w) / 2, 0, w, c.height, (190 * (i - 40)) / 3, 0, 190, 260)
      }
      H.pinCamera(null)
      H.hold({})
      return sheet.toDataURL('image/jpeg', 0.92)
    }, WAY)
    fs.writeFileSync(path.join(OUT, `strip-${OWN}-${WAY}.jpg`), Buffer.from(strip.split(',')[1], 'base64'))
    await page.setViewportSize({ width, height })
    await B(async () => {
      const H = window.__bastions
      await window.__ready()
      for (let i = 0; i < 52; i++) window.__tick(i)
      H.filmLook(false)
      H.freezeSim(true)
      for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r))
    })
    await page.screenshot({ path: path.join(OUT, `page-${OWN}-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
