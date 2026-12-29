// A jump out of a sprint in the built game (npm run build first), measured on the bones that are drawn: PASS / FAIL, about a
// minute and a half, nearly all of it the game loading. With OUT: a filmstrip's frames from the side, and the player's own view
// at the top of the jump on a phone held both ways.
//   OUT=<folder> node src/features/running-leap/lab/check.cjs
// env: SIDE fire | water | earth | air, ROOT=<folder> another build (dist), BEFORE=1 (a build without it: prints only)
const { chromium } = require('playwright')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

const { SIDE = 'fire', OUT, BEFORE } = process.env
const root = path.resolve(__dirname, '../../../..', process.env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return void r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const ok = (what, good, more) => {
  if (!good && !BEFORE) bad++
  console.log(BEFORE ? 'WAS ' : good ? 'PASS' : 'FAIL', `${SIDE}: ${what}`, more)
}
const keep = (name, data) => {
  if (!OUT) return
  fs.mkdirSync(OUT, { recursive: true })
  fs.writeFileSync(path.join(OUT, `${SIDE}-${name}.jpg`), data)
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await browser.newPage({ viewport: { width: 200, height: 100 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) && errors.push(m.text().slice(0, 200)))
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn bones are found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    window.__bones = () => {
      const at = window.__bastions.snapshot().player
      let hip = null
      for (const s of scenes) s.traverse((o) => {
        if (hip || o.name !== 'pelvis') return
        for (let t = o; t; t = t.parent) if (!t.visible) return
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - at.x, e[14] - at.z) < 0.8) hip = o
      })
      if (!hip) return null
      // (up, and ahead the way they face: a leap can go round a corner)
      const [sin, cos] = [Math.sin(at.yaw), Math.cos(at.yaw)]
      const p = (n) => { const b = hip.getObjectByName(n); b.updateWorldMatrix(true, false); const e = b.matrixWorld.elements; return [e[12], e[13], e[12] * sin + e[14] * cos] }
      const hang = (a, b) => { const [s, t] = [p(a), p(b)]; return (Math.atan2(t[2] - s[2], s[1] - t[1]) * 180) / Math.PI }
      const [l, r] = [hang('thigh_l', 'calf_l'), hang('thigh_r', 'calf_r')]
      const [near, far] = l > r ? ['l', 'r'] : ['r', 'l']
      const { matrixWorld: { elements: h } } = hip
      return { lead: near, split: Math.round(Math.abs(l - r)), arms: +(p(`hand_${far}`)[2] - p(`hand_${near}`)[2]).toFixed(2), y: h[13] }
    }
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B((el) => void window.__bastions.startMode(el, { mode: 'duel', duel: { foe: el === 'earth' ? 'water' : 'earth' } }), SIDE)
  await page.waitForFunction(() => { window.__bastions.skipIntro(); return document.body.dataset.state === 'play' }, null, { polling: 100 })
  await B(() => {
    const H = window.__bastions
    H.filmLook(true)
    H.playOut(4, 1 / 30)
    // (from here on the game goes only where it is told to)
    window.requestAnimationFrame = () => 0
    /** off at a sprint, and up; `ticks` later */
    window.__leap = (ticks) => {
      H.pinCamera(null)
      H.stillFoes(60)
      H.hold({ yaw: 0 })
      H.warp(0, 2)
      H.playOut(0.8, 1 / 60)
      const q = H.snapshot().player
      H.warpFoe(q.x + 9, q.z - 9, true)
      H.stillFoes(60)
      H.playOut(0.4, 1 / 60)
      // (a fighter who has just been hit blinks, and has no bones to be seen)
      for (let i = 0; i < 12 && !(window.__bones() && H.snapshot().player.hp > 0); i++) H.playOut(0.25, 1 / 60)
      H.playOut(0.3, 1 / 60)
      H.hold({ yaw: 0, forward: 1, sprint: true })
      H.playOut(0.8, 1 / 60)
      H.act('jump')
      window.__on(ticks)
    }
    window.__on = (n) => { for (let i = 0; i < n; i++) H.playOut(1 / 60 - 1e-6, 1 / 60) }
    // `filmClock`: without it the picture is a frame in which nobody moves, and a run falls together in it
    window.__draw = () => { H.frameCost(1, false, H.filmClock()) }
  })
  const film = []
  if (OUT) await page.setViewportSize({ width: 330, height: 360 })
  await B(() => window.__leap(1))
  for (let i = 0; i < 12; i++) {
    const f = await B(([draw]) => {
      const H = window.__bastions
      const b = window.__bones() || { split: 0, arms: 0, y: 0, lead: '' }
      const { x, z } = H.snapshot().player
      const up = Math.max(0, b.y - 0.95 - H.groundHere(x, z).h)
      H.pinCamera([x + 2.8, 1.05 + up, z + 0.4], [x, 0.95 + up, z + 0.4])
      if (draw) window.__draw()
      const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]
      const jpg = draw ? c.toDataURL('image/jpeg', 0.88) : ''
      window.__on(4)
      return { ...b, jpg }
    }, [!!OUT])
    film.push(f)
    if (OUT) keep(`film-${String(i).padStart(2, '0')}`, Buffer.from(f.jpg.split(',')[1], 'base64'))
  }
  const top = film.reduce((a, b) => (b.y > a.y ? b : a))
  ok('the legs split at the top of the jump', top.split > 80, `${top.split} deg`)
  ok('the arms go against the legs', top.arms > 0.25, `${top.arms} m`)
  if (OUT) for (const [width, height] of [[844, 390], [390, 844]]) {
    await page.setViewportSize({ width, height })
    await B(() => { window.__leap(20); window.__draw() })
    keep(`${width}x${height}`, await page.screenshot({ type: 'jpeg', quality: 88, animations: 'disabled' }))
  }
  ok('no errors', !errors.length, [...new Set(errors)].join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
