// The living ranks in the built game (`npm run build` first): PASS / FAIL, about a minute, most of it the game loading.
//   node src/features/siege-living-ranks/lab/check.cjs
// env: OWN=flame FOE=stone, SIZE=844x390 (or 390x844), QUALITY=medium, OUT=<folder> for pictures, ROOT=dist
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'flame', FOE = 'stone', SIZE = '844x390', QUALITY = 'medium', OUT, ROOT = 'dist' } = process.env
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
const ok = (what, good, more = '') => { if (!good) bad++; console.log(good ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 96, height: 96 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => /error|warn/.test(m.type()) && /siege-living|TypeError|shader|WebGL.*error/i.test(m.text()) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript((quality) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    window.__ranks = () => { for (const s of scenes) { const o = s.getObjectByName('siege-bf-crowd-soldiers'); if (o) return o } return null }
  }, QUALITY)
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([a, b]) => void window.__bastions.startSiege('attacker', a, b, {}), [OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo?.() && !window.__bastions.loadInfo().up, null, { polling: 250 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
  await B(() => {
    const H = window.__bastions
    H.filmLook(true)
    // (the walk-up fades out in the match's own time, and nobody can strike before that)
    for (let i = 0; i < 60 && H.siegeMatch().stage !== 'outer'; i++) {
      H.siegeSkip()
      H.playOut(0.25, 1 / 30)
    }
    window.__see = (x, z, s = 0.6) => {
      H.pinCamera(null)
      H.hold({})
      H.warp(x, z)
      H.playOut(s, 1 / 30)
      const f = H.frameCost(1, false, H.filmClock())
      const L = window.__ranks().userData.living
      return { ...L.info(), dolls: window.__ranks().children.filter((o) => /veterans/.test(o.name)).reduce((n, o) => n + o.count, 0), calls: f.calls, tris: f.tris, programs: H.programList().length }
    }
  })
  await page.setViewportSize({ width, height })
  await page.waitForTimeout(300)
  const picture = async (name) => {
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    await page.screenshot({ path: path.join(OUT, `${name}-${OWN}-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
  }

  const wall = -43
  const seen = []
  for (const [name, x, z] of [['wall', 15, wall - 10], ['front', 10, wall - 23], ['camp', -14, wall - 79]]) {
    const r = await B(([x, z]) => window.__see(x, z), [x, z])
    seen.push(r)
    // (Low shows two of five, and an upright picture is narrow)
    ok(`${name}: real soldiers stand near the hero`, r.real >= (QUALITY === 'low' ? 3 : 8), JSON.stringify(r))
    ok(`${name}: none of the near dolls is left`, r.dolls === 0)
    await picture(name)
  }
  ok('no shader is made on the way', seen.at(-1).programs === seen[0].programs, `${seen[0].programs} -> ${seen.at(-1).programs}`)

  // the hero walks up to one of the enemy's ranks: they turn, and a real punch puts them down
  const blow = await B(async () => {
    const H = window.__bastions
    const L = window.__ranks().userData.living
    const p = L.posts.filter((q) => q.direction < 0 && !q.fight && !q.trench && q.density < 2 && q.z > -72 && q.z < -58).sort((a, b) => Math.abs(a.x) - Math.abs(b.x))[0]
    H.warp(p.x, p.z - 1.5)
    H.playOut(1, 1 / 30)
    const f = L.figures[L.posts.indexOf(p)]
    const h = H.snapshot().player
    const away = Math.cos(f.yaw - Math.atan2(h.x - f.x, h.z - f.z))
    let n = 0
    for (; n < 12 && f.alive; n++) {
      H.warp(p.x, p.z - 1.3)
      H.hold({ yaw: 0, attack: true })
      H.playOut(0.1, 1 / 60)
      H.hold({ yaw: 0 })
      H.playOut(0.7, 1 / 60)
    }
    return { away, alive: f.alive, n, down: L.info().down }
  })
  ok('an enemy near the hero faces them', blow.away > 0.95, blow.away.toFixed(2))
  ok('the hero\'s punches put them down', !blow.alive, `after ${blow.n}, ${blow.down} down`)
  await B(() => window.__bastions.frameCost(1, false, window.__bastions.filmClock()))
  await picture('blow')
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
