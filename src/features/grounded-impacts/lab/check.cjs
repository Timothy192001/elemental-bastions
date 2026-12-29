// The impacts in the built game (`npm run build` first), on a phone: PASS / FAIL, about a minute (run two at once at most), most of it the game loading.
// env: MODE=siege | duel, OWN=stone | flame | gale (Tide's moves seldom strike the ground), FOE=tide, SIZE=844x390, QUALITY=medium, OUT=<folder> for pictures, ROUNDS=1, ROOT=dist (a build
// without the feature fails the lines on neon and on the shaders)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { MODE = 'siege', OWN = 'stone', FOE = 'tide', SIZE = '844x390', QUALITY = 'medium', OUT, ROOT = 'dist' } = process.env
const ROUNDS = Number(process.env.ROUNDS || 1)
const root = path.resolve(__dirname, '../../../..', ROOT)
const [width, height] = SIZE.split('x').map(Number)
const ELEMENT = { stone: 'earth', tide: 'water', flame: 'fire', gale: 'air' }
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const t0 = Date.now()
const ok = (what, good, more = '') => { if (!good) bad++; console.log(good ? 'PASS' : 'FAIL', what, more) }
const clock = (what) => console.log(`     ${what} after ${Math.round((Date.now() - t0) / 1000)} s`)

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await browser.newPage({ viewport: { width: 211, height: 98 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (/grounded-impacts|switched off/.test(m.text()) || (m.type() === 'error' && !/Failed to load resource/.test(m.text()))) && errors.push(m.text().slice(0, 400)))
  await page.addInitScript(([own, quality]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: own, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality }))
    // our two fragment shaders, and when each is handed to the card
    window.__mine = []
    const G = WebGL2RenderingContext.prototype
    const { shaderSource } = G
    G.shaderSource = function (s, text) {
      if (/ (dustOf|seamOf)\(float/.test(text)) window.__mine.push(document.body.dataset.fighting === '1')
      return shaderSource.call(this, s, text)
    }
    // the scenes, for the impacts' own mesh
    window.__scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => e.detail.isScene && window.__scenes.push(e.detail))
  }, [OWN, QUALITY])
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  if (MODE === 'siege') {
    await B(([a, b]) => void window.__bastions.startSiege('attacker', a, b), [OWN, FOE])
    await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
    await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
    await B(() => window.__bastions.siegeMatch().command({ command: 'attack-wall' }))
  } else {
    await B(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', weather: 'clear', duel: { foe, rounds: 3, standoff: false, dojo: null } }), [ELEMENT[OWN], ELEMENT[FOE]])
    await page.waitForFunction(() => !window.__bastions.loadInfo().up && ['intro', 'play'].includes(document.body.dataset.state), null, { polling: 200 })
    await B(() => { const b = window.__bastions; b.skipIntro(); for (let i = 0; i < 60 && b.duelInfo().phase !== 'fight'; i++) b.advanceSim(0.25); b.advanceSim(0.3) })
  }
  await B(() => window.__bastions.filmLook(true))
  await B(() => { window.__bastions.playOut(0.3, 0.05); window.__bastions.frameCost(1, false) })
  await B(() => { document.body.dataset.fighting = '1' })
  clock('fighting')
  const small = { width: Math.round(width / 3), height: Math.round(height / 3) }
  await page.setViewportSize(small)
  // a slam beside the foremost squad, or before the opponent, and its first second
  let most = 0
  let seen = 0
  // moves that strike the ground themselves
  const moves = { stone: 'seismic-slam', flame: 'fire-whirl', gale: 'downburst' }
  for (let round = 0; round < ROUNDS; round++) {
    await B(([siege, move]) => {
      const b = window.__bastions
      if (siege) {
        const q = b.siegeInfo().squads.filter((s) => s.side === 'attack' && s.n && /^a/.test(s.id))
        if (q.length) { const f = q.reduce((a, c) => (c.z > a.z ? c : a)); b.warp(f.x + 3, f.z - 6) }
      }
      b.setHealth(1)
      b.hold({ forward: 0, attack: true })
      b.playOut(1.4, 0.05)
      b.hold({ attack: false })
      b.trial2Force('me', move, true)
    }, [MODE === 'siege', moves[OWN]])
    // (looked at as soon as one is alive, for as long as it is)
    for (let i = 0; i < 110; i++) {
      const live = await B(() => {
        window.__bastions.playOut(0.05, 0.05)
        const f = window.__scenes.map((s) => s.getObjectByName('vibrant-impacts')).find((g) => g?.children[0].geometry.instanceCount)
        return f ? f.children[0].geometry.instanceCount : 0
      })
      if (live) break
    }
    for (let i = 0; i < 3; i++) {
      const neon = await B(() => {
        const b = window.__bastions
        b.playOut(0.12, 0.06)
        b.frameCost(1, false)
        const cv = [...document.querySelectorAll('canvas')].sort((p, q) => q.width * q.height - p.width * p.height)[0]
        const gl = cv.getContext('webgl2')
        const [w, h] = [gl.drawingBufferWidth, gl.drawingBufferHeight]
        const a = new Uint8Array(w * h * 4)
        const ring = window.__scenes.map((s) => s.getObjectByName('vibrant-impacts')).find((g) => g?.children[0].geometry.instanceCount)?.children[0]
        if (!ring) return null
        // the pixels that are bright and gaudy with the ring, and were a good deal less so without it (dust in an orange
        // evening is orange too, but no more than the ground was)
        const colour = (p, i) => { const hi = Math.max(p[i], p[i + 1], p[i + 2]); return hi ? 1 - Math.min(p[i], p[i + 1], p[i + 2]) / hi : 0 }
        const read = () => {
          b.frameCost(1, false)
          gl.bindFramebuffer(gl.FRAMEBUFFER, null)
          gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, a)
          return a.slice()
        }
        const whole = read()
        const { mask } = ring.layers
        ring.layers.mask = 0
        const rest = read()
        ring.layers.mask = mask
        let n = 0
        for (let i = 0; i < a.length; i += 4) {
          const c = colour(whole, i)
          if (c > 0.4 && c > colour(rest, i) + 0.08 && Math.max(whole[i], whole[i + 1], whole[i + 2]) > 95) n++
        }
        return n / (w * h)
      })
      if (neon === null) continue
      seen++
      most = Math.max(most, neon)
      if (OUT) { fs.mkdirSync(OUT, { recursive: true }); await page.setViewportSize({ width, height }); await B(() => window.__bastions.frameCost(1, false)); await page.screenshot({ path: path.join(OUT, `${MODE}-${OWN}-${width}-${round}${i}.jpg`), type: 'jpeg', quality: 88 }); await page.setViewportSize(small) }
    }
  }
  clock('looked')
  ok('an impact was looked at', seen > 0, `${seen} pictures`)
  ok('no impact covers the field in neon', most < 0.012, `at most ${(most * 100).toFixed(1)}% of the page`)
  const made = await B(() => window.__mine)
  ok('both shaders were made before the fight, none in it', made.length === 2 && !made.includes(true), JSON.stringify(made))
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
