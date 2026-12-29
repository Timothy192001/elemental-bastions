// The trenches of an Attack siege in the built game (`npm run build` first), on a phone: PASS / FAIL, about a minute, most of it
// the game loading. env: OWN=flame, FOE=stone (the other side), SIZE=844x390 (or 390x844), OUT=<folder> for pictures, ROOT=dist,
// BEFORE=1 (a build without the feature: pictures only, from the same places), VIEWS=near,wall,over,bags,road,strip
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'flame', FOE = 'stone', SIZE = '844x390', OUT, ROOT = 'dist', BEFORE, VIEWS = 'near,wall,over,bags,road' } = process.env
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

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 96, height: 96 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (/trench/.test(m.text()) || (m.type() === 'error' && !/Failed to load resource/.test(m.text()))) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript((own) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: own, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
  }, OWN)
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([a, b]) => void window.__bastions.startSiege('attacker', a, b), [OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  const info = () => B(() => {
    const s = window.__bastions.debug().scene
    const n = (k) => s.getObjectByName(k)
    return { dolls: [n('Trench archers'), n('Distant archers')].map((o) => (o?.visible ? o.count : 0)), bows: n('siege-trench-bows')?.count ?? 0, arrows: n('siege-trench-arrows')?.count ?? 0, quivers: n('siege-trench-quivers')?.count ?? 0 }
  })
  if (!BEFORE) await page.waitForFunction(() => { window.__bastions.frameCost(1, false); return (window.__bastions.debug().scene.getObjectByName('siege-trench-bows')?.count ?? 0) > 0 }, null, { polling: 300, timeout: 40000 }).catch(() => {})
  ok('the siege is on', true, JSON.stringify(await info()))
  const cuts = await B(() => window.__bastions.siegeInfo().followers.find((q) => q.id === 'siege-bf-trench-lines').cuts)
  const bay = (line) => cuts.filter((s) => s.kind === 'bay' && s.line === line).map((s) => ({ x: (s.ax + s.bx) / 2, z: (s.az + s.bz) / 2, ux: s.ux, uz: s.uz })).sort((a, b) => Math.abs(a.x - 11) - Math.abs(b.x - 11))[0]
  const [a, d] = [bay(0), bay(1)]
  const views = {
    // beside our own archers; the enemy's from the front, as one comes at them; over the enemy's shoulders; the parapet up close; the camp's trench from the hero's camera
    near: [[a.x - 3.2, 1.5, a.z + 1.9], [a.x + 1.4, 0.7, a.z]], wall: [[d.x - 1.5, 1.9, d.z - 5], [d.x + 0.6, 0.6, d.z]], over: [[d.x - 3.6, 2.1, d.z + 3], [d.x + 1, 0.5, d.z - 1]],
    bags: [[d.x - 1.2, 1.1, d.z - 2.9], [d.x + 0.4, 0.55, d.z]], road: [[a.x - 5, 3.4, a.z - 8], [a.x + 1, 0.4, a.z + 3]],
  }
  await B(() => window.__bastions.filmLook(true))
  await page.setViewportSize({ width, height })
  await B(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const shot = async (name, at) => {
    const url = await B(([f, t, at]) => {
      const H = window.__bastions
      if (f) H.pinCamera(f, t)
      H.playOut(at, 0.05)
      H.frameCost(1, false, H.filmClock())
      return [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0].toDataURL('image/jpeg', 0.9)
    }, [...(at ?? [null, null]), 0.6])
    if (OUT) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, `${name}-${OWN}-${FOE}-${SIZE}.jpg`), Buffer.from(url.split(',')[1], 'base64')) }
  }
  for (const v of VIEWS.split(',').filter((v) => views[v])) await shot(v, views[v])
  const load = await B(() => window.__bastions.drawInfo())
  console.log(`     from the last of them: ${load.calls} draws, ${Math.round(load.triangles / 1000)}k triangles`)
  if (VIEWS.includes('strip')) {
    // one archer from beside them, through a whole shot
    const m = await B(([x, z]) => {
      const o = window.__bastions.debug().scene.getObjectByName('siege-trench-bows')
      const all = Array.from({ length: o.count }, (_, i) => [...o.instanceMatrix.array].slice(i * 16 + 12, i * 16 + 15))
      return all.sort((p, q) => Math.hypot(p[0] - x, p[2] - z) - Math.hypot(q[0] - x, q[2] - z))[0]
    }, [d.x, d.z])
    for (let i = 0; i < 9; i++) await shot(`strip${i}`, [[m[0] + 2.1, 1.25, m[2] - 0.2], [m[0], 0.35, m[2] + 0.35]])
  }
  if (!BEFORE) {
    const i = await info()
    ok('soldiers with bows stand where the dolls stood', i.bows > 3 && i.dolls[0] + i.dolls[1] === 0, JSON.stringify(i))
    // the hero stands in the enemy's trench, a step from one of them, and strikes
    const fell = await B(([x, z, ux, uz]) => {
      const H = window.__bastions
      H.pinCamera(null)
      const told = () => { H.frameCost(1, false, H.filmClock()); return H.debug().scene.getObjectByName('siege-trench-gear').userData.info() }
      const n = told().near(x, z)
      const yaw = Math.atan2(ux, uz)
      H.warp(n.x - ux * 1.5, n.z - uz * 1.5)
      H.hold({ yaw })
      H.playOut(0.5, 0.05)
      const was = told().down
      for (let i = 0; i < 3; i++) {
        H.hold({ yaw, attack: true })
        H.playOut(0.1, 1 / 30)
        H.hold({ yaw })
        H.playOut(0.45, 1 / 30)
      }
      return [was, told().down]
    }, [d.x, d.z, d.ux, d.uz])
    ok('the hero’s blows fell the archers they meet', fell[0] === 0 && fell[1] > 0, `${fell[1]} down`)
    await shot('hero')
  }
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
