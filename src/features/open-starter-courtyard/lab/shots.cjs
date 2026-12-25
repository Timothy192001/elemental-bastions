// The open courtyard in the built game (npm run build first): pictures and PASS / FAIL.
// env: FACTION (stone), LEVEL (1), TIME (goldenHour), QUALITY (medium), PHONE=1 (844x390) or PORTRAIT=1 (390x844),
// ROOT (dist), VIEWS=a,b (all), CHECK=walk | defend | 0 (all; 0: pictures only), OUT=<folder>
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp4': 'video/mp4' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
const faction = env.FACTION || 'stone'
const f = faction === 'flame' ? 1 : -1
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${faction}: ${what}`, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const phone = !!(env.PHONE || env.PORTRAIT)
  const viewport = env.PORTRAIT ? { width: 390, height: 844 } : phone ? { width: 844, height: 390 } : { width: 1280, height: 720 }
  const page = await (await browser.newContext({ viewport, serviceWorkers: 'block', ...(phone && { isMobile: true, hasTouch: true }) })).newPage()
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /open courtyard/.test(m.text()) || (/THREE\./.test(m.text()) && !/KHR_parallel/.test(m.text()))) errors.push(m.text().slice(0, 900)) })
  await page.addInitScript(([who, level]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: who, resources: { gold: 250, essence: 50 } }))
    if (level > 1) localStorage.setItem('elemental-bases-progress-v1', JSON.stringify({ version: 1, levels: { 'citadel-vault': level } }))
  }, [faction, Number(env.LEVEL || 1)])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(() => document.querySelector('[data-act="modes"]').click())
  await page.evaluate(([q, t]) => window.__bastions.openCity(undefined, { quality: q, time: t }), [env.QUALITY || 'medium', env.TIME || 'goldenHour'])
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  const info = () => page.evaluate(() => window.__bastions.cityInfo())
  let i = await info()
  say('the base opens', i.ready && !i.failed, JSON.stringify({ view: i.view, citizens: i.citizens, colliders: i.colliders, failed: i.failed, level: await page.evaluate(() => window.__bastions.baseInfo().profile.levels['citadel-vault']) }))
  await page.evaluate(() => { window.__bastions.cityHold(true); document.querySelectorAll('.ebct-hint, [class*="ebgd"]').forEach((e) => { e.style.visibility = 'hidden' }) })
  const T = await page.evaluate(() => window.__bastions.cityPoints().find((p) => /rmy|rain/.test(p[0]))?.[1] ?? 1)
  const t = Math.sign(T)
  const VIEWS = {
    arrival: { at: [0, 17, Math.PI] }, gate: { at: [0, -14, 0] },
    above: { from: [26, 34, 52], to: [0, 0, -4] },
    ground: { from: [2, 1.5, 10], to: [-7, 0, 0] },
    market: { from: [-f * 17, 3, 18], to: [-f * 29, 1, 6] },
    forge: { from: [f * 13, 3, 18], to: [f * 25, 1.4, 9] },
    training: { from: [t * 13, 3, -8], to: [t * 24, 0.8, -19] },
    watch: { from: [-t * 19, 3.2, -25.5], to: [-t * 32, 1.8, -35] },
    side: { from: [-20, 2.2, 0], to: [40, 9, -6] },
  }
  for (const n of (env.VIEWS || Object.keys(VIEWS).join()).split(',')) {
    if (!env.OUT) break
    await page.evaluate((v) => {
      const b = window.__bastions
      b.cityView(v.from ?? null, v.to)
      if (v.at) b.cityWarp(...v.at)
      b.cityRun(0.4, true)
    }, VIEWS[n])
    await page.evaluate(() => new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go))))
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${faction}-${n}${env.LEVEL ? `-l${env.LEVEL}` : ''}${env.TIME ? `-${env.TIME}` : ''}${env.PORTRAIT ? '-upright' : phone ? '-phone' : ''}.jpg`), type: 'jpeg', quality: 85 })
    const { calls, triangles, programs } = await info()
    console.log(n, JSON.stringify({ calls, triangles, programs }))
  }
  const part = (n) => (env.CHECK || 'walk,defend').split(',').includes(n)
  if (part('walk')) {
    // straight across the middle on foot, where the market stood
    const walk = async (x, z, yaw, seconds) => {
      await page.evaluate(([a, b, c]) => { window.__bastions.cityView(null); window.__bastions.cityWarp(a, b, c) }, [x, z, yaw])
      await page.keyboard.down('KeyW')
      await page.evaluate((s) => window.__bastions.cityRun(s), seconds)
      await page.keyboard.up('KeyW')
      return (await info()).at
    }
    if (!phone) {
      const a = await walk(5.2, 7, Math.PI, 3.6)
      say('the middle is open: one walks through where the stalls stood', a.z < -4 && Math.abs(a.x - 5.2) < 0.5, JSON.stringify(a))
    }
    for (const view of ['city', 'outpost']) {
      // (they may lie in the city's menu)
      await page.evaluate((v) => { document.querySelector(`.ebct-root [data-do="${v}"]`).click(); window.__bastions.cityRun(0.1) }, view)
    }
    i = await info()
    say('to the Giant City and back', i.view === 'outpost', i.view)
    await page.evaluate((x) => { window.__bastions.cityView(null); window.__bastions.cityWarp(x, 8, 0); window.__bastions.cityRun(0.3) }, -f * 24)
    const shops = (await info()).map.places.find((p) => p.id === 'marketplace')
    say('the map has the market in its corner', shops && shops.far < 9, JSON.stringify(shops))
  }
  if (part('defend')) {
    await page.evaluate(() => { window.__bastions.cityDefend(true) })
    await page.waitForFunction(() => window.__bastions.cityInfo().view === 'defend', null, { polling: 200 })
    await page.evaluate(() => { window.__bastions.cityView([24, 16, -26], [-4, 0, 12]); window.__bastions.cityRun(0.4, true) })
    if (env.OUT) await page.screenshot({ path: path.join(env.OUT, `${faction}-defend.jpg`), type: 'jpeg', quality: 85 })
    await page.evaluate(() => { window.__bastions.cityDefend(false); window.__bastions.cityRun(0.2) })
    i = await info()
    say('to the defended yard and back', i.view === 'outpost', i.view)
  }
  await page.evaluate(() => { window.__bastions.closeCity() })
  await page.waitForTimeout(300)
  // (the walls of "Defend" say this by themselves)
  for (let k = errors.length; k--;) if (/toNonIndexed/.test(errors[k])) errors.splice(k, 1)
  say('no errors', !errors.length, errors.join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})()
