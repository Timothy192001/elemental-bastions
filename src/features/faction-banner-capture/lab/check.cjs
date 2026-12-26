// The enemy's banner in the built game: PASS / FAIL.
// env: ROOT (dist), SIZE (844x390; 390x844), EL / FOE, OUT=<folder for pictures>
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(process.cwd(), env.ROOT || 'dist')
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
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 600)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', '{"faction":"' + f + '"}')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
  }, el)
  const open = async () => {
    await page.goto(`http://127.0.0.1:${server.address().port}/`)
    await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 300 })
  }
  await open()
  const frames = (n) => page.evaluate((k) => new Promise((done) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : done()); f() }), n)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${el}-${n}-${width}x${height}.jpg`), type: 'jpeg', quality: 88 })
  }
  const start = async (side) => {
    await page.evaluate(([s, a, b]) => void window.__bastions.startSiege(s, a, b, {}), [side, el, env.FOE || 'stone'])
    await page.waitForFunction((s) => window.__bastions.siegeMatch()?.o.player === s && !window.__bastions.loadInfo().up, side, { polling: 250 })
    await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
    await frames(4)
  }
  const run = (s) => page.evaluate((n) => { const b = window.__bastions; b.filmLook(true); b.advanceSim(n); b.filmLook(false) }, s)
  const info = () => page.evaluate(() => window.__bastions.siegeInfo().followers.find((f) => f.id === 'faction-banner-capture'))
  const row = () => page.evaluate(() => { const t = document.querySelector('.ebfb-row'); return t && { seen: t.checkVisibility(), is: t.dataset.is, text: t.innerText.replace(/\s+/g, ' ').trim(), spill: t.scrollWidth > t.clientWidth + 1 } })
  const buttons = () => page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.checkVisibility({ visibilityProperty: true })).map((b) => b.className + '|' + b.id).sort())
  const drawer = async (open) => {
    await page.evaluate((o) => { const b = document.querySelector('.ebod-siege .ebod-open'); if ((b.getAttribute('aria-expanded') === 'true') !== o) b.click() }, open)
    await page.waitForTimeout(250)
    await frames(3)
  }

  await start('attacker')
  await run(0.5)
  say('shut: nothing of it on the screen', (await row())?.seen === false)
  say('no button is added', !(await buttons()).some((b) => b.includes('ebfb')))
  await drawer(true)
  say('before the breach the drawer says where', (await row()).is === 'shut', JSON.stringify(await row()))
  const box = await page.evaluate(() => {
    const all = [...document.querySelectorAll('.ebod-drawer button, .ebfb-row')].filter((b) => b.checkVisibility()).map((b) => { const r = b.getBoundingClientRect(); return { name: b.querySelector('b')?.textContent ?? b.textContent, x: r.left, y: r.top, r: r.right, b: r.bottom, spill: b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1 } })
    const wrong = []
    all.forEach((a, i) => {
      if (a.x < 0 || a.y < 0 || a.r > innerWidth || a.b > innerHeight) wrong.push(`${a.name} sticks out`)
      if (a.spill) wrong.push(`${a.name} spills`)
      all.slice(i + 1).forEach((c) => { if (Math.min(a.r, c.r) - Math.max(a.x, c.x) > 0.5 && Math.min(a.b, c.b) - Math.max(a.y, c.y) > 0.5) wrong.push(`${a.name} over ${c.name}`) })
    })
    const at = (s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r && [r.left, r.top, r.right, r.bottom].map(Math.round) }
    return { wrong, drawer: at('.ebod-drawer'), row: at('.ebfb-row'), stick: at('#stick') }
  })
  say('the drawer: nothing over another, nothing off the screen', !box.wrong.length, JSON.stringify(box))
  await shot('1-drawer')
  await drawer(false)

  // the walls down, the hero beside the banner, the court cleared: what the player's own blows would do
  await page.evaluate(() => {
    const b = window.__bastions
    const m = b.siegeMatch()
    b.filmLook(true)
    for (let i = 0; i < 300 && m.stage !== 'inner' && !m.result; i++) {
      for (const t of m.heroTargets('attacker')) if (t.thing && t.id >= 110000 && t.id < 120000) m.strikeAt('attacker', t.id, 90, 0, 0, 0)
      b.advanceSim(0.25)
    }
    b.filmLook(false)
  })
  const hold = () => page.evaluate(() => {
    const b = window.__bastions
    const m = b.siegeMatch()
    for (const u of m.inner.units) if (u.side === 'defender') u.hp = 0
    for (const c of m.champions) c.up = false
    const { at } = b.siegeInfo().followers.find((f) => f.id === 'faction-banner-capture')
    b.warp(at.x + 1.2, at.z - 1.6)
    b.pinCamera([at.x + 7, 5.2, at.z - 12], [at.x + 0.5, 3.4, at.z + 1])
  })
  await hold()
  await run(0.1)
  say('inside', (await page.evaluate(() => window.__bastions.siegeMatch().stage)) === 'inner', JSON.stringify(await info()))
  await frames(3)
  await shot('2-theirs')
  await run(2.2)
  await drawer(true)
  say('the hold is in the drawer', (await row()).is === 'hold' && /^Enemy banner Capturing \d+%$/.test((await row()).text), JSON.stringify(await row()))
  await shot('3-hold')
  for (let i = 0; i < 12 && !(await info()).taken; i++) await run(0.25)
  await frames(3)
  say('taken', (await info()).taken, JSON.stringify(await info()))
  await run(1.3)
  await page.waitForTimeout(200)
  await frames(3)
  say('the morale is in the drawer', (await row()).is === 'morale' && !(await row()).spill, JSON.stringify(await row()))
  await shot('4-ours')
  await run(10)
  await drawer(true)
  const after = await info()
  say('it runs out, the banner stays', after.state === 'ours' && after.height === 1 && after.squads === 0, JSON.stringify(await row()))
  await page.evaluate(() => window.__bastions.pinCamera(null))

  // a defence has none
  if (!env.QUICK) {
    await open()
    await start('defender')
    say('none in Defend', !(await info()) && !(await row()))
  }
  say('no errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
