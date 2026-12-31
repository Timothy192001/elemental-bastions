// The ranks that make way, in the built game (npm run build first): PASS / FAIL, about a minute, most of it the game loading.
// An Attack at the War Gate: the hero stands, looks aside, then sprints up the road. Counted are the bodies that are drawn.
//   OUT=<folder> node src/features/siege-parting-ranks/lab/check.cjs
// env: OWN / FOE (flame / stone), SIZE=844x390, ROOT=dist, BEFORE=1 (a build without the feature: only prints)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'flame', FOE = 'stone', SIZE = '844x390', ROOT = 'dist', OUT, BEFORE } = process.env
const [width, height] = SIZE.split('x').map(Number)
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
const name = `${OWN}-${SIZE}${BEFORE ? '-before' : ''}`
let bad = 0
const say = (what, ok, more = '') => {
  if (!ok && !BEFORE) bad++
  console.log(BEFORE ? 'WAS ' : ok ? 'PASS' : 'FAIL', `${name}: ${what}`, more)
}
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (small while it loads: drawing in software is what takes the time)
  const page = await browser.newPage({ viewport: { width: 240, height: 150 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(170000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn bodies are found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    const H = () => window.__bastions
    window.__run = (s) => { for (; s > 1e-6; s -= 0.5) { H().setHealth(1); H().playOut(Math.min(s, 0.5), 1 / 30) } }
    window.__draw = () => void H().frameCost(1, false, H().filmClock())
    /** the player's own soldiers as drawn: how near the nearest is, and how many stand between the hero and where they look */
    window.__look = (own, yaw) => {
      const h = H().siegeMatch().hero
      const [s, c] = [Math.sin(yaw), Math.cos(yaw)]
      const r = { nearest: 99, inside: 0, around: 0 }
      for (const q of scenes) q.traverseVisible((o) => {
        if (!o.isInstancedMesh || !o.name.startsWith(`crowd-${own}-`) || !o.name.endsWith('-coat')) return
        const e = o.instanceMatrix.array
        for (let i = 0; i < o.count; i++) {
          const x = e[i * 16 + 12] - h.x
          const z = e[i * 16 + 14] - h.z
          const d = Math.hypot(x, z)
          const [ahead, off] = [x * s + z * c, Math.abs(x * c - z * s)]
          if (d < 9) r.around++
          r.nearest = Math.min(r.nearest, +d.toFixed(2))
          if (ahead > 0 && ahead < 7 && off < 1.4) r.inside++
        }
      })
      return r
    }
  }, OWN)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 300 })
  await page.evaluate(([a, b]) => void window.__bastions.startSiege('attacker', a, b, { wallLevel: 3, turretLevel: 3 }), [OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
  await page.evaluate(() => window.__bastions.filmLook(true))
  await page.setViewportSize({ width, height })
  await page.waitForTimeout(300)
  const crowd = { flame: 'fire', tide: 'water', stone: 'earth', gale: 'air' }[OWN]
  const shot = async (what) => {
    if (!OUT) return
    await page.evaluate(() => window.__draw())
    fs.mkdirSync(OUT, { recursive: true })
    await page.screenshot({ path: path.join(OUT, `${name}-${what}.jpg`), type: 'jpeg', quality: 90 })
  }
  /** `t` seconds, looked at four times a second: how many stand in the way (mean), how near anybody ever comes */
  const run = (t, yaw, hold) => page.evaluate(([el, t, yaw, h]) => {
    if (h) window.__bastions.hold(h)
    const r = { inside: 0, nearest: 99, around: 0 }
    const n = Math.round(t * 4)
    for (let i = 0; i < n; i++) {
      window.__run(0.25)
      const q = window.__look(el, yaw)
      r.inside += q.inside / n
      r.around += q.around / n
      r.nearest = Math.min(r.nearest, q.nearest)
    }
    return r
  }, [crowd, t, yaw, hold ?? null])
  const said = (r) => `${r.inside.toFixed(1)} in the way, nobody nearer than ${r.nearest.toFixed(2)} m, ${r.around.toFixed(0)} within 9 m`
  await run(3, 0)
  let r = await run(2, 0)
  await shot('stand')
  say('the way ahead opens as the siege begins', r.inside < 2 && r.nearest > 0.9, said(r))
  r = await run(8, 0)
  await shot('wait')
  say('and stays open', r.inside < 1 && r.nearest > 0.9, said(r))
  await run(2, 0.8, { yaw: 0.8 })
  r = await run(2, 0.8)
  await shot('aside')
  say('it comes round with the look', r.inside < 1 && r.nearest > 0.9, said(r))
  await run(2.5, 0, { yaw: 0 })
  r = await run(0.75, 0, { yaw: 0, forward: 1, sprint: true })
  await shot('sprint')
  say('ranks part before a sprint', r.inside < 2, said(r))
  say('no errors', !errors.length, [...new Set(errors)].join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
