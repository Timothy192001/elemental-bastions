// The shield walls in the built game, by finger and by key: PASS / FAIL.
// env: PART (defend | raid | attack: there is nothing of them there), ROOT (dist), SIZE (844x390; 390x844), EL / FOE, OUT=<folder for pictures>
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(process.cwd(), env.ROOT || 'dist')
const part = env.PART || 'defend'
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
  const info = () => page.evaluate((r) => (r ? window.__bastions.cityRaid().group.getObjectByName('elemental-shield-walls').userData.info() : window.__bastions.siegeInfo().followers.find((f) => f.id === 'elemental-shield-walls')), raid)
  const tile = () => page.evaluate(() => { const t = document.querySelector('.ebod-tile[data-id=hold]'); const w = t?.querySelector('.ebes-word'); return t && { seen: t.checkVisibility(), is: t.dataset.shields, text: w?.textContent, bar: t.querySelector('i')?.style.transform } })
  const touch = async (sel) => { const b = await page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] }, sel); await page.touchscreen.tap(...b); await frames(3) }
  const open = async () => { if (!(await tile()).seen) await touch('.ebod-open'); await page.waitForTimeout(250); await frames(3) }
  await run(1)
  if (part === 'attack') {
    await open()
    say('storming a base: Hold Line is as it was', (await tile()).is === undefined && !(await info()), JSON.stringify(await tile()))
  } else {
    say('shut: nothing of it on the screen', (await tile())?.seen === false && !(await page.evaluate(() => [...document.querySelectorAll('[class*=ebes-]')].some((e) => e.checkVisibility()))))
    await open()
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
    say('ready', (await tile()).is === 'ready' && (await tile()).text === 'Raise shields', JSON.stringify(await tile()))
    await shot('ready')
    // what flies in the raid is there from the first wave on
    if (raid) {
      await page.evaluate(() => window.__bastions.cityRaid().raid.sound())
      for (let i = 0; i < 40 && !(await page.evaluate(() => window.__bastions.cityRaid().raid.pots.length)); i++) await run(0.5)
      await open()
    }
    await touch('.ebod-tile[data-id=hold]')
    const first = await info()
    say('a tap on Hold Line raises them', first.calls === 1 && first.left > 0 && first.walls.length > 0, JSON.stringify(first))
    say('and shuts the drawer', !(await tile()).seen)
    await run(1)
    const w = (await info()).walls[0]
    await page.evaluate(([r, q]) => {
      const b = window.__bastions
      if (r) b.cityView([q.x + 13, 9, q.z + 24], [q.x - 2, 4, q.z])
      else b.pinCamera([q.x + 5, q.y + 4, q.z + 9], [q.x, q.y + 1.2, q.z])
    }, [raid, w])
    await frames(3)
    await shot('walls')
    if (raid) {
      for (let i = 0; i < 12 && !(await info()).stopped; i++) await run(0.4)
      say('they stop fire pots', (await info()).stopped > 0, JSON.stringify(await info()))
      await frames(1)
      await shot('stopped')
    }
    await open()
    say('how long they stand is in the drawer', /^Shields up \d+ s$/.test((await tile()).text), JSON.stringify(await tile()))
    await shot('up')
    await run(9)
    await open()
    await frames(2)
    say('then how long until the next', /^Next in \d+ s$/.test((await tile()).text) && (await tile()).is === 'wait' && !(await info()).walls.length, JSON.stringify(await tile()))
    await shot('cooling')
    await page.keyboard.press('2')
    await frames(3)
    say('Hold Line does not cut the wait short', (await info()).calls === 1)
    await run(20)
    if (!(await info()).wait) {
      if (!raid) await open()
      await page.keyboard.press('2')
      await frames(3)
      say('and the drawer\'s own key 2 raises them again', (await info()).calls === 2, JSON.stringify(await info()))
    }
    if (!raid) await page.evaluate(() => window.__bastions.pinCamera(null))
  }
  say('no errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
