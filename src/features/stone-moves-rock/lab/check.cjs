// Stone's rock in the built game (`npm run build` first), in a Duel: PASS / FAIL, about a minute, most of it the game loading.
// env: SIZE=844x390, OUT=<folder> for pictures, ROOT=dist (BEFORE=1: a build without the feature, to measure the same)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OUT, SIZE = '844x390', ROOT = 'dist', BEFORE } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const [width, height] = SIZE.split('x').map(Number)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const ok = (what, good, more = '') => { if (!good && !BEFORE) bad++; console.log(BEFORE ? 'WAS ' : good ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await browser.newPage({ viewport: { width: 211, height: 98 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, serviceWorkers: 'block' })
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = async () => {}
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(() => window.__bastions.startMode('earth', { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe: 'air', rounds: 3, standoff: false, dojo: 'stand' } }))
  await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(async () => {
    const H = window.__bastions
    for (let i = 0; i < 60; i++) {
      if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
      H.skipIntro()
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    H.filmLook(true)
    H.stillFoes(600, true)
  })
  const rocks = () => B(() => window.__bastions.programList().filter((p) => /eb-rock|stone/.test(p)))
  const was = new Set(await rocks())
  await page.setViewportSize({ width, height })
  /** Draws, keeps the picture, and says which share of a box in its middle glitters: a pixel far lighter than all but one of
   *  its eight neighbours (read in the same tick it is drawn in: a page's screenshot takes the software renderer seconds). */
  const look = async (name, box) => {
    const { url, share } = await B(([w, h]) => {
      window.__bastions.frameCost(1, false)
      const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]
      const url = c.toDataURL('image/jpeg', 0.9)
      const k = document.createElement('canvas')
      k.width = Math.round(c.width * w)
      k.height = Math.round(c.height * h)
      const x = k.getContext('2d')
      x.drawImage(c, (k.width - c.width) / 2, (k.height - c.height) / 2)
      const d = x.getImageData(0, 0, k.width, k.height).data
      const l = (i, j) => { const o = (j * k.width + i) * 4; return 0.21 * d[o] + 0.72 * d[o + 1] + 0.07 * d[o + 2] }
      let n = 0
      for (let j = 1; j < k.height - 1; j++) for (let i = 1; i < k.width - 1; i++) {
        const at = l(i, j)
        let less = 0
        for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) if ((u || v) && at - l(i + u, j + v) > 18) less++
        if (less >= 7) n++
      }
      return { url, share: n / ((k.width - 2) * (k.height - 2)) }
    }, box)
    if (OUT) {
      fs.mkdirSync(OUT, { recursive: true })
      fs.writeFileSync(path.join(OUT, `${name}-${SIZE}${BEFORE ? '-before' : ''}.jpg`), Buffer.from(url.split(',')[1], 'base64'))
    }
    return share * 100
  }
  /** `a`: which side of the hero (0 is their front), `far` and `y` in metres */
  const pin = (a, far, y) => B(([a, far, y]) => {
    const H = window.__bastions
    const p = H.snapshot().player
    const [sx, sz] = [Math.sin(p.yaw), Math.cos(p.yaw)]
    H.pinCamera([p.x + Math.sin(p.yaw + a) * far, y, p.z + Math.cos(p.yaw + a) * far], [p.x + sx * 0.9, 0.95, p.z + sz * 0.9])
  }, [a, far, y])

  // the guard's slabs, from either side
  await B(() => { const H = window.__bastions; H.hold({ block: true }); H.playOut(0.7, 0.05) })
  for (const [name, a] of [['guard-a', 0.35], ['guard-b', -0.75]]) {
    await pin(a, width > height ? 2.9 : 3.6, 1.35)
    const s = await look(name, width > height ? [0.2, 0.5] : [0.5, 0.25])
    ok(`${name}: the slabs do not glitter`, s < 0.05, `${s.toFixed(3)}% of the pixels`)
  }
  // the moves, from the game's own camera
  for (const [id, t] of [['stone-wall', 1.1], ['splitstone', 0.9], ['mountain-spikes', 1.1]]) {
    await B(([id, t]) => {
      const H = window.__bastions
      H.pinCamera(null)
      H.hold({ forward: 0 })
      H.playOut(1.6, 0.1)
      H.trial2Force('me', id)
      H.playOut(t, 0.05)
    }, [id, t])
    await look(id, [0.5, 0.5])
  }
  const more = (await rocks()).filter((p) => !was.has(p))
  ok('no program of the rock is made in the fight', !more.length, more.join(' ').slice(0, 300))
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
