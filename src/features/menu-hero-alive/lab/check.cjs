// The hero on the main menu in the built game (npm run build first), measured on the bones that are drawn: PASS / FAIL, about a
// minute. The menu's clock is stepped 0.04 s a picture, however slowly the machine draws.
//   OUT=<folder> node src/features/menu-hero-alive/lab/check.cjs
// env: EL=flame|tide|stone|gale, SIZE=844x390 (or 390x844), ROOT=<folder> (dist; a build from before shows what it was), OUT (a strip
// of the page and the page itself), DPR=2, LONG=16 (s looked at; they look about after 8), MODES=1 (the Modes screen, with EL's own body)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { EL = 'flame', SIZE = '844x390', ROOT = 'dist', OUT, DPR = '1', LONG = '16', MODES } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const [width, height] = SIZE.split('x').map(Number)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${EL} ${SIZE}:`, what, more) }
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: +DPR, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((faction) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction, resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn skeleton is found)
    const scenes = (window.__scenes = [])
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    // (drawing in software is what takes the time: between two pictures nothing is drawn)
    window.__blind = false
    const gl = WebGL2RenderingContext.prototype
    for (const n of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
      const draw = gl[n]
      gl[n] = function (...a) { if (!window.__blind) draw.apply(this, a) }
    }
    // each picture is told it comes 0.04 s after the one before
    const next = window.requestAnimationFrame.bind(window)
    let now = 0
    let real = -1
    window.__held = false
    window.requestAnimationFrame = (f) => next(function turn(t) {
      if (window.__held) return void next(turn)
      if (t !== real) { real = t; now += 40 }
      f(now)
    })
  }, EL)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up && window.__bastions.hubInfo().fighter?.ready, null, { polling: 100 })
  if (MODES) {
    // (by way of another side: the one that is picked already is `ready` before its other body has come)
    const el = { flame: 'fire', tide: 'water', stone: 'earth', gale: 'air' }[EL]
    await page.evaluate(() => document.querySelector('[data-act="modes"]').click())
    for (const e of [el === 'earth' ? 'air' : 'earth', el]) {
      await page.evaluate((k) => document.querySelector(`[data-el="${k}"]`).click(), e)
      await page.waitForFunction((k) => { const f = window.__bastions.hubInfo().fighter; return f?.ready && f.el === k }, e, { polling: 100 })
    }
  }
  await page.evaluate(() => {
    const bones = () => {
      for (const s of window.__scenes) {
        const h = s.getObjectByName('Head')
        if (h && s.children.length < 20 && s.children.some((c) => c.isGroup && c.getObjectByName('Head'))) return s
      }
    }
    window.__look = () => {
      const s = bones()
      const table = s.children.find((c) => c.isGroup && c.getObjectByName('Head'))
      s.updateMatrixWorld(true)
      const inv = table.matrixWorld.clone().invert()
      const at = (n) => { const e = inv.clone().multiply(table.getObjectByName(n).matrixWorld).elements; return { p: [e[12], e[13], e[14]], e } }
      const o = {}
      for (const n of ['pelvis', 'foot_l', 'foot_r', 'ball_l', 'ball_r', 'upperarm_l', 'hand_l', 'hand_r', 'Head']) o[n] = at(n).p
      const e = at('Head').e
      o.turn = Math.atan2(e[8], e[10])
      o.yaw = table.rotation.y
      return o
    }
  })
  const rows = []
  const shots = []
  if (OUT) fs.mkdirSync(OUT, { recursive: true })
  const pictures = 8
  const frames = Math.round(+LONG / 0.04)
  for (let k = 0; k < pictures; k++) {
    rows.push(...await page.evaluate(async (n) => {
      const next = () => new Promise((r) => requestAnimationFrame(r))
      window.__held = false
      window.__blind = true
      const got = []
      for (let i = 0; i < n; i++) { await next(); got.push(window.__look()); window.__blind = i < n - 3 }
      window.__held = true
      return got
    }, Math.round(frames / pictures)))
    if (OUT) {
      const at = path.join(OUT, `hero-${EL}-${SIZE}-${k}.png`)
      const box = await page.evaluate(() => { const b = document.querySelector('.ebhub-stage canvas, canvas.ebhub-stage, .ebhub-stage').getBoundingClientRect(); return { x: Math.max(0, b.x), y: Math.max(0, b.y), width: b.width, height: Math.min(b.height, innerHeight - Math.max(0, b.y)) } })
      await page.screenshot({ path: at, clip: box })
      if (!k) await page.screenshot({ path: path.join(OUT, `page-${EL}-${SIZE}.png`) })
      shots.push(at)
    }
  }
  const span = (f) => { const v = rows.map(f); return Math.max(...v) - Math.min(...v) }
  const jolt = (n) => {
    let most = 0
    for (let i = 2; i < rows.length; i++) most = Math.max(most, Math.hypot(...[0, 1, 2].map((d) => rows[i][n][d] - 2 * rows[i - 1][n][d] + rows[i - 2][n][d])))
    return most * 100
  }
  const deg = (x) => (x * 180 / Math.PI).toFixed(1)
  say('they shift their weight', span((r) => r.pelvis[0]) > 0.03, `${(span((r) => r.pelvis[0]) * 100).toFixed(1)} cm from side to side`)
  say('they look about', span((r) => r.turn) > 0.3, `head turns through ${deg(span((r) => r.turn))} degrees`)
  const slip = Math.max(...['foot_l', 'foot_r', 'ball_l', 'ball_r'].flatMap((n) => [0, 1, 2].map((d) => span((r) => r[n][d]))))
  say('the boots stay where they are', slip < 0.002, `${(slip * 1000).toFixed(2)} mm`)
  say('nothing jumps', Math.max(jolt('Head'), jolt('hand_l'), jolt('pelvis')) < 0.2 && jolt('hand_r') < 0.8, `hardest jolt in a picture, cm: head ${jolt('Head').toFixed(2)}, hands ${jolt('hand_l').toFixed(2)} ${jolt('hand_r').toFixed(2)}, hips ${jolt('pelvis').toFixed(2)}`)
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
