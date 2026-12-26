// Squads' row, rings and warnings in the built game, by the Orders drawer's own keys: PASS / FAIL, and what lies over what.
// env: PART (attack | defend | raid), ROOT (dist), SIZE (844x390; 390x844), EL / FOE, OUT=<folder for pictures>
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
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((el) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', '{"faction":"' + el + '"}')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
  }, env.EL || 'flame')
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 300 })
  const part = env.PART || 'attack'
  const frames = (n) => page.evaluate((k) => new Promise((done) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : done()); f() }), n)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${part}-${env.EL || 'flame'}-${n}-${width}x${height}.jpg`), type: 'jpeg', quality: 88 })
  }
  const buttons = () => page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.checkVisibility({ opacityProperty: true, visibilityProperty: true })).map((b) => b.id || b.className).sort().join(' '))
  const tap = async (key) => {
    await page.keyboard.press(part === 'raid' ? 'q' : 'o')
    await frames(2)
    if (key) await page.keyboard.press(key)
    await frames(2)
  }
  /** What of the page's own things lies under a box of ours: its text and buttons that show. */
  const under = (sel) => page.evaluate((q) => {
    const el = [...document.querySelectorAll(q)].find((e) => e.checkVisibility())
    if (!el) return { none: true }
    const a = el.getBoundingClientRect()
    const hits = new Set()
    if (a.left < 0 || a.right > innerWidth || a.top < 0 || a.bottom > innerHeight) hits.add('OFF THE PAGE')
    for (const e of document.querySelectorAll('button,canvas.ebsg-map,b,strong,span,small,em')) {
      if (el.contains(e) || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || (e.tagName !== 'CANVAS' && !e.textContent.trim())) continue
      if (e.closest('.ebcl,#boot,.ebod-drawer')) continue
      const r = e.getBoundingClientRect()
      if (r.width && r.left < a.right - 1 && r.right > a.left + 1 && r.top < a.bottom - 1 && r.bottom > a.top + 1) hits.add(`${e.tagName}.${e.id || e.className || e.parentElement.className}:${e.textContent.trim().slice(0, 20)}`)
    }
    return { box: [a.left, a.top, a.right, a.bottom].map(Math.round), text: el.innerText.replace(/\n+/g, ' ').slice(0, 200), hits: [...hits] }
  }, sel)
  const clear = async (name, sel) => { const v = await under(sel); say(`${name}: clear of the rest`, !v.none && !v.hits.length, JSON.stringify(v)) }
  const rings = () => page.evaluate(() => {
    const m = window.__bastions.cityRaid().group.getObjectByName('siege-order-beacons')
    return m ? { drawn: m.geometry.drawRange.count > 0, lit: m.material.uniforms.uLit.value.filter((v) => v.x > 0.5).length } : null
  })
  if (part === 'raid') {
    await page.evaluate(() => void window.__bastions.openCity())
    await page.waitForFunction(() => window.__bastions.cityInfo()?.ready ?? window.__bastions.cityInfo(), null, { polling: 300 })
    await frames(3)
    await page.evaluate(() => window.__bastions.cityDefend(true))
    await page.waitForFunction(() => window.__bastions.cityRaid(), null, { polling: 300 })
    await frames(8)
    const run = (s) => page.evaluate((n) => window.__bastions.cityRun(n, false), s)
    await tap('1')
    await run(3)
    await tap()
    await frames(6)
    await clear('the row', '.ebmo-squads')
    await shot('row')
    await tap()
    const before = await buttons()
    for (const [key, name, from, to] of [['1', 'push', [4, 8, 44], [0, 0, 66]], ['2', 'hold', [3, 8, 18], [0, 0, 36]], ['3', 'flank', [0, 16, 48], [0, 0, 80]]]) {
      await run(10)
      await tap(key)
      await run(1)
      await frames(8)
      const v = await rings()
      say(`${name}: rings`, v?.drawn && v.lit === (name === 'flank' ? 2 : 1), JSON.stringify(v))
      await page.evaluate(([a, b]) => { window.__bastions.cityView(a, b); window.__bastions.cityRun(0.1, true) }, [from, to])
      await frames(6)
      await shot(name)
    }
    { const more = (await buttons()).split(' ').filter((b) => !before.split(' ').includes(b)); say('no new button', !more.length, more.join(' ')) }
    await page.evaluate(() => { const g = window.__bastions.cityRaid().city; const p = g.walls.parts.find((q) => q.id === 'war-gate'); g.hitWall('war-gate', p.maxHp * 0.45) })
    await frames(12)
    await clear('the warning', '.ebmo-warn')
    await shot('warning')
    await page.evaluate(() => window.__bastions.cityDefend(false))
    await frames(4)
    say('gone with the raid', await page.evaluate(() => !document.querySelector('.ebmo')))
  } else {
    await page.evaluate(([p, a, b]) => void window.__bastions.startSiege(p, a, b, {}), [part === 'defend' ? 'defender' : 'attacker', env.EL || 'flame', env.FOE || 'stone'])
    await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
    await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
    const run = (s) => page.evaluate((n) => { const b = window.__bastions; b.filmLook(true); b.advanceSim(n); b.filmLook(false) }, s)
    await run(2)
    await frames(4)
    const before = await buttons()
    await tap()
    await frames(4)
    await clear('the row', '.ebmo-squads')
    await shot('row')
    await tap()
    for (const [key, name] of [['2', 'hold'], ['1', 'push'], ['3', 'flank']]) {
      await run(9)
      await tap(key)
      await run(1)
      await frames(8)
      const at = await page.evaluate((side) => {
        const m = window.__bastions.siegeMatch()
        const o = side === 'attack' ? [...m.commander.plans.values()].filter((p) => p.order.command).map((p) => p.end) : [...m.stances.orders.values()].filter((q) => !q.onWall)
        const out = side === 'defend' && m.lanes.squads.map((q) => q.post && q.way.at(-1)).filter(Boolean)[0]
        const p = out || o[0]
        return p && { x: p.x, z: p.z }
      }, part)
      console.log(name, JSON.stringify(at), await page.evaluate(() => document.querySelector('.ebod-note')?.textContent))
      if (at) await page.evaluate(([a, up]) => window.__bastions.pinCamera([a.x + 3, up, a.z + (a.z > -60 ? -13 : -12)], [a.x, 0, a.z]), [at, 8])
      await frames(4)
      await shot(name)
      await page.evaluate(() => window.__bastions.pinCamera(null))
      await frames(2)
      if (name === 'push') await shot('screen')
    }
    { const more = (await buttons()).split(' ').filter((b) => !before.split(' ').includes(b)); say('no new button', !more.length, more.join(' ')) }
    await page.evaluate(() => { const p = window.__bastions.siegeMatch().walls.parts.find((q) => q.id === 'war-gate'); p.hp = p.maxHp * 0.5 })
    await frames(12)
    await clear('the warning', '.ebmo-warn')
    await shot('warning')
    const c = await page.evaluate(() => { const b = window.__bastions; b.filmLook(true); b.frameCost(2); const v = b.frameCost(6); b.filmLook(false); return v })
    console.log('a frame:', JSON.stringify(c))
  }
  say('no errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
