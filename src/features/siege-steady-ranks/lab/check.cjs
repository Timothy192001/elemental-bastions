// Soldiers inside the walls in the built game: how evenly they move, picture by picture, and stills of a squad on its way.
// PASS / FAIL. env: ROOT (dist; an older build with BEFORE=1), SIZE (844x390; 390x844), SIDE (attacker; defender), EL / FOE,
// OUT=<folder>. `npm run build` first.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(process.cwd(), env.ROOT || 'dist')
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
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  page.setDefaultTimeout(240000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(([q, el]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ faction: el }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
  }, [env.Q || 'medium', env.EL || 'flame'])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 300 })
  await page.evaluate(([s, a, b]) => void window.__bastions.startSiege(s, a, b, {}), [env.SIDE || 'attacker', env.EL || 'flame', env.FOE || 'stone'])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
  // (stepped and drawn by hand from here: headless Chromium may not run its frames)
  await page.evaluate(() => window.__bastions.filmLook(true))
  await page.addStyleTag({ content: '#hud, #touch { visibility: hidden } #hud *, #touch * { visibility: hidden !important }' })
  const save = async (n) => {
    await page.evaluate(() => { const b = window.__bastions; return b.frameCost(1, false, b.filmClock()) })
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${n}.jpg`), type: 'jpeg', quality: 90 })
  }
  // in through the wall, the quick way: whatever stands there is taken down
  const stage = await page.evaluate(() => {
    const b = window.__bastions
    const m = b.siegeMatch()
    for (let i = 0; i < 80 && m.stage !== 'inner' && !m.result; i++) {
      for (const t of m.heroTargets('attacker')) if (t.id >= 110000 && t.id < 120000) m.strikeAt('attacker', t.id, 1e5, 0, t.x, t.z - 2)
      b.playOut(0.5, 1 / 30)
    }
    return m.stage
  })
  say('through the wall', stage === 'inner', stage)
  // (that way the squads were still out in the field: until most have run in to their places)
  const came = await page.evaluate(() => {
    const b = window.__bastions
    const m = b.siegeMatch()
    for (let i = 0; i < 60 && !m.result; i++) {
      b.playOut(0.5, 1 / 60)
      let men = 0, there = 0
      for (const u of m.inner.units) {
        if (!u.soldiers || u.side !== 'attacker') continue
        for (const q of m.innerBodies.get(u.id)?.bodies ?? []) {
          men++
          if (Math.hypot(q.x + u.x, q.z + u.z) < 6) there++
        }
      }
      if (there > men / 2) return i / 2
    }
    return -1
  })
  say('the squads are in', came >= 0, `after ${came} s`)
  const programs = await page.evaluate(() => window.__bastions.programList().length)
  const walk = (seconds) => page.evaluate((s) => {
    const b = window.__bastions
    const m = b.siegeMatch()
    const last = new Map()
    let moving = 0, jolts = 0
    for (let t = 0; t < s && !m.result; t += 1 / 60) {
      b.playOut(1 / 60, 1 / 60)
      for (const f of m.figures()) {
        if (f.key <= 0 || !f.alive) continue
        const p = last.get(f.key)
        const v = p ? Math.hypot(f.x - p[0], f.z - p[1]) * 60 : 0
        if (p && (v > 0.45 || p[2] > 0.45)) {
          moving++
          if (Math.abs(v - p[2]) > 1.5) jolts++
        }
        last.set(f.key, [f.x, f.z, v])
      }
    }
    return { moving, jolts }
  }, seconds)
  // stills of the squad that moves most, from beside it, a twentieth of a second apart
  for (let i = 0; i < 40; i++) {
    const seen = await page.evaluate(() => {
      const b = window.__bastions
      const m = b.siegeMatch()
      b.playOut(0.25, 1 / 60)
      const u = m.inner.units.find((q) => q.side === 'attacker' && q.soldiers > 3 && q.doing === 'march')
      const squad = u && m.innerBodies.get(u.id)?.bodies.map((q) => q.fig)
      if (!squad?.length) return false
      const x = squad.reduce((n, f) => n + f.x, 0) / squad.length
      const z = squad.reduce((n, f) => n + f.z, 0) / squad.length
      const a = squad[0].yaw + 1.1
      const y = b.groundHere(x, z).h
      b.pinCamera([x + Math.sin(a) * 6.5, y + 2, z + Math.cos(a) * 6.5], [x, y + 0.9, z])
      return true
    })
    if (seen) break
  }
  for (let i = 0; i < 4; i++) {
    await save(`march-${i}`)
    await page.evaluate(() => void window.__bastions.playOut(0.1, 1 / 60))
  }
  const { moving, jolts } = await walk(8)
  const part = (100 * jolts) / Math.max(1, moving)
  if (env.BEFORE) console.log(`before: ${part.toFixed(1)}% jolts of ${moving}`)
  else say('nobody lurches', moving > 300 && part < 1, `${part.toFixed(1)}% jolts of ${moving}`)
  // and a fight, if there is one
  for (let i = 0; i < 60; i++) {
    const seen = await page.evaluate(() => {
      const b = window.__bastions
      const m = b.siegeMatch()
      b.playOut(0.2, 1 / 60)
      const f = m.figures().find((q) => q.key > 0 && q.alive && q.swing > 0.2 && q.swing < 0.4)
      if (!f) return false
      const a = f.yaw + 1.2
      const y = b.groundHere(f.x, f.z).h
      b.pinCamera([f.x + Math.sin(a) * 6, y + 2.1, f.z + Math.cos(a) * 6], [f.x, y + 0.9, f.z])
      return true
    })
    if (seen) { await save('fight'); break }
  }
  const now = await page.evaluate(() => window.__bastions.programList().length)
  console.log('programs', programs, '->', now)
  say('no errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
