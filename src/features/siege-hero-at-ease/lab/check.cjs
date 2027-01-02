// The hero of a siege with nobody near, and with an enemy near, in the built game (`npm run build` first): PASS / FAIL on the
// bones that are drawn, about a minute and a half, most of it the game loading.
//   OUT=<folder> node src/features/siege-hero-at-ease/lab/check.cjs
// env: SIDE=attacker|defender, OWN=flame, FOE=stone, SIZE=844x390 (or 390x844), ROOT=dist (a build from before fails), OUT (pictures)
const { chromium } = require('playwright')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')
const { SIDE = 'attacker', OWN = 'flame', FOE = 'stone', SIZE = '844x390', ROOT = 'dist', OUT } = process.env
const [width, height] = SIZE.split('x').map(Number)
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
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${Math.round((Date.now() - t0) / 1000)}s`, `${SIDE} ${OWN}:`, what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const small = { width: Math.round(width / 4), height: Math.round(height / 4) }
  const page = await browser.newPage({ viewport: small, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((own) => {
    Element.prototype.requestFullscreen = async () => {}
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: own, resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn skeleton is found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    /** How high the hero's hands are over their hips, and the hips over the ground (m). */
    window.__body = () => {
      const p = window.__bastions.punchInfo()
      let hips = null
      for (const s of scenes) s.traverse((o) => {
        if (hips || o.name !== 'pelvis') return
        for (let t = o; t; t = t.parent) if (!t.visible) return
        o.updateWorldMatrix(true, false)
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - p.x, e[14] - p.z) < 0.5) hips = o
      })
      if (!hips) return null
      const y = (n) => { const b = hips.getObjectByName(n); b.updateWorldMatrix(true, false); return b.matrixWorld.elements[13] }
      return { hands: +((y('hand_l') + y('hand_r')) / 2 - hips.matrixWorld.elements[13]).toFixed(2), hips: +(hips.matrixWorld.elements[13] - window.__bastions.groundHere(p.x, p.z).h).toFixed(2) }
    }
    /** How far the nearest enemy on their feet is. */
    window.__enemy = () => {
      const m = window.__bastions.siegeMatch()
      const p = window.__bastions.punchInfo()
      let best = null
      for (const f of m.figures()) {
        if (f.side === m.o.player || !f.alive) continue
        const d = Math.hypot(f.x - p.x, f.z - p.z)
        if (!best || d < best.d) best = { d, x: f.x, z: f.z }
      }
      return best ?? { d: Infinity }
    }
  }, OWN)
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([s, a, b]) => void window.__bastions.startSiege(s, a, b, { wallLevel: 4, turretLevel: 4 }), [SIDE, OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  await B(() => window.__bastions.freezeSim(true))
  const play = (s) => B((s) => { window.__bastions.playOut(s, 1 / 30); return { ...window.__body(), enemy: +window.__enemy().d.toFixed(1) } }, s)
  const shot = async (name) => {
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    await page.setViewportSize({ width, height })
    await B(() => new Promise((d) => requestAnimationFrame(() => requestAnimationFrame(d))))
    await page.screenshot({ path: path.join(OUT, `${SIDE}-${OWN}-${width}-${name}.jpg`), type: 'jpeg', quality: 88 })
    await page.setViewportSize(small)
  }
  const down = (b) => b.hands !== undefined && b.hands < 0.15
  const up = (b) => b.hands > 0.15
  const tell = (b) => `hands ${b.hands} m over the hips, hips ${b.hips} m up, the nearest enemy ${b.enemy} m off`

  let b = await play(2)
  say('the siege begins, nobody within 24 m: at ease', b.enemy > 24 && down(b), tell(b))
  await shot('ease')
  // (further from the enemy, so that the run does not lead to them)
  await B(() => { const e = window.__enemy(); const p = window.__bastions.punchInfo(); const k = Math.max(1, 38 / e.d); window.__bastions.warp(e.x + (p.x - e.x) * k, e.z + (p.z - e.z) * k) })
  await B(() => window.__bastions.hold({ forward: 1 }))
  b = await play(0.8)
  await B(() => window.__bastions.hold({}))
  b = await play(0.7)
  say('stops from a run in the guard', up(b), tell(b))
  b = await play(2.6)
  say('and is at ease again', b.enemy > 24 && down(b), tell(b))
  await B(() => window.__bastions.hold({ attack: true }))
  await play(0.1)
  await B(() => window.__bastions.hold({}))
  b = await play(1.5)
  say('a blow into the air: the guard is up after it', up(b), tell(b))
  await shot('guard')
  // an enemy within reach
  await B(() => { const e = window.__enemy(); const m = window.__bastions.siegeMatch(); const to = m.o.player === 'attacker' ? 1 : -1; window.__bastions.warp(e.x, e.z + to * 18) })
  b = await play(1)
  say('an enemy near: the guard is up', b.enemy < 24 && up(b), tell(b))
  b = await play(4)
  say('and stays up', b.enemy < 29 && up(b), tell(b))
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
