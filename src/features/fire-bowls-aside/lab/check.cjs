// A duel with your back to the ring's fire bowls, in the built game (`npm run build` first), at both phone sizes: PASS / FAIL in
// about a minute, half of it the game loading. How much of the picture do the bowls and their fires change?
//   OUT=<folder> node src/features/fire-bowls-aside/lab/check.cjs
// env: EL=air, FOE=fire, OUT (pictures), ROOT=dist (a build from before fails, and OUT has the pictures from before)
const { chromium } = require('playwright')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')
const { EL = 'air', FOE = 'fire', OUT, ROOT = 'dist' } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return void r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const t0 = Date.now()
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${Math.round((Date.now() - t0) / 1000)}s`, what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await browser.newPage({ viewport: { width: 211, height: 98 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = async () => {}
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', duel: { foe } }), [EL, FOE])
  await page.waitForFunction(() => { window.__bastions.skipIntro(); return document.body.dataset.state === 'play' }, null, { polling: 100 })
  const programs = () => B(() => window.__bastions.programList().map(String))
  await B(() => {
    const H = window.__bastions
    H.advanceSim(5) // (past the call and the standoff)
    H.freezeSim(true)
    const { scene, renderer, post } = H.debug()
    const frames = (n) => new Promise((d) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : d()); f() })
    const page = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    const read = () => {
      post.render() // (the same moment again: nothing moves on in between)
      const c = renderer.domElement
      page.canvas.width = c.width
      page.canvas.height = c.height
      page.drawImage(c, 0, 0)
      return page.getImageData(0, 0, c.width, c.height).data
    }
    const differ = (a, b) => {
      let n = 0
      for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 60) n++
      return (n / (a.length / 4)) * 100
    }
    /** The hero `inside` m from the ring's edge before bowl `i`, `aside` m to its right, their back to it (`turn`: rad off that). */
    window.__stand = async (i, inside, right, turn) => {
      const a = scene.getObjectByName('combat-braziers').instanceMatrix.array
      const [bx, bz] = [a[i * 16 + 12], a[i * 16 + 14]]
      const r = Math.hypot(bx, bz)
      const [nx, nz] = [bx / r, bz / r]
      const [x, z] = [nx * (22 - inside) - nz * right, nz * (22 - inside) + nx * right]
      const yaw = Math.atan2(-nx, -nz) + turn
      H.setHealth(1)
      H.duelHeal()
      H.stillFoes(30, true)
      H.warp(x, z)
      H.warpFoe(x + Math.sin(yaw) * 3, z + Math.cos(yaw) * 3)
      H.hold({ yaw })
      H.playOut(1.4, 1 / 15)
      await frames(3)
    }
    window.__share = () => {
      const [bowls, fires] = ['combat-braziers', 'combat-sparks'].map((n) => scene.getObjectByName(n))
      const [one, two] = [read(), read()]
      bowls.visible = fires.visible = false
      const none = read()
      bowls.visible = fires.visible = true
      return { bowls: +differ(one, none).toFixed(1), noise: +differ(one, two).toFixed(1) }
    }
  })
  const was = new Set(await programs())
  if (OUT) fs.mkdirSync(OUT, { recursive: true })
  const spots = [['back-to-it', 1, 2, 0, 0], ['at-the-edge', 4, 0, 0.8, 0], ['turned', 7, 2, 0, 0.5]]
  await B(() => window.__stand(1, 2, 0, 0)) // (the first time the camera has a long way to come)
  for (const [width, height] of [[390, 844], [844, 390]]) {
    for (const [name, i, inside, right, turn] of spots) {
      await page.setViewportSize({ width: Math.round(width / 4), height: Math.round(height / 4) })
      const got = await B(async (a) => { await window.__stand(...a); return window.__share() }, [i, inside, right, turn])
      say(`${width}x${height} ${name}: the bowls leave the picture alone`, got.bowls - got.noise < 6, `they change ${got.bowls}% of it (two pictures of one moment: ${got.noise}%)`)
      if (!OUT) continue
      await page.setViewportSize({ width, height })
      await B(() => new Promise((d) => requestAnimationFrame(() => requestAnimationFrame(d))))
      await page.screenshot({ path: path.join(OUT, `${name}-${width}.jpg`), type: 'jpeg', quality: 90 })
    }
  }
  const more = (await programs()).filter((p) => !was.has(p) && /fire-bowls-aside/.test(p))
  say('no shader is made for it in the fight', !more.length, more.join(' ').slice(0, 300))
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
