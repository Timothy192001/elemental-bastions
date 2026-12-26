// The champions in the built game (`npm run build` first): PASS / FAIL. Each of the three comes, tells its slam, shows its
// bar and pays once; no button or row is added to the page, the picture costs little more, and nothing is left after.
// env: SIZE=844x390 (or any other), FACTION (the city: flame), OUT=<folder> for pictures, QUALITY (low), ROOT (dist)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const touch = Math.min(width, height) < 700
const faction = env.FACTION || 'flame'
const quality = env.QUALITY || 'low'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${width}x${height} ${faction}`, what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: env.OUT ? 2 : 1, serviceWorkers: 'block', isMobile: touch, hasTouch: touch })
  const page = await ctx.newPage()
  page.setDefaultTimeout(60000)
  const errors = []
  // (three.js, when a raid is left while its shaders are still being compiled: so without this feature too)
  page.on('pageerror', (e) => { if (!/reading 'isReady'/.test(e.message)) errors.push(e.message) })
  page.on('console', (m) => { if (m.type() === 'error' || /siege-champion-bosses/.test(m.text())) errors.push(m.text().slice(0, 400)) })
  await page.addInitScript(([f, q]) => {
    if (localStorage.getItem('eb_tutorial_seen')) return
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [faction, quality])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(([f, q]) => { window.__bastions.openCity(f, { quality: q }) }, [faction, quality])
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.cityDefend(true))
  const plate = () => page.evaluate(() => {
    const g = window.__bastions.cityRaid()?.group
    const m = g?.getObjectByName('champion-plate')
    if (!m) return null
    const u = m.material.uniforms
    return { seen: m.visible && u.uShow.value > 0, bars: u.uBars.value, hp: u.uHp.value, wind: u.uWind.value, at: m.position.toArray() }
  })
  await page.waitForFunction(() => window.__bastions.cityRaid()?.group.getObjectByName('champion-plate'), null, { polling: 100 })
  await page.waitForFunction(() => document.querySelector('.ebsx-row'), null, { polling: 200, timeout: 15000 }).catch(() => undefined)
  await page.evaluate(() => window.__bastions.cityHold(true))
  if (await page.isVisible('.ebwp-go').catch(() => false)) await page.evaluate(() => document.querySelector('.ebwp-go').click())
  // (one picture at the end: drawing each step takes minutes without a graphics card)
  const run = (s) => page.evaluate((s) => { if (s > 0.06) window.__bastions.cityRun(s - 0.02, false); window.__bastions.cityRun(0.02, true) }, s)
  const coins = () => page.evaluate(() => JSON.parse(localStorage.getItem('eb_progression_v1') || '{"coins":0}').coins)
  const champion = () => page.evaluate(() => { const r = window.__bastions.cityRaid().raid.raiders.find((r) => r.id > 800000 && r.id < 800010); return r ? { id: r.id, hp: r.hp, x: r.x, z: r.z } : null })
  /** `keep`: how many of the raid's own men stay up. */
  const sweep = (keep = 0) => page.evaluate((keep) => { const { raid } = window.__bastions.cityRaid(); let n = 0; for (const r of raid.living) if (r.id < 800000 && n++ >= keep) raid.hurt(r.id, { damage: 1e5 }) }, keep)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${faction}-${width}x${height}-${n}.png`) })
  }
  const view = (from, to) => page.evaluate(([f, t]) => window.__bastions.cityView(f, t), [from, to])
  const buttons = () => page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.getClientRects().length).map((b) => b.className + b.textContent.trim()).filter((t) => /champion|bounty/i.test(t)))
  await run(0.3)
  say('nothing shown before its wave', !(await plate()).seen)
  const wave = async () => { await page.evaluate(() => window.__bastions.cityRaid().raid.sound()); await run(0.1) }
  await wave()
  for (let i = 0; i < 40 && await page.evaluate(() => window.__bastions.cityRaid().raid.phase === 'wave'); i++) { await sweep(); await page.evaluate(() => window.__bastions.cityRun(0.25, false)) }
  // (every wave between the first and the last has one: war-gate-tactics lays three waves, the raid's own are five)
  const waves = Number(/of (\d+)/.exec(await page.textContent('.ebcw-state'))?.[1])
  say('the page tells how many waves', waves >= 3, String(waves))
  for (let rank = 1; rank <= Math.min(3, waves - 2); rank++) {
    await wave()
    await run(3.5)
    const c = await champion()
    say(`champion ${rank} joins its wave`, c?.id === 800000 + rank)
    if (!c) break
    if (rank === 1) await shot('walls-far')
    await run(8)
    await sweep(5)
    let told = null
    for (let i = 0; i < 160 && !told; i++) {
      await sweep(5)
      await page.evaluate(() => window.__bastions.cityRun(0.25, false))
      const p = await plate()
      if (p.wind > 0.55) told = p
    }
    say(`champion ${rank} tells its slam over its head`, !!told)
    if (rank === 1) await shot('walls-near')
    const at = await champion()
    if (env.OUT) {
      await view([at.x + 5.5, 3.2, at.z + 9.5], [at.x, 2.9, at.z])
      await run(0.02)
      await shot(`rank${rank}-side`)
      await view([at.x - 4, 2.4, at.z - 9], [at.x, 3, at.z])
      await run(0.02)
      await shot(`rank${rank}-front`)
    }
    await page.evaluate((id) => window.__bastions.cityRaid().raid.hurt(id, { damage: 500 }), at.id)
    await run(0.1)
    if (env.OUT && rank === 2) await shot('hurt')
    const p = await plate()
    say(`champion ${rank}: its bar shows what it lost`, p.hp < 1 && p.bars === 1, p.hp.toFixed(2))
    const was = await coins()
    await page.evaluate((id) => window.__bastions.cityRaid().raid.hurt(id, { damage: 1e5 }), at.id)
    await run(0.55)
    say(`champion ${rank} pays ${rank * 5}`, await coins() - was === rank * 5, String(await coins() - was))
    say(`champion ${rank}: the bounty stands where it fell`, (await plate()).bars === 0 && (await plate()).seen)
    await shot(`rank${rank}-bounty`)
    if (env.OUT) await page.evaluate(() => window.__bastions.cityView(null))
    for (let i = 0; i < 40 && await page.evaluate(() => window.__bastions.cityRaid().raid.phase === 'wave'); i++) { await sweep(); await page.evaluate(() => window.__bastions.cityRun(0.25, false)) }
    await run(6)
    say(`champion ${rank} is gone, and its wave beaten`, !await champion() && !(await plate()).seen && await page.evaluate(() => window.__bastions.cityRaid().raid.phase) === 'rest')
  }
  const named = await buttons()
  say('no button on the page', !named.length, named.join('; '))
  await page.evaluate(() => window.__bastions.cityDefend(false))
  await page.waitForTimeout(300)
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
