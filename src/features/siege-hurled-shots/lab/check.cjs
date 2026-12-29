// The shots in the built game (`npm run build` first): one lies in the sling, flies, comes down and breaks. PASS / FAIL, about a
// minute, most of it the game loading. env: SIDE (attacker), EL, FOE (they throw), SIZE (844x390; 390x844), QUALITY (medium),
// OUT=<folder> for pictures, ROOT (dist; an older build too, to compare)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(process.cwd(), env.ROOT || 'dist')
const side = env.SIDE || 'attacker'
const [own, foe] = [env.EL || 'flame', env.FOE || 'stone']
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${side} ${own} ${foe}`, what, more) }
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (small until there is something to look at: drawn without a graphics card, loading takes half as long)
  const page = await browser.newPage({ viewport: { width: 211, height: 98 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, serviceWorkers: 'block' })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (/siege-hurled|THREE.WebGLProgram|THREE.WebGLShader/.test(m.text())) errors.push(m.text().slice(0, 500)) })
  await page.addInitScript(([faction, quality]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction, resources: { gold: 250, essence: 50 } }))
  }, [own, env.QUALITY || 'medium'])
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B((a) => void window.__bastions.startSiege(...a), [side, own, foe])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const programs = () => B(() => window.__bastions.programList().map((p) => JSON.stringify(p)))
  const was = new Set(await programs())
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  await B(() => window.__bastions.filmLook(true))
  const step = (s) => B((n) => { const b = window.__bastions; b.setHealth(1); b.playOut(n, 1 / 60) }, s)
  // (features run in the page's own frames: here the match keeps step with them, so that what trails and flies is where it would be)
  const live = (s) => B(async (n) => {
    const b = window.__bastions
    b.setHealth(1)
    let owed = 0, last = performance.now()
    for (let t = 0; t < n;) {
      await new Promise((r) => requestAnimationFrame(r))
      const now = performance.now()
      owed = Math.min(0.1, (now - last) / 1000)
      last = now
      b.playOut(Math.min(owed, n - t), Math.min(owed, n - t))
      t += owed
    }
  }, s)
  const train = () => B(() => { const i = window.__bastions.siegeInfo().followers.find((f) => f.id === 'siege-ram-catapult'); return { shots: i.shots, engines: i.engines.filter((e) => e.kind === 'trebuchet') } })
  const cost = []
  const draw = async (name, from, to) => {
    await B(([a, b]) => window.__bastions.pinCamera(a, b), [from, to])
    const c = await B(() => { const b = window.__bastions; return b.frameCost(1, false, b.filmClock()) })
    cost.push(`${name} ${c.calls} calls ${Math.round(c.tris / 1000)}k`)
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${side}-${foe}-${name}-${width}x${height}.jpg`), type: 'jpeg', quality: 90 })
  }
  // the hero stands where they throw to
  await B((s) => window.__bastions.warp(0, s === 'attacker' ? -84 : -55), side)
  let now = await train()
  for (let i = 0; i < 120 && !now.shots.some((s) => s.state === 'told'); i++) { await step(0.25); now = await train() }
  const s = now.shots.find((q) => q.state === 'told')
  say('a shot is laid', !!s, JSON.stringify(s))
  if (s) {
    await page.setViewportSize({ width, height })
    const y = await B((p) => window.__bastions.groundHere(p.x, p.z).h, s)
    // whose it is: the engine that has counted one more after it
    const before = now.engines.map((e) => e.thrown)
    const near = now.engines.filter((e) => e.state === 'working').sort((a, b) => Math.abs(a.z - s.z) - Math.abs(b.z - s.z))[0]
    await step(0.75)
    if (near) await draw('1-sling', [near.x * 0.45, y + 3.6, near.z + (side === 'attacker' ? -6 : 9)], [near.x, y + 2.8, near.z])
    // (1.5 s after the mark it is let go, 3.7 s after it strikes)
    const told = async () => (await train()).shots.find((q) => Math.abs(q.x - s.x) + Math.abs(q.z - s.z) < 0.3)?.told ?? 9
    await step(Math.max(0, 2.3 - (await told())))
    await live(Math.max(0, 3.25 - (await told())))
    const e = (await train()).engines.find((q, i) => q.thrown > before[i]) ?? near
    const a = Math.atan2(e.x - s.x, e.z - s.z)
    const from = [s.x - Math.sin(a + 0.9) * 8, y + 2.4, s.z - Math.cos(a + 0.9) * 8]
    await draw('2-falls', from, [s.x + Math.sin(a) * 2, y + 3.4, s.z + Math.cos(a) * 2])
    await live(Math.max(0, 3.7 - (await told())))
    for (const [name, wait] of [['3-breaks', 0.12], ['4-flies', 0.25], ['5-lies', 1.2]]) {
      await live(wait)
      await draw(name, from, [s.x, y + 1, s.z])
    }
    console.log('COST', cost.join(' | '))
  }
  if (!env.ROOT) {
    const more = (await programs()).filter((p) => !was.has(p) && /siege-hurled/.test(p))
    say('its program is made behind the loading screen', !more.length && [...was].some((p) => /siege-hurled/.test(p)), more.join(' ').slice(0, 300))
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
