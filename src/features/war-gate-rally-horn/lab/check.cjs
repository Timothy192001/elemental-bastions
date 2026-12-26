// The War Horn in the built game, by finger and by key: PASS / FAIL.
// env: PART (attack | defend | raid), ROOT (dist), SIZE (844x390; 390x844), EL / FOE, OUT=<folder for pictures>
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(process.cwd(), env.ROOT || 'dist')
const part = env.PART || 'attack'
const el = env.EL || 'flame'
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
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', '{"faction":"' + f + '"}')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
  }, el)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 300 })
  const frames = (n) => page.evaluate((k) => new Promise((done) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : done()); f() }), n)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${part}-${el}-${n}-${width}x${height}.jpg`), type: 'jpeg', quality: 88 })
  }
  const raid = part === 'raid'
  if (raid) {
    await page.evaluate(() => void window.__bastions.openCity())
    await page.waitForFunction(() => window.__bastions.cityInfo()?.ready ?? window.__bastions.cityInfo(), null, { polling: 300 })
    await frames(3)
    await page.evaluate(() => window.__bastions.cityDefend(true))
    await page.waitForFunction(() => window.__bastions.cityRaid(), null, { polling: 300 })
  } else {
    await page.evaluate(([p, a, b]) => void window.__bastions.startSiege(p, a, b, {}), [part === 'defend' ? 'defender' : 'attacker', el, env.FOE || 'stone'])
    await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
    await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
  }
  await frames(4)
  const run = (s) => page.evaluate(([n, r]) => { const b = window.__bastions; if (r) return void b.cityRun(n, true); b.filmLook(true); b.advanceSim(n); b.filmLook(false) }, [s, raid])
  const info = () => page.evaluate((r) => (r ? window.__bastions.cityRaid().group.getObjectByName('war-gate-rally-horn').userData.info() : window.__bastions.siegeInfo().followers.find((f) => f.id === 'war-gate-rally-horn')), raid)
  const tile = () => page.evaluate(() => { const t = document.querySelector('.ebrh-tile'); return t && { seen: t.checkVisibility(), is: t.dataset.is, text: t.querySelector('small').textContent, bar: t.querySelector('i').style.transform } })
  const touch = async (sel) => { const b = await page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] }, sel); await page.touchscreen.tap(...b); await frames(3) }
  await run(1)
  say('shut: nothing of it on the screen', (await tile())?.seen === false)
  await touch('.ebod-open')
  await page.waitForTimeout(250)
  await frames(3)
  const box = await page.evaluate(() => {
    const all = [...document.querySelectorAll('.ebod-drawer button')].filter((b) => b.checkVisibility()).map((b) => { const r = b.getBoundingClientRect(); return { name: b.querySelector('b')?.textContent ?? b.textContent, x: r.left, y: r.top, r: r.right, b: r.bottom, spill: b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1 } })
    const wrong = []
    all.forEach((a, i) => {
      if (a.x < 0 || a.y < 0 || a.r > innerWidth || a.b > innerHeight) wrong.push(`${a.name} sticks out`)
      if (Math.min(a.r - a.x, a.b - a.y) < 44) wrong.push(`${a.name} is ${(a.r - a.x).toFixed(0)}x${(a.b - a.y).toFixed(0)}`)
      if (a.spill) wrong.push(`${a.name} spills`)
      all.slice(i + 1).forEach((c) => { if (Math.min(a.r, c.r) - Math.max(a.x, c.x) > 0.5 && Math.min(a.b, c.b) - Math.max(a.y, c.y) > 0.5) wrong.push(`${a.name} over ${c.name}`) })
    })
    const d = document.querySelector('.ebod-drawer').getBoundingClientRect()
    return { wrong, n: all.length, drawer: [d.left, d.top, d.right, d.bottom].map(Math.round) }
  })
  say(`drawer: ${box.n} buttons, none over another, none too small, none off the screen`, !box.wrong.length, `${box.wrong.join(', ')} ${box.drawer}`)
  say('ready', (await tile()).is === 'ready', JSON.stringify(await tile()))
  await shot('drawer')
  await touch('.ebrh-tile')
  const first = await info()
  say('a tap blows it', first.calls === 1 && first.left > 0 && (first.men ?? first.squads.length) > 0, JSON.stringify(first))
  say('and shuts the drawer', !(await tile()).seen)
  // from over the hero's shoulder, a little higher
  const look = () => page.evaluate((r) => {
    const b = window.__bastions
    if (r) { const h = b.cityRaid().walls.player; b.cityView([h.x + 3, h.y + 13, h.z - 24], [h.x, h.y, h.z + 6]) }
    else { const h = b.siegeMatch().hero; const s = b.siegeMatch().o.player === 'attacker' ? 1 : -1; b.pinCamera([h.x + 3, 13, h.z - 22 * s], [h.x, 0, h.z + 8 * s]) }
  }, raid)
  await look()
  await run(Math.max(0.05, 0.55 - (10 - first.left)))
  await frames(2)
  const seen = await page.evaluate((r) => {
    const find = (n) => { if (r) return window.__bastions.cityRaid().group.getObjectByName(n); return null }
    const w = find('rally-horn-wave')
    return w && { wave: w.geometry.drawRange.count !== 0, banners: find('rally-horn-banners').count }
  }, raid)
  if (seen) say('a wave and banners', seen.wave && seen.banners > 0, JSON.stringify(seen))
  await shot('wave')
  await run(1.5)
  await frames(2)
  await shot('banners')
  await page.keyboard.press(raid ? 'q' : 'o')
  await page.waitForTimeout(250)
  await frames(2)
  say('the clock is in the drawer', /^Rally \d+ s$/.test((await tile()).text), JSON.stringify(await tile()))
  await run(9)
  await frames(3)
  if (!(await tile()).seen) await page.keyboard.press(raid ? 'q' : 'o')
  await page.waitForTimeout(250)
  await frames(2)
  say('then how long until the next', /^Ready in \d+ s$/.test((await tile()).text) && (await tile()).is === 'wait', JSON.stringify(await tile()))
  await shot('cooling')
  await page.keyboard.press('r')
  await frames(2)
  say('R does not cut the wait short', (await info()).calls === 1)
  if (!raid) await page.evaluate(() => window.__bastions.pinCamera(null))
  say('no errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
