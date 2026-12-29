// A champion's ground in the built game (`npm run build` first), on a phone: PASS / FAIL and pictures. A minute and a half, nearly all
// of it the game loading; run two at once. env: OWN=stone, FOE=tide (the champion's faction), OUT=<folder>, SIZE=844x390,
// QUALITY=medium, LATE=1 (this feature's file comes after the champion's: the two race), ROOT=dist (BEFORE=1: a build without the feature, for the same moments as they were)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'stone', FOE = 'tide', OUT, SIZE = '844x390', ROOT = 'dist', QUALITY = 'medium', LATE, BEFORE } = process.env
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
const t0 = Date.now()
const ok = (what, good, more = '') => { if (!good) bad++; console.log(good ? 'PASS' : 'FAIL', `${Math.round((Date.now() - t0) / 1000)}s`, what, more) }

/** In the page: the fight goes on, the hero beside the champion, until a zone of it is `from`..`to` of its warning (past 1: struck). */
async function until([from, to]) {
  const b = window.__bastions
  let ground
  // (three.js tells its developer tools of every scene: that is how it is found here)
  for (const s of window.__scenes) s.traverse((o) => { if (o.name === 'siege-boss-ground') ground = o })
  if (!ground) return null
  const sheet = ground.children.find((o) => o.geometry?.attributes.aWhen)
  const { aWhen, aZone, position } = sheet.geometry.attributes
  const per = aWhen.count / 20
  const read = () => {
    const now = sheet.material.uniforms.uTime.value
    let best = null
    for (let i = 0; i < 20; i++) {
      const k = i * per
      const [told, hit, gone] = [aWhen.getX(k), aWhen.getY(k), aWhen.getZ(k)]
      if (gone <= now || hit <= told) continue
      const at = (now - told) / (hit - told)
      if (!best || at < best.at) best = { at, shape: aZone.getW(k), outer: aZone.getY(k), x: position.getX(k + (per - 1) / 2), z: position.getZ(k + (per - 1) / 2), told }
    }
    return best
  }
  for (let i = 0; i < 1600; i++) {
    const z = read()
    if (z && z.at >= from && z.at <= to) {
      b.camStep(30)
      b.playOut(0.02, 0.02)
      b.frameCost(1, false)
      const d = b.drawInfo()
      return { ...z, mat: sheet.material.name, calls: d.calls, triangles: d.triangles }
    }
    const foe = b.siegeMatch().heroTargets(b.siegeMatch().o.player).find((t) => t.id === 330000)
    b.setHealth(1)
    if (foe) {
      const p = b.snapshot().player
      const far = Math.hypot(p.x - foe.x, p.z - foe.z)
      if ((far > 6 || far < 2) && !(z && z.at < 1)) b.warp(foe.x + 0.6, foe.z - 4)
      b.hold({ forward: 0, yaw: Math.atan2(foe.x - p.x, foe.z - p.z) })
    }
    b.advanceSim(0.05)
    if (i % 5 === 0) await new Promise((r) => requestAnimationFrame(r))
  }
  return null
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await browser.newPage({ viewport: { width: 211, height: 98 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, serviceWorkers: 'block' })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (/siege-champion/.test(m.text()) || (m.type() === 'error' && !/Failed to load resource/.test(m.text()))) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript(([own, quality]) => {
    const tools = new EventTarget()
    window.__scenes = []
    tools.addEventListener('observe', (e) => e.detail.isScene && window.__scenes.push(e.detail))
    window.__THREE_DEVTOOLS__ = tools
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: own, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality }))
  }, [OWN, QUALITY])
  let held = 0
  if (LATE) {
    const mine = fs.readdirSync(path.join(root, 'assets')).filter((f) => f.endsWith('.js') && fs.readFileSync(path.join(root, 'assets', f), 'utf8').includes('eb-siege-champion-sign'))
    await page.route((u) => mine.some((f) => u.pathname.endsWith(f)), async (r) => { held++; await new Promise((d) => setTimeout(d, 2500)); await r.continue() })
  }
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([a, b]) => void window.__bastions.startSiege('attacker', a, b), [OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  await B(() => window.__bastions.filmLook(true))
  const signs = async () => (await B(() => window.__bastions.programList())).map((p) => JSON.stringify(p)).filter((p) => /siege-champion-sign|siege-boss-ground/.test(p))
  const made = await signs()
  await page.setViewportSize({ width, height })
  // the champion comes by the clock of the siege
  await B(() => { window.__bastions.siegeMatch().stage1Time = Math.max(window.__bastions.siegeMatch().stage1Time, 130) })
  for (const [name, span] of [['told', [0.55, 0.8]], ['about-to', [0.86, 0.99]], ['struck', [1.04, 1.4]]]) {
    const z = await B(until, span)
    ok(`${name}: a zone of the champion's`, !!z, z ? `${['disc', 'ring', 'cone', 'road'][z.shape]} of ${z.outer.toFixed(1)} m at ${z.at.toFixed(2)}; ${z.calls} draws, ${Math.round(z.triangles / 1000)}k triangles` : '')
    if (z && !BEFORE) ok('it wears the new ground', z.mat === 'siege-champion-sign', z.mat)
    if (OUT) {
      fs.mkdirSync(OUT, { recursive: true })
      await page.screenshot({ path: path.join(OUT, `${FOE}-${name}${BEFORE ? '-before' : ''}.jpg`), type: 'jpeg', quality: 88, timeout: 60000 })
    }
  }
  const now = await signs()
  if (!BEFORE) {
    const mine = (list) => list.filter((p) => /siege-champion-sign/.test(p)).length
    if (LATE) ok('its file was held back', held > 0)
    ok('its program is made behind the loading screen', mine(made) > 0 && mine(now) === mine(made), `${mine(made)}, then ${mine(now)}`)
  }
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
