// The gate's cauldrons in the built game, by finger and by key: PASS / FAIL.
// env: PART (raid | defend | attack: none there), ROOT (dist), SIZE (844x390; 390x844), EL / FOE, OUT=<folder for pictures>, ONLY=drawer
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(process.cwd(), env.ROOT || 'dist')
const part = env.PART || 'raid'
const el = env.EL || 'stone'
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
    await page.evaluate(([p, a, b]) => void window.__bastions.startSiege(p, a, b, {}), [part === 'defend' ? 'defender' : 'attacker', el, env.FOE || (el === 'flame' ? 'stone' : 'flame')])
    await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
    await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
  }
  await frames(4)
  const run = (s) => page.evaluate(([n, r]) => { const b = window.__bastions; if (r) return void b.cityRun(n, true); b.filmLook(true); b.advanceSim(n); b.filmLook(false) }, [s, raid])
  const info = () => page.evaluate((r) => (r ? window.__bastions.cityRaid().group.getObjectByName('siege-gate-oil-cauldrons')?.userData.info() : window.__bastions.siegeInfo().followers.find((f) => f.id === 'siege-gate-oil-cauldrons')) ?? null, raid)
  const tile = () => page.evaluate(() => { const t = document.querySelector('.ebgo-tile'); return t && { seen: t.checkVisibility(), is: t.dataset.is, text: t.querySelector('small').textContent, bar: t.querySelector('i').style.transform } })
  const touch = async (sel) => { const b = await page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] }, sel); await page.touchscreen.tap(...b); await frames(3) }
  const drawer = async () => { await page.keyboard.press(raid ? 'q' : 'o'); await page.waitForTimeout(250); await frames(3) }
  await run(1)
  if (part === 'attack') {
    say('none for whoever attacks', !(await tile()) && !(await info()))
    say('no errors', errors.length === 0, errors.join(' | '))
    await browser.close()
    server.close()
    process.exit(bad ? 1 : 0)
  }
  // so many attackers put before the gate; the rest far off
  const crowd = (n) => page.evaluate(([r, k]) => {
    const b = window.__bastions
    const all = (r ? b.cityRaid().raid.raiders : [...b.siegeMatch().bands.values()].filter((q) => q.q.side === 'attack').flatMap((q) => q.q.members)).filter((s) => s.hp > 0)
    all.forEach((s, i) => { if (i < k) { s.x = (i % 5) * 1.5 - 3; s.z = (r ? 1 : -1) * (45 + Math.floor(i / 5) * 1.4) } })
    return all.length
  }, [raid, n])
  // from the attackers' side, a little up; and from the wall walk behind
  const look = (from, to) => page.evaluate(([r, a, c]) => { const b = window.__bastions; const f = (v) => (r ? v : [-v[0], v[1], -v[2]]); if (r) b.cityView(f(a), f(c)); else b.pinCamera(f(a), f(c)) }, [raid, from, to])
  const OUT = [[8, 7.5, 57], [0, 5.5, 43.5]]
  say('shut: nothing of it on the screen', (await tile())?.seen === false)
  say('they hang there, full', (await info()).pours === 0)
  await look(...OUT)
  await frames(3)
  await shot('hang')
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
  if (env.ONLY === 'drawer') {
    await browser.close()
    server.close()
    process.exit(bad ? 1 : 0)
  }
  await touch('.ebgo-tile')
  say('with nobody there it says so, and nothing is spent', (await tile()).text === 'Nobody there' && (await info()).pours === 0, JSON.stringify(await tile()))
  await drawer()
  // the attackers come
  if (raid) await page.evaluate(() => window.__bastions.cityRaid().raid.sound())
  for (let i = 0; i < 15 && (await crowd(0)) < 9; i++) await run(2)
  await crowd(1)
  await drawer()
  const programs = () => page.evaluate(() => window.__bastions.programList?.().length ?? 0)
  const was = await programs()
  await touch('.ebgo-tile')
  say('one man there: a tap pours, and shuts the drawer', (await info()).pours === 1 && (await info()).unasked === 0 && !(await tile()).seen, JSON.stringify(await info()))
  await crowd(9)
  for (const [n, s] of [['tip', 0.9], ['fall', 0.75], ['land', 0.4], ['lies', 1.6]]) {
    await run(s)
    if (n !== 'lies') await crowd(9)
    await look(...OUT)
    await frames(2)
    await shot(n)
  }
  await look([6.5, 12.5, 34], [0, 6, 46])
  await frames(2)
  await shot('walk')
  if (!raid) say('no program is compiled as they pour', (await programs()) === was, `${was} -> ${await programs()}`)
  await run(3)
  await drawer()
  say('then how long until the next', /^Ready in \d+ s$/.test((await tile()).text) && (await tile()).is === 'wait', JSON.stringify(await tile()))
  await shot('cooling')
  await page.keyboard.press('y')
  await frames(2)
  say('Y does not cut the wait short', (await info()).pours === 1)
  await drawer()
  // full again, and a crowd of three: nobody asks
  await run(14)
  for (let i = 0; i < 20 && (await info()).unasked === 0; i++) {
    if ((await crowd(5)) < 5 && raid) await page.evaluate(() => window.__bastions.cityRaid().raid.sound())
    await run(0.75)
  }
  say('a crowd of three is poured on unasked', (await info()).unasked === 1, JSON.stringify(await info()))
  if (!raid) await page.evaluate(() => window.__bastions.pinCamera(null))
  say('no errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
