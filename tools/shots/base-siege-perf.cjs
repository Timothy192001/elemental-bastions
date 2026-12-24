// What a frame of a base siege (Stage 3) costs an emulated phone (844x390, touch, processor slowed THROTTLE times),
// beside a frame of Bastion Siege, the game's usual big battle: milliseconds of rules and of figures, draw calls and
// triangles. The picture itself is drawn by software here, so its own time says nothing about a phone.
// env: ROOT (dist), THROTTLE (4), QUALITY (medium), SIDE, EL, FOE
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(process.cwd(), env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  page.setDefaultTimeout(300000)
  await page.addInitScript((quality) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', '{"faction":"stone"}')
    localStorage.setItem('eb_settings', JSON.stringify({ quality, reduceMotion: true }))
  }, env.QUALITY || 'medium')
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up && window.__bastions.warmed(), null, { polling: 300 })
  const cdp = await page.context().newCDPSession(page)
  const cost = async (what) => {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(env.THROTTLE || 4) })
    const c = await page.evaluate(() => { const b = window.__bastions; b.frameCost(3); return { ...b.frameCost(12), programs: b.drawInfo().programs } })
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
    console.log(`${what.padEnd(34)} rules ${c.sim} ms, figures ${c.visuals} ms, calls ${c.calls}, triangles ${c.tris}, programs ${c.programs}`)
    return c
  }
  const up = () => page.waitForFunction(() => !window.__bastions.loadInfo().up && ['play', 'intro'].includes(document.body.dataset.state), null, { polling: 250 })
  await page.evaluate(() => window.__bastions.startMode('fire', { mode: 'siege', map: 'bastions', teams: 'duo', weather: 'clear' }))
  await up()
  await page.evaluate(() => { const b = window.__bastions; b.skipIntro(); b.filmLook(true); b.advanceSim(20); b.clash?.() })
  await cost('Bastion Siege, everybody together')
  await page.evaluate(() => { window.__bastions.filmLook(false); window.__bastions.pauseAction('quit') })
  await page.evaluate(([a, b, c]) => void window.__bastions.startSiege(a, b, c), [env.SIDE || 'attacker', env.EL || 'flame', env.FOE || 'stone'])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
  await page.evaluate(() => window.__bastions.filmLook(true))
  await cost('Base siege, at the camp')
  await page.evaluate(() => { const b = window.__bastions, m = b.siegeMatch(); m.command({ command: 'shield-march' }); b.advanceSim(62) })
  const near = () => page.evaluate(() => { const b = window.__bastions, m = b.siegeMatch(), s = m.scene.squads[0]; if (s) b.warp(s.x + 2, s.z - 7) })
  await near()
  await cost('Base siege, before the wall')
  await page.evaluate(() => { const b = window.__bastions, m = b.siegeMatch(); m.command({ command: 'attack-wall' }); for (let i = 0; i < 40 && m.phase === 'stage1_outer_siege'; i++) b.advanceSim(4) })
  await cost('Base siege, the breach')
  await page.evaluate(() => { const b = window.__bastions, m = b.siegeMatch(); for (let i = 0; i < 10 && m.phase !== 'stage2_inner_citadel' && !m.result; i++) b.advanceSim(1); b.advanceSim(12) })
  await cost('Base siege, inside')
  await browser.close()
  server.close()
})().catch((e) => { console.error(e); process.exit(1) })
