// Soldier blows in the built game: a siege is played until the armies meet, then a strip of the soldiers at close quarters.
// PASS / FAIL, and pictures. env: ROOT (dist; an older build to compare with), SIZE (844x390; 390x844), EL / FOE, SIDE,
// OUT=<folder> (also six of them in a row at their blows, `line-*`), SHOTS (pictures of the strip, 6), WAIT (seconds of siege before the first look, 14). `npm run build` first.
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
  // (small until there is something to look at: drawn without a graphics card, loading takes half as long)
  const page = await browser.newPage({ viewport: { width: 240, height: 120 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (/soldier blows/i.test(m.text()) || (m.type() === 'error' && !/Failed to load resource/.test(m.text()))) errors.push(m.text().slice(0, 300)) })
  const el = env.EL || 'flame'
  await page.addInitScript(([q, own]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ faction: own }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
  }, [env.Q || 'medium', el])
  const t0 = Date.now()
  const since = () => `${((Date.now() - t0) / 1000).toFixed(0)} s`
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const vat = () => page.evaluate(() => { const c = window.__bastions.crowdInfo(); return { bytes: c.vatBytes } })
  await page.evaluate(([a, b, s]) => void window.__bastions.startSiege(s, a, b, { attackers: Array.from({ length: 8 }, (_, i) => ({ id: `a${i}`, troops: ['vanguard', 'shieldbearer', 'ranged', 'breacher'].map((role, k) => ({ role, tier: 1, count: k ? 1 : 3 })) })) }), [el, env.FOE || 'stone', env.SIDE || 'attacker'])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  console.log('in the siege after', since())
  if (!env.ROOT) {
    // (what the crowd keeps of a soldier grows by the five blows; a second or two of background work while the page draws)
    const learned = await page.waitForFunction((least) => window.__bastions.crowdInfo().vatBytes > least, 9.5e6, { polling: 200, timeout: 40000 }).then(() => true, () => false)
    const big = await vat()
    say('the armies learn their blows', learned, `${(big.bytes / 1e6).toFixed(1)} MB for the larger element (7.9 without), at ${since()}`)
  }
  await page.evaluate(() => { window.__bastions.filmLook(true); window.__bastions.siegeMatch().command({ command: 'attack-wall' }) })
  const step = (s) => page.evaluate((n) => window.__bastions.playOut(n, 1 / 60), s)
  const draw = () => page.evaluate(() => { const b = window.__bastions; const c = b.frameCost(1, false, b.filmClock()); return { calls: c.calls, tris: c.tris } })
  // where most of them are at it: who has struck lately, and how many stand round them
  await step(Number(env.WAIT || 14))
  let at = null
  for (let i = 0; i < 160 && !at; i++) {
    await step(0.5)
    at = await page.evaluate((least) => {
      const men = window.__bastions.siegeMatch().figures().filter((f) => f.key > 0 && f.alive && !f.lift && f.pace < 0.7)
      const round = (f) => men.filter((q) => q.swing >= 0 && Math.hypot(q.x - f.x, q.z - f.z) < 4).length
      const best = men.filter((f) => f.swing >= 0).sort((p, q) => round(q) - round(p))[0]
      return best && round(best) >= least ? { x: best.x, z: best.z, n: round(best) } : null
    }, i < 12 ? 3 : i < 24 ? 2 : 1)
  }
  say('the armies meet', !!at, at ? `${at.n} strike at (${at.x.toFixed(0)}, ${at.z.toFixed(0)}), ${since()}` : '')
  if (at) {
    await page.setViewportSize({ width, height })
    await draw()
    const programs = await page.evaluate(() => window.__bastions.programList().length)
    if (env.OUT) fs.mkdirSync(env.OUT, { recursive: true })
    if (env.OUT && !env.BARE) { await page.screenshot({ path: path.join(env.OUT, 'play.jpg'), type: 'jpeg', quality: 88 }) }
    await page.addStyleTag({ content: '#hud, #touch { visibility: hidden } #hud *, #touch * { visibility: hidden !important }' })
    await page.evaluate((p) => { const b = window.__bastions; const y = b.groundHere(p.x, p.z).h; b.pinCamera([p.x + 5.2, y + 2.3, p.z - 2.2], [p.x, y + 0.9, p.z]) }, at)
    for (let i = 0; i < Number(env.SHOTS || 6); i++) {
      await draw()
      if (env.OUT) await page.screenshot({ path: path.join(env.OUT, `strip-${i}.jpg`), type: 'jpeg', quality: 88 })
      await step(0.2)
    }
    const cost = await draw()
    const now = await page.evaluate(() => window.__bastions.programList().length)
    say('no shader is made in the fight', now <= programs, `${programs} -> ${now}; ${cost.calls} calls, ${cost.tris} triangles`)
  }
  if (env.OUT && at) {
    // three of either army side by side on open ground, everybody at a blow: the siege is not asked, only how it draws them
    await page.evaluate((p) => {
      const b = window.__bastions
      const m = b.siegeMatch()
      // (the row and the camera before it clear of rocks, and away from where they fight)
      const free = (x, z) => { const w = b.nearestWall(x, z); return w ? Math.hypot(w.x - x, w.z - z) - w.r : 99 }
      const men = [...m.figures()].filter((f) => f.alive)
      let best = [-1, 0, p.z]
      for (let x = -44; x <= 44; x += 2) for (let z = -118; z <= -60; z += 2) {
        const room = Math.min(9, free(x, z), free(x, z - 6.4), ...men.map((f) => Math.hypot(f.x - x, f.z - z + 3)))
        if (room > best[0]) best = [room, x, z]
      }
      const [, mid, z] = best
      const line = Array.from({ length: 6 }, (_, i) => ({ key: 90000 + i, side: i < 3 ? 'attacker' : 'defender', squad: 'line', role: 'vanguard', tier: 1, x: mid + (2.5 - i) * 1.75, z, lift: 0, yaw: Math.PI + (i < 3 ? 0.75 : -0.75), scale: 1, pace: 0, swing: -1, hitT: 9, alive: true, deadT: 0, soldier: null }))
      window.__line = line
      m.figures = () => line
      const y = b.groundHere(mid, z).h
      b.pinCamera([mid, y + 1.7, z - 6.4], [mid, y + 0.85, z])
    }, at)
    // (a picture for every tenth of a second of the blow; then once more, for the next one in the chain)
    for (let i = 0; i < 14; i++) {
      await page.evaluate((t) => { for (const f of window.__line) f.swing = t < 0.6 ? t : -1 }, ((i % 7) + 0.5) * 0.1 + (i % 7 === 6 ? 0.6 : 0))
      await step(0.1)
      await draw()
      await page.screenshot({ path: path.join(env.OUT, `line-${String(i).padStart(2, '0')}.jpg`), type: 'jpeg', quality: 90 })
    }
  }
  say('no errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  server.close()
  console.log('done after', since())
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
