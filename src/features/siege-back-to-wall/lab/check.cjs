// The camera with a wall at the hero's back, in the built game (`npm run build` first): PASS / FAIL, two minutes at most, most
// of it the game loading. env: SIDE=defender|attacker, EL=tide, FOE=gale, SIZE=844x390, QUALITY=medium, DPR=1, OUT=<folder> for
// pictures, ROOT (dist; with an older build it fails, and OUT has the pictures from before)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const side = env.SIDE || 'defender'
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
// where the hero stands, and which way the player looks
const SPOTS = side === 'defender'
  ? [['gate', 0, -38.4, 0], ['stairs', 12.6, -38.6, 0], ['wall', 27.5, -38.9, 0.5], ['corner', 36.3, -39.3, -0.7], ['side', 36.3, 0, -1.57], ['winch', 3.8, -38.2, 3.14]]
  : [['gate', 0, -43.8, 3.14], ['wall', 15, -43.8, 3.14], ['slant', 28, -43.8, 2.2], ['wing', -30, -43.8, 3.6], ['along', 15, -43.8, 1.65]]
let bad = 0
const t0 = Date.now()
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${Math.round((Date.now() - t0) / 1000)}s ${side} ${width}x${height}`, what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await browser.newPage({ viewport: { width: 211, height: 98 }, isMobile: true, hasTouch: true, deviceScaleFactor: +env.DPR || 1, serviceWorkers: 'block' })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 400)) })
  const [own, foe] = [env.EL || 'tide', env.FOE || 'gale']
  await page.addInitScript(([el, quality]) => {
    Element.prototype.requestFullscreen = async () => {}
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: el }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality }))
  }, [own, env.QUALITY || 'medium'])
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([s, a, b]) => void window.__bastions.startSiege(s, a, b, {}), [side, own, foe])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  const programs = () => B(() => window.__bastions.programList().map(String).sort())
  await B(() => window.__bastions.filmLook(true))
  await page.setViewportSize({ width, height })
  const draw = () => B(() => { const H = window.__bastions; H.frameCost(1, false, H.filmClock()) })
  await draw()
  const was = new Set(await programs())
  if (env.OUT) fs.mkdirSync(env.OUT, { recursive: true })
  for (const [name, x, z, yaw] of SPOTS) {
    await B(([x, z, yaw]) => { const H = window.__bastions; H.setHealth(1); H.hold({ forward: 0, yaw }); H.warp(x, z); H.playOut(0.5, 1 / 30) }, [x, z, yaw])
    await draw()
    const c = await B(() => {
      const H = window.__bastions
      const { camera } = H.debug()
      const p = H.snapshot().player
      camera.updateMatrixWorld()
      const at = (y) => { const v = camera.position.clone().set(p.x, y, p.z).project(camera); return [v.x, v.y] }
      return { d: Math.hypot(camera.position.x - p.x, camera.position.z - p.z), feet: at(0.1 + p.y), head: at(1.7 + p.y), down: -camera.getWorldDirection(camera.position.clone()).y }
    })
    const seen = [...c.feet, ...c.head].every((v) => Math.abs(v) < 0.98)
    // (`down`: the sine of how far it looks down; 0.5 = 30 degrees)
    say(`${name}: the hero from head to foot, and not the paving alone`, c.d > 2.9 && seen && c.down < 0.5, `eye ${c.d.toFixed(2)} m back, looks ${(Math.asin(c.down) * 57.3).toFixed(0)} degrees down`)
    if (env.OUT) await page.screenshot({ path: path.join(env.OUT, `${side}-${name}-${width}x${height}.jpg`), type: 'jpeg', quality: 90 })
  }
  const more = (await programs()).filter((p) => !was.has(p) && /siege-back-to-wall/.test(p))
  say('no shader is made for it in the fight', !more.length, more.join(' ').slice(0, 300))
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
