// The traps of a base siege in the built game: all four kinds laid on the road, set off, and gone with the siege. PASS / FAIL.
//   npm run build && SIDE=attacker FOE=stone SIZE=844x390 node src/features/siege-trap-looks/lab/check.cjs
// env: ROOT (dist), SIDE (attacker; defender), EL / FOE, SIZE (844x390; 390x844), QUALITY (medium), OUT=<folder for pictures>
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
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)); if (/siege-trap-looks/.test(m.text())) errors.push(m.text()) })
  await page.addInitScript(([el, quality]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ faction: el }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality }))
  }, [env.EL || 'flame', env.QUALITY || 'medium'])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 300 })
  await page.evaluate(([side, a, b]) => void window.__bastions.startSiege(side, a, b), [env.SIDE || 'attacker', env.EL || 'flame', env.FOE || 'stone'])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
  const frames = (n) => page.evaluate((k) => new Promise((done) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : done()); f() }), n)
  const look = async (name) => {
    await frames(3)
    if (env.OUT) {
      fs.mkdirSync(env.OUT, { recursive: true })
      await page.screenshot({ path: path.join(env.OUT, `${name}-${width}x${height}.jpg`), type: 'jpeg', quality: 86 })
    }
    return page.evaluate(() => {
      const b = window.__bastions
      const p = b.programList()
      return { calls: b.frameCost(3, false).calls, programs: p.length, names: p.map(String), plates: b.siegeInfo().world.traps }
    })
  }
  // (the road is cleared of its own traps, so that every picture holds the same four)
  await page.evaluate(() => { window.__bastions.siegeMatch().traps.traps.length = 0; window.__bastions.pinCamera([0, 6, -117.5], [0, 0, -105.5]) })
  const none = await look('0-road')
  await page.evaluate(() => {
    const at = [['lava-pit', 3.4, -109], ['stone-spikes', -3.4, -109], ['frost-snare', 3.6, -101.5], ['wind-mine', -3.6, -101.5]]
    at.forEach(([kind, x, z], i) => window.__bastions.siegeMatch().traps.traps.push({ id: 900 + i, kind, x, z, phase: 'armed', t: 0, hits: 0 }))
  })
  const armed = await look('1-armed')
  await page.evaluate(() => { for (const t of window.__bastions.siegeMatch().traps.traps) { t.phase = 'triggered'; t.t = 0 } })
  await page.waitForFunction(() => { const t = window.__bastions.siegeMatch().traps.traps[0]; return t.phase === 'active' && t.t > 0.4 }, null, { polling: 'raf' })
  const open = await look('2-open')
  console.log('draw calls', none.calls, armed.calls, open.calls, 'programs', none.programs, armed.programs, open.programs)
  say('the flat discs are gone', armed.plates === 0 && open.plates === 0)
  say('the ground of all four is one draw', armed.calls - none.calls <= 2, `${none.calls} -> ${armed.calls}`)
  const fresh = open.names.filter((n) => !none.names.includes(n))
  say('no program is made in the fight', fresh.length === 0, fresh.join(' | ').slice(0, 400))
  await page.evaluate(() => { window.__bastions.pinCamera(null); window.__bastions.siegeMatch().retreat() })
  await page.waitForFunction(() => document.body.dataset.state === 'ended', null, { polling: 200 })
  await page.evaluate(() => window.__bastions.pauseAction('quit'))
  await frames(8)
  say('the siege is left', await page.evaluate(() => !window.__bastions.siegeInfo()))
  say('no errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
