// The camp in the built game (`npm run build` first), on a phone held sideways and upright: PASS / FAIL, about a minute and a
// half, most of it the game loading; run both sides at once.
// env: SIDE=attacker|defender, EL=flame, FOE=stone, OUT=<folder> for pictures, TIME=gold (the hour, for pictures to compare), ROOT (dist), QUALITY (medium)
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
// (a small picture while nobody looks: the software renderer is slow)
const SMALL = { width: 211, height: 98 }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: SMALL, serviceWorkers: 'block', isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (/siege-war-camp|THREE.WebGLProgram/.test(m.text())) errors.push(m.text().slice(0, 300)) })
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
  // (the walk-up may be skipped after a second)
  while (await B(() => document.body.dataset.state === 'intro')) { await B(() => window.__bastions.siegeSkip()); await frames(2) }
  const programs = () => B(() => window.__bastions.programList())
  const was = new Set((await programs()).map((p) => JSON.stringify(p)))

  // the hero walks straight at the inner tent of the front row, and has to go round it
  const camp = await B(() => window.__bastions.siegeMatch().ground.field.camp)
  if (side === 'attacker') {
    const tent = { x: 21.6, z: camp.minZ + 9.4 }
    const got = await B((t) => {
      const b = window.__bastions
      b.filmLook(true)
      b.warp(8, t.z)
      b.hold({ forward: 1, yaw: Math.PI / 2 })
      let near = Infinity
      let far = 0
      for (let i = 0; i < 45; i++) {
        b.advanceSim(0.1)
        const p = b.siegeMatch().hero
        near = Math.min(near, Math.hypot(p.x - t.x, p.z - t.z))
        far = Math.max(far, p.x)
      }
      b.hold({ forward: 0 })
      b.filmLook(false)
      return { near, far }
    }, tent)
    say('the hero gets to a tent and not into it', got.far > 17 && got.near > 1.5, `nearest ${got.near.toFixed(2)} m to its middle, as far as x ${got.far.toFixed(1)}`)
  }
  await B(() => window.__bastions.freezeSim(true))
  if (env.TIME) await B((t) => window.__bastions.timeOfDay(t), env.TIME)
  for (const [n, w, h] of [['landscape', 844, 390], ['portrait', 390, 844]]) {
    await page.setViewportSize({ width: w, height: h })
    for (const [k, from, to] of [['camp', [3, 2.4, camp.maxZ + 0.5], [-4, 2, camp.minZ + 1]], ['above', [0, 15, camp.maxZ + 13], [0, 0, camp.minZ + 5]]]) {
      await B(([a, c]) => window.__bastions.pinCamera(a, c), [from, to])
      await frames(3)
      if (env.OUT) { fs.mkdirSync(env.OUT, { recursive: true }); await page.screenshot({ path: path.join(env.OUT, `${side}-${n}-${k}.jpg`), type: 'jpeg', quality: 88 }) }
    }
  }
  const more = (await programs()).filter((p) => !was.has(JSON.stringify(p)) && /camp-/.test(JSON.stringify(p)))
  say('nothing of the camp is compiled once the siege is on', !more.length, JSON.stringify(more).slice(0, 300))
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
