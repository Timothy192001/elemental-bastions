// The walk-up before a siege in the built game (npm run build first): PASS / FAIL, about a minute and a half, most of it the game loading.
// How much of the screen the bars leave, whether the commander's face is in the picture, whether the title fits.
//   SIZE=390x844 SIDE=defender node src/features/siege-upright-opening/lab/check.cjs
// env: SIZE, SIDE=attacker|defender, OWN=flame FOE=stone, ROOT=dist (a build from before shows what it was), OUT=<folder> for pictures
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { SIZE = '390x844', SIDE = 'defender', OWN = 'flame', FOE = 'stone', ROOT = 'dist', OUT } = process.env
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
const ok = (what, good, more = '') => { if (!good) bad++; console.log(good ? 'PASS' : 'FAIL', what, more) }
/** seconds into the walk-up (of 8), and whether the commander is what the shot is about */
const AT = [[0.6, true], [2.2, true], [3.4, false], [3.9, false], [5, false], [6.6, true], [7.2, true]]

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript((own) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: own, resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene and renderer that is made: that is how the drawn bodies and the camera are found)
    const scenes = []
    let camera = null
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => {
      const o = e.detail
      if (o.isScene) scenes.push(o)
      if (!o.render || !o.shadowMap) return
      const { render } = o
      o.render = function (s, c) { if (c.isPerspectiveCamera && c.aspect < 4) camera = c; return render.apply(this, arguments) }
    })
    /** the nearest head: where it is on the page (0-1 from the left and the top), and how far away */
    window.__face = () => {
      let best = null
      for (const s of scenes) s.traverse((o) => {
        if (o.name !== 'Head') return
        for (let a = o; a; a = a.parent) if (!a.visible) return
        o.updateWorldMatrix(true, false)
        const v = camera.position.clone().setFromMatrixPosition(o.matrixWorld)
        const far = v.distanceTo(camera.position)
        v.project(camera)
        if (v.z < 1 && (!best || far < best.far)) best = { far, x: v.x / 2 + 0.5, y: 0.5 - v.y / 2 }
      })
      return best
    }
  }, OWN)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await page.evaluate(([side, own, foe]) => void window.__bastions.startSiege(side, own, foe), [SIDE, OWN, FOE])
  await page.waitForFunction(() => document.querySelector('.ebsw-root') && !window.__bastions.loadInfo().up, null, { polling: 50 })
  // the page's clock goes on only when it is told to: a twentieth of a second a frame
  await page.evaluate(() => {
    let now = performance.now()
    let wait = []
    performance.now = () => now
    window.requestAnimationFrame = (f) => wait.push(f)
    window.__step = (n) => { while (n-- > 0) { now += 50; const all = wait; wait = []; for (const f of all) f(now) } }
  })
  await page.waitForTimeout(150)
  if (OUT) fs.mkdirSync(OUT, { recursive: true })
  let was = 0
  for (const [t, hero] of AT) {
    // (what is not looked at is drawn small, in the same shape)
    await page.setViewportSize({ width: Math.round(width / 5), height: Math.round(height / 5) })
    await page.evaluate((n) => window.__step(n), Math.round((t - was) * 20) - 2)
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(80)
    await page.evaluate(() => window.__step(2))
    was = t
    const got = await page.evaluate(() => {
      const box = (q) => { const r = document.querySelector(q)?.getBoundingClientRect(); return r && { top: r.top / innerHeight, bottom: r.bottom / innerHeight, left: r.left, right: r.right } }
      const card = document.querySelector('.ebsw-title')
      const words = document.createRange()
      if (card) words.selectNodeContents(card)
      const w = words.getBoundingClientRect()
      return { top: box('.ebsw-bar.top')?.bottom, foot: box('.ebsw-bar.bottom')?.top, on: !!card?.classList.contains('on'), title: { left: w.left, right: innerWidth - w.right, top: w.top / innerHeight, bottom: w.bottom / innerHeight }, face: window.__face(), skip: box('.ebsw-skip') }
    })
    if (got.top === undefined) { ok(`${t} s: the walk-up still plays`, false); break }
    ok(`${t} s: the picture fills the screen`, got.foot - got.top > 0.75, `${Math.round((got.foot - got.top) * 100)}% of its height`)
    if (hero) ok(`${t} s: the commander's face is in it`, !!got.face && got.face.y > got.top + 0.02 && got.face.y < got.foot - 0.05 && got.face.x > 0.08 && got.face.x < 0.92, got.face && `${Math.round(got.face.x * 100)}% from the left, ${Math.round(got.face.y * 100)}% from the top`)
    if (got.on) ok(`${t} s: the title is on the picture, inside the edges`, got.title.left >= 12 && got.title.right >= 12 && got.title.top > got.top && got.title.bottom <= got.foot + 0.005)
    if (OUT) await page.screenshot({ path: path.join(OUT, `${SIDE}-${SIZE}-${t}.jpg`), type: 'jpeg', quality: 88 })
  }
  // to its end: the game has the picture back
  await page.setViewportSize({ width: Math.round(width / 5), height: Math.round(height / 5) })
  await page.evaluate(() => window.__step(24))
  await page.setViewportSize({ width, height })
  await page.waitForTimeout(80)
  await page.evaluate(() => window.__step(3))
  ok('then the siege begins, and the page over it is gone', await page.evaluate(() => window.__bastions.state === 'play' && !document.querySelector('.ebsw-root')))
  if (OUT) await page.screenshot({ path: path.join(OUT, `${SIDE}-${SIZE}-end.jpg`), type: 'jpeg', quality: 88 })
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 500)); process.exit(1) })
