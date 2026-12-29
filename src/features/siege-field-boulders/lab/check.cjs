// The boulders in the built game (`npm run build` first): PASS / FAIL, about a minute, most of it the game loading.
// env: SIDE=attacker|defender, EL=flame, FOE=stone, OUT=<folder> for pictures, ROOT (dist; an older build works too, to
// compare pictures and cost), QUALITY (medium)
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
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${Math.round((Date.now() - t0) / 1000)}s ${side} ${env.FOE || 'stone'}`, what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await (await browser.newContext({ viewport: { width: 211, height: 98 }, serviceWorkers: 'block', isMobile: true, hasTouch: true, deviceScaleFactor: 1 })).newPage()
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (/siege-field-boulders|THREE.WebGLProgram|THREE.WebGLShader/.test(m.text())) errors.push(m.text().slice(0, 500)) })
  await page.addInitScript(([faction, quality]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction, resources: { gold: 250, essence: 50 } }))
  }, [env.EL || 'flame', env.QUALITY || 'medium'])
  const B = (f, a) => page.evaluate(f, a)
  const frames = (n) => B((k) => new Promise((d) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : d()); f() }), n)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([s, e, f]) => void window.__bastions.startSiege(s, e, f), [side, env.EL || 'flame', env.FOE || 'stone'])
  await page.waitForFunction(() => window.__bastions.siegeInfo()?.cut && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const programs = () => B(() => window.__bastions.programList().map((p) => JSON.stringify(p)))
  const was = new Set(await programs())
  while (await B(() => document.body.dataset.state === 'intro')) { await B(() => window.__bastions.siegeSkip()); await frames(2) }
  await B(() => window.__bastions.freezeSim(true))
  const rocks = await B(() => window.__bastions.siegeMatch().ground.field.obstacles.filter((o) => o.kind === 'rock' && /center/.test(o.id)).map((o) => ({ x: o.a.x, z: o.a.z, r: o.radius })))

  // the hero walks at a rock's side from four ways and stops where the stone is
  if (side === 'attacker') {
    const got = await B((o) => {
      const b = window.__bastions
      b.filmLook(true)
      const out = []
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2 + 0.4
        b.warp(o.x - Math.sin(a) * (o.r + 3), o.z - Math.cos(a) * (o.r + 3))
        let near = Infinity
        b.hold({ forward: 1, yaw: a })
        for (let i = 0; i < 12; i++) {
          b.advanceSim(0.1)
          const p = b.siegeMatch().hero
          near = Math.min(near, Math.hypot(p.x - o.x, p.z - o.z))
        }
        out.push(+(near - o.r).toFixed(2))
      }
      b.hold({ forward: 0 })
      b.filmLook(false)
      return out
    }, rocks[1])
    // (0.85-0.92 on open ground, on older builds too; soldiers of the fight round it may hold him off a little more)
    say('the hero stops at a rock’s side', got.every((d) => d > 0.1 && d < 1.2), `${got.join(', ')} m off its circle`)
  }
  // the same two views on every build, for the cost
  const cost = []
  for (const [from, to] of [[[2, 3, rocks[0].z - 12], [0, 1.5, rocks[0].z + 20]], [[2, 9, -100], [0, 0, -60]]]) {
    await B(([a, c]) => window.__bastions.pinCamera(a, c), [from, to])
    await frames(1)
    const c = await B(() => window.__bastions.frameCost(1, false))
    cost.push(`${c.calls} calls ${Math.round(c.tris / 1000)}k triangles`)
  }
  console.log('COST', cost.join(' | '))
  if (env.OUT) {
    fs.mkdirSync(env.OUT, { recursive: true })
    for (const [n, w, h] of [['landscape', 844, 390], ['portrait', 390, 844]]) {
      await page.setViewportSize({ width: w, height: h })
      let k = 0
      for (const [o, d] of [[rocks[1], [-4, 1.9, -5.5]], [rocks[0], [2.6, 1.7, -3.6]], [{ x: 12, z: -120 }, [-2, 5, -26]], [rocks[1], [4, 1.9, 5.5]]].slice(0, h > w ? 1 : 4)) {
        await B(([a, c]) => window.__bastions.pinCamera(a, c), [[o.x + d[0], d[1], o.z + d[2]], [o.x + 0.3, 1.2, o.z]])
        await frames(2)
        await page.screenshot({ path: path.join(env.OUT, `${side}-${env.FOE || 'stone'}-${n}-${k++}.jpg`), type: 'jpeg', quality: 90 })
      }
    }
  }
  const more = (await programs()).filter((p) => !was.has(p) && /siege-boulder/.test(p))
  say('the boulders’ program is made behind the loading screen', !more.length && [...was].some((p) => /siege-boulder/.test(p)), more.join(' ').slice(0, 300))
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
