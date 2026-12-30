// The camera with a boulder at the hero's back, in the built game (`npm run build` first), at both phone sizes: PASS / FAIL,
// about a minute, most of it the game loading.
// env: SIDE=attacker|defender, EL=flame, FOE=stone, OUT=<folder> for pictures, ROOT (dist; with an older build it fails, and OUT
// has the pictures from before)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const side = env.SIDE || 'attacker'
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
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${Math.round((Date.now() - t0) / 1000)}s ${side}`, what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await browser.newPage({ viewport: { width: 105, height: 49 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 400)) })
  const [own, foe] = [env.EL || 'flame', env.FOE || 'stone']
  await page.addInitScript((el) => {
    Element.prototype.requestFullscreen = async () => {}
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: el }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
  }, own)
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([s, a, b]) => void window.__bastions.startSiege(s, a, b, {}), [side, own, foe])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  const programs = () => B(() => window.__bastions.programList().map(String).sort())
  const was = new Set(await programs())
  await B(() => window.__bastions.freezeSim(true))
  const stand = (x, z, yaw, frames) => B(async ([x, z, yaw, frames]) => {
    const H = window.__bastions
    H.setHealth(1)
    H.hold({ yaw })
    H.warp(x, z)
    H.playOut(0.35, 1 / 20)
    await new Promise((d) => { const f = () => (frames-- > 0 ? requestAnimationFrame(f) : d()); f() })
    const { camera } = H.debug()
    const p = H.snapshot().player
    camera.updateMatrixWorld()
    const at = (y) => { const v = camera.position.clone().set(p.x, y, p.z).project(camera); return [v.x, v.y] }
    return { d: Math.hypot(camera.position.x - p.x, camera.position.z - p.z), seen: [...at(0.1 + p.y), ...at(1.7 + p.y)].every((v) => Math.abs(v) < 0.98), down: Math.asin(-camera.getWorldDirection(camera.position.clone()).y) * 57.3 }
  }, [x, z, yaw, frames])
  // up against three rocks of the middle road and a ridge, looking away from the stone
  const spots = await B((way) => {
    const f = window.__bastions.siegeMatch().ground.field.obstacles
    const rocks = f.filter((o) => o.kind === 'rock' && Math.abs(o.a.x) < 12 && o.a.z > -130).slice(0, 3)
    const ridge = f.find((o) => o.kind === 'ridge' && o.radius > 5 && o.a.x > 0)
    const z = (ridge.a.z + ridge.b.z) / 2
    const x = (ridge.a.x + ridge.b.x) / 2
    return [...rocks.map((o, i) => [`rock ${i + 1}`, o.a.x, o.a.z + way * (o.radius + 0.6), way > 0 ? 0 : Math.PI]), ['ridge', x - ridge.radius - 0.6, z, -Math.PI / 2]]
  }, side === 'attacker' ? 1 : -1)
  if (env.OUT) fs.mkdirSync(env.OUT, { recursive: true })
  for (const [width, height] of [[844, 390], [390, 844]]) {
    for (const [name, x, z, yaw] of spots) {
      // (the camera goes by the picture's shape alone: a quarter of the size is far quicker to draw)
      await page.setViewportSize({ width: Math.round(width / 4), height: Math.round(height / 4) })
      const c = await stand(x, z, yaw, 10)
      say(`${width}x${height} ${name}: the hero from head to foot, and not the soil alone`, c.d > 4 && c.seen && c.down < 30, `eye ${c.d.toFixed(2)} m back, looks ${c.down.toFixed(0)} degrees down`)
      if (!env.OUT) continue
      await page.setViewportSize({ width, height })
      await B(() => new Promise((d) => requestAnimationFrame(() => requestAnimationFrame(d))))
      await page.screenshot({ path: path.join(env.OUT, `${side}-${name.replace(' ', '-')}-${width}.jpg`), type: 'jpeg', quality: 90 })
    }
  }
  // anywhere on the field (the same places each time)
  await page.setViewportSize({ width: 105, height: 49 })
  let near = 0
  const N = 30
  for (let i = 0, s = 7; i < N; i++) {
    s = (s * 16807) % 2147483647
    const x = -34 + (s / 2147483647) * 68
    s = (s * 16807) % 2147483647
    if ((await stand(x, -168 + (s / 2147483647) * 122, side === 'attacker' ? 0 : Math.PI, 3)).d < 3.1) near++
  }
  say(`${N} places on the field: the camera is near the hero in few`, near <= N * 0.1, `${near} under 3.1 m`)
  const more = (await programs()).filter((p) => !was.has(p) && /siege-back-to-rock/.test(p))
  say('no shader is made for it in the fight', !more.length, more.join(' ').slice(0, 300))
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
