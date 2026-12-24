// Pictures of each element's part in a base siege: its shield march under fire, its breach, and its turrets on the wall.
// env: ROOT (dist), PAIRS (attacker>defender, comma separated), OUT, W / H (960x540), QUALITY (medium)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(process.cwd(), env.ROOT || 'dist')
const out = env.OUT || 'shots'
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
  fs.mkdirSync(out, { recursive: true })
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: Number(env.W || 960), height: Number(env.H || 540) } })
  page.setDefaultTimeout(300000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript((quality) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', '{"faction":"stone"}')
    localStorage.setItem('eb_settings', JSON.stringify({ quality, reduceMotion: true }))
  }, env.QUALITY || 'medium')
  for (const pair of (env.PAIRS || 'tide>gale,gale>flame,stone>tide,flame>stone').split(',')) {
    const [a, d] = pair.split('>')
    await page.goto(`http://127.0.0.1:${server.address().port}/`)
    await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 300 })
    await page.evaluate(([a, d]) => void window.__bastions.startSiege('attacker', a, d, { stance: a === 'flame' ? 'sally' : 'lockdown', wallLevel: 1, turretLevel: 1, trophies: { attack: 0, defend: 0 }, defenders: [{ id: 'e', troops: [{ role: 'vanguard', tier: 1, count: 4 }] }] }), [a, d])
    await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
    await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
    // the scene as it is, drawn a few times without the clock (particles need a moment)
    const shot = async (n, from, to) => {
      await page.evaluate(([f, t]) => { const b = window.__bastions; b.pinCamera(f, t); b.playOut(2.5, 1 / 30); b.frameCost(1, false, b.filmClock()); b.pinCamera(f, t) }, [from, to])
      await page.screenshot({ path: path.join(out, `${a}-v-${d}-${n}.jpg`), type: 'jpeg', quality: 84 })
    }
    const run = (what, most) => page.evaluate(([w, n]) => { const b = window.__bastions, m = b.siegeMatch(); const ok = new Function('m', `return ${w}`); for (let i = 0; i < n && !ok(m) && !m.result; i++) b.advanceSim(0.5); const s = m.scene.squads[0]; return { phase: m.phase, x: s?.x ?? 0, z: s?.z ?? 0, at: m.opening } }, [what, most])
    await page.evaluate((lane) => { const b = window.__bastions; b.filmLook(true); document.getElementById('hint').style.display = 'none'; document.getElementById('lookmsg').style.display = 'none'; b.siegeMatch().command({ command: 'shield-march', lane }) }, a === 'stone' ? 'left' : 'center')
    let i = await run('m.scene.squads[0]?.z > -78', 160)
    await shot('march', [i.x + 9, 5, i.z - 10], [i.x - 2, 1.5, i.z + 8])
    await page.evaluate(() => window.__bastions.siegeMatch().command({ command: 'attack-wall' }))
    i = await run("m.phase !== 'stage1_outer_siege' || [...m.bands.values()].some((b) => b.channel)", 200)
    await page.evaluate(() => window.__bastions.advanceSim(3))
    await shot('assault', [i.x + 12, 7, -66], [i.x - 2, 3, -44])
    i = await run("m.phase !== 'stage1_outer_siege'", 300)
    const x = i.at?.x ?? i.x
    await page.evaluate(() => window.__bastions.advanceSim(1.2)); await shot("breach", [x + 7, 5, -62], [x, 3, -43])
    console.log(pair, JSON.stringify(i))
  }
  console.log(errors.length ? `errors: ${errors.slice(0, 3).join('\n')}` : 'no errors')
  await browser.close()
  server.close()
})().catch((e) => { console.error(e); process.exit(1) })
