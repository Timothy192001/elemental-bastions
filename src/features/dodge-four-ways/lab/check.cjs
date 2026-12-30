// The four dodges on the drawn body in the built game (`npm run build` first): PASS / FAIL, about a minute, nearly all of it the
// game loading. Measures the bones in a duel, and with OUT makes film strips and the page as it is played.
//   node src/features/dodge-four-ways/lab/check.cjs
// env: OWN=fire FOE=earth, SIZES=844x390,390x844, OUT=<folder> for pictures, ROOT=dist (BEFORE=1: a build without the feature,
// for pictures to compare)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'fire', FOE = 'earth', SIZES = '844x390,390x844', OUT, ROOT = 'dist', BEFORE, MODE = 'duel' } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const ok = (what, good, more = '') => { if (!good) bad++; console.log(good ? 'PASS' : 'FAIL', what, more) }
/** the stick, and from where it is filmed: across the way it goes */
const WAYS = { forward: [{ forward: 1 }, [-3.1, 1.3, 0.3]], back: [{ forward: -1 }, [-3.1, 1.3, 0.3]], left: [{ strafe: -1 }, [0, 1.3, -3.2]], right: [{ strafe: 1 }, [0, 1.3, -3.2]] }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 96, height: 96 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([el, foe, mode]) => void window.__bastions.startMode(el, { mode, map: 'sanctuary', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false } }), [OWN, FOE, MODE])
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
    const NAMES = ['pelvis', 'spine_03', 'Head', 'upperarm_l', 'upperarm_r', 'ball_l', 'ball_r']
    let hips = null
    const joints = (p) => {
      if (!hips) H.debug().scene.traverse((o) => {
        if (hips || o.name !== 'pelvis') return
        for (let a = o; a; a = a.parent) if (!a.visible) return
        o.updateWorldMatrix(true, false)
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - p.x, e[14] - p.z) < 0.6) hips = o
      })
      const out = {}
      for (const n of NAMES) {
        const b = n === 'pelvis' ? hips : hips.getObjectByName(n)
        b.updateWorldMatrix(true, false)
        out[n] = [...b.matrixWorld.elements].slice(12, 15)
      }
      return out
    }
    window.__ready = () => {
      H.hold({})
      H.duelHeal()
      H.stillFoes(600, true)
      H.warp(6, -6)
      H.warpFoe(6, 8)
      H.playOut(1.4, 1 / 60)
    }
    window.__roll = (stick) => {
      window.__ready()
      const from = H.duelInfo().player
      const start = joints(from)
      H.hold(stick)
      H.act('dodge')
      const rows = []
      for (let i = 0; i < 24; i++) {
        const { me } = H.playOut(1 / 60 - 1e-5, 1 / 60).at(-1)
        if (!i) H.hold({})
        rows.push({ me, j: joints(H.duelInfo().player) })
      }
      const to = H.duelInfo().player
      // (the ground of the arena is not level: what a boot stands on before and after says how high it is on the way)
      H.playOut(0.8, 1 / 60)
      const end = joints(H.duelInfo().player)
      return { rows, went: [to.x - from.x, to.z - from.z], start, end }
    }
    window.__film = (stick, cam) => {
      window.__ready()
      H.hold(stick)
      H.act('dodge')
      const big = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]
      const sheet = document.createElement('canvas')
      sheet.width = 8 * 240
      sheet.height = 304
      const g = sheet.getContext('2d')
      for (let i = 0; i < 8; i++) {
        H.playOut(0.05 - 1e-5, 1 / 60)
        const p = H.duelInfo().player
        H.pinCamera([p.x + cam[0], cam[1], p.z + cam[2]], [p.x, 0.9, p.z])
        H.frameCost(1, false, H.filmClock())
        g.drawImage(big, i * 240, 0, 240, 304)
      }
      H.hold({})
      H.pinCamera(null)
      return sheet.toDataURL('image/jpeg', 0.9)
    }
  })
  for (const [name, [stick]] of Object.entries(WAYS)) {
    const { rows, went, start, end } = await B((s) => window.__roll(s), stick)
    const boot = (j) => Math.min(j.ball_l[1], j.ball_r[1]) - 0.02
    const far = (r) => Math.min(1, Math.hypot(r.j.pelvis[0] - start.pelvis[0], r.j.pelvis[2] - start.pelvis[2]) / Math.hypot(...went))
    const over = (r, y) => y - (boot(start) + (boot(end) - boot(start)) * far(r))
    const head = Math.min(...rows.map((r) => over(r, r.j.Head[1])))
    const low = Math.min(...rows.map((r) => over(r, Math.min(r.j.Head[1], r.j.pelvis[1], r.j.spine_03[1]))))
    let slide = 0
    for (let i = 1; i < rows.length; i++) {
      const b = rows[i].j.ball_l[1] < rows[i].j.ball_r[1] ? 'ball_l' : 'ball_r'
      const [at, was] = [rows[i].j[b], rows[i - 1].j[b]]
      if (over(rows[i], at[1]) < 0.08) slide += Math.hypot(at[0] - was[0], at[2] - was[2])
    }
    const say = `${rows[8].me}; went ${Math.hypot(...went).toFixed(2)} m, head down to ${head.toFixed(2)} m, lowest of head and back ${low.toFixed(2)} m, boots over the ground ${slide.toFixed(2)} m`
    if (BEFORE) console.log('    ', name, say)
    else ok(`${name}: rolls that way`, rows[8].me.startsWith(`move:dash.${name[0]}`) && Math.hypot(...went) > 3.2 && Math.hypot(...went) < 4.4 && head < 0.6 && low > 0, say)
  }
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    await page.setViewportSize({ width: 240, height: 304 })
    for (const [name, [stick, cam]] of Object.entries(WAYS)) fs.writeFileSync(path.join(OUT, `${name}.jpg`), Buffer.from((await B(([s, c]) => window.__film(s, c), [stick, cam])).split(',')[1], 'base64'))
    // the page as it is played, HUD and all, in the middle of a roll
    for (const size of SIZES.split(',')) {
      const [width, height] = size.split('x').map(Number)
      await page.setViewportSize({ width, height })
      await B(async () => {
        const H = window.__bastions
        for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r))
        window.__ready()
        H.hold({ strafe: 1 })
        H.act('dodge')
        H.playOut(0.17, 1 / 60)
        H.hold({})
        H.frameCost(1, false, H.filmClock())
        // (the game's own next frames would go on: the picture is kept in the canvas's place under the HUD)
        const big = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]
        const img = new Image()
        img.id = 'lab-still'
        img.src = big.toDataURL('image/jpeg', 0.95)
        img.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:0'
        await img.decode()
        big.after(img)
      })
      await page.screenshot({ path: path.join(OUT, `page-${size}.jpg`), type: 'jpeg', quality: 88 })
      await B(() => document.getElementById('lab-still').remove())
    }
  }
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
