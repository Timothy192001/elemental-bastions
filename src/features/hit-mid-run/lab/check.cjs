// A hit in the middle of a run in the built game (npm run build first), measured on the bones that are drawn: PASS / FAIL, about a
// minute, most of it the game loading. The opponent stands far off; the blow is the game's own (`hurtPlayer`).
//   EL=fire OUT=<folder> node src/features/hit-mid-run/lab/check.cjs
// env: EL=fire|water|earth|air, FOE=earth (Stone's blows stop whoever they hit; the others' only as a stagger: HIT=30,8 with FOE=water),
// SIZE=844x390 (of the page), OUT (a film strip from the side: a jog, a sprint), ROOT=<folder> (dist; a build from before shows what it was). No more than two at once.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { EL = 'fire', ROOT = 'dist', OUT, SIZE = '844x390', FOE = 'earth', HIT = '' } = process.env
const [width, height] = SIZE.split('x').map(Number)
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
  const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((hit) => {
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
      return ['pelvis', 'ball_l', 'ball_r'].map((n) => (n === 'pelvis' ? hips : hips.getObjectByName(n)))
    }
    /** `n` frames of a run, with the blow in frame 40 + `late`; `each` is called after every one of them */
    window.__run = (sprint, late, n, each) => {
      H().hold({ yaw: 0 })
      H().stillFoes(999, true)
      H().duelHeal()
      H().warp(0, -14)
      H().warpFoe(0, 24)
      H().playOut(3)
      const bones = find()
      const rows = []
      for (let i = 0; i < n; i++) {
        if (i === 40 + late) H().hurtPlayer(...(hit || (sprint ? [24, 5] : [10, 2])))
        H().hold({ yaw: 0, forward: 1, sprint })
        H().playOut(1 / 60 - 1e-5, 1 / 60)
        const p = H().duelInfo().player
        const y = H().groundHere(p.x, p.z).h
        rows.push(bones.map((b) => { b.updateWorldMatrix(true, false); const e = b.matrixWorld.elements; return [e[12], e[13] - y, e[14]] }))
        each?.(i - 40 - late, p, y)
      }
      const got = rows.slice(38 + late)
      // (how low the hips come in the run itself)
      got.own = Math.min(...rows.slice(18, 40 + late).map((r) => r[0][1]))
      return got
    }
  }, HIT ? HIT.split(',').map(Number) : null)
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await B(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false, dojo: null } }), [EL, FOE])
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
  for (const sprint of [false, true]) {
    const got = await B((sprint) => [0, 5, 10, 15, 20, 25].map((late) => {
      const r = window.__run(sprint, late, 82 + late)
      let [low, slid, jolt] = [9, 0, 0]
      // (from the blow until they are off again: 0.22 s)
      for (let i = 2; i < 15; i++) {
        low = Math.min(low, r[i][0][1])
        for (const k of [1, 2]) {
          const [a, b, c] = [r[i][k], r[i - 1][k], r[i - 2][k]]
          jolt = Math.max(jolt, Math.hypot(a[0] - 2 * b[0] + c[0], a[1] - 2 * b[1] + c[1], a[2] - 2 * b[2] + c[2]))
          const go = Math.hypot(a[0] - b[0], a[2] - b[2])
          if (a[1] < 0.06 && b[1] < 0.06 && go > 0.008) slid += go
        }
      }
      return [low, slid, jolt, r.own]
    }), sprint)
    const cm = (k) => got.map((g) => (g[k] * 100).toFixed(0)).join(' ')
    const mean = (k) => got.reduce((s, g) => s + g[k], 0) / got.length
    const pace = sprint ? 'a sprint' : 'a jog'
    say(`hit in ${pace}: the hips stay up`, Math.min(...got.map((g) => g[0] - g[3])) > -0.08, `lowest, cm: ${cm(0)} (in the run itself: ${cm(3)})`)
    say(`hit in ${pace}: the boots stand`, mean(1) < (sprint ? 0.5 : 0.3), `both dragged, cm: ${cm(1)}`)
    say(`hit in ${pace}: no boot jumps`, Math.max(...got.map((g) => g[2])) < 0.4, `hardest jolt in a frame, cm: ${cm(2)}`)
  }
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    const strip = await B(() => {
      const H = window.__bastions
      const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]
      const sheet = document.createElement('canvas')
      const [w, h] = [190, 240]
      sheet.width = w * 8
      sheet.height = h * 2
      const g = sheet.getContext('2d')
      for (const [row, sprint] of [false, true].entries()) window.__run(sprint, 0, 62, (i, p, y) => {
        const n = [-1, 2, 4, 6, 8, 11, 14, 18].indexOf(i)
        if (n < 0) return
        H.pinCamera([p.x + 2.7, y + 1, p.z + 0.1], [p.x, y + 0.86, p.z + 0.05])
        H.frameCost(1, false, H.filmClock())
        const s = Math.min(c.width / w, c.height / h)
        g.drawImage(c, (c.width - w * s) / 2, (c.height - h * s) / 2, w * s, h * s, w * n, h * row, w - 2, h - 2)
      })
      H.pinCamera(null)
      return sheet.toDataURL('image/jpeg', 0.92)
    })
    fs.writeFileSync(path.join(OUT, `strip-${EL}.jpg`), Buffer.from(strip.split(',')[1], 'base64'))
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
