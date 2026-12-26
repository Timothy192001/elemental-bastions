// Morale's row in the built game's Orders drawer: PASS / FAIL.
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
  const row = () => page.evaluate(() => {
    const t = document.querySelector('.ebaw')
    if (!t) return null
    const r = t.getBoundingClientRect()
    return { seen: t.checkVisibility(), text: t.querySelector('em').textContent, buttons: t.querySelectorAll('button,[tabindex]').length, spill: t.scrollWidth > t.clientWidth + 1, box: [r.left, r.top, r.right, r.bottom].map(Math.round),
      squads: [...t.querySelectorAll('li:not([hidden])')].map((l) => ({ name: l.textContent, m: l.dataset.m, bar: l.querySelector('u').style.transform })) }
  })
  const touch = async (sel) => { const b = await page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] }, sel); await page.touchscreen.tap(...b); await frames(3) }
  await run(1)
  say('shut: nothing of it on the screen', (await row())?.seen !== true, JSON.stringify(await row()))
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
    const m = document.querySelector('.ebaw').getBoundingClientRect()
    if (m.left < d.left || m.right > d.right || m.top < d.top || m.bottom > d.bottom) wrong.push('morale sticks out of the drawer')
    all.forEach((a) => { if (Math.min(a.r, m.right) - Math.max(a.x, m.left) > 0.5 && Math.min(a.b, m.bottom) - Math.max(a.y, m.top) > 0.5) wrong.push(`morale over ${a.name}`) })
    if (d.bottom > innerHeight || d.right > innerWidth || d.left < 0) wrong.push('the drawer sticks out')
    return { wrong, n: all.length, drawer: [d.left, d.top, d.right, d.bottom].map(Math.round) }
  })
  // what the row costs: the drawer's height without it
  const cost = await page.evaluate(() => {
    const d = document.querySelector('.ebod-drawer')
    const [t, next, now] = [document.querySelector('.ebaw'), document.querySelector('.ebaw').nextSibling, d.getBoundingClientRect().height]
    t.remove()
    const was = d.getBoundingClientRect().height
    d.insertBefore(t, next)
    return [was, now].map(Math.round)
  })
  say('held sideways the drawer is hardly any higher for it', width < height || cost[1] - cost[0] <= 4, cost.join(' -> '))
  say(`drawer: ${box.n} buttons, none over another, none too small, none off the screen`, !box.wrong.length, `${box.wrong.join(', ')} ${box.drawer}`)
  const first = await row()
  say('a row of words and bars, nothing to press', first.seen && !first.buttons && !first.spill && first.text === 'Steady' && first.squads.length >= 3, JSON.stringify(first))
  await shot('steady')
  // the horn, through its own tile, is heard
  await touch('.ebrh-tile')
  await run(0.2)
  await page.waitForTimeout(700)
  await frames(4)
  const open = async () => {
    if (!(await row()).seen) await page.keyboard.press(raid ? 'q' : 'o')
    await page.waitForTimeout(300)
    await frames(3)
  }
  say('given an order, the drawer is shut and so is this', !(await row()).seen)
  await open()
  const high = await row()
  say('the War Horn lifts them', high.squads.some((q) => q.m === 'high'), JSON.stringify(high.squads))
  await shot('horn')
  // losses, by the battle's own blows
  await page.evaluate((r) => {
    const b = window.__bastions
    if (r) { const g = b.cityRaid().walls.garrison; const all = g.living; all.slice(0, Math.ceil(all.length * 0.7)).forEach((s) => g.hurt(s.id, 1e6)); return }
    const m = b.siegeMatch()
    const side = m.o.player === 'attacker' ? 'attack' : 'defend'
    for (const q of m.bands.values()) if (q.q.side === side) for (const s of q.q.members.slice(0, 3)) m.army.hit(s.id, { damage: 1e6, knock: 0, fromX: 0, fromZ: 0, faction: null })
  }, raid)
  await run(0.2)
  await open()
  const low = await row()
  say('losses bring them down', low.squads.some((q) => q.m === 'low'), JSON.stringify(low.squads))
  await shot('low')
  if (!raid) await page.evaluate(() => window.__bastions.pinCamera(null))
  say('no errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
