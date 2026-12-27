// The portcullis in the built game: does it fall and rise, is its line in the Orders drawer and nothing else on the page, do
// its boxes keep clear of each other, is a shader made in the middle of a fight, is anything left afterwards. PASS / FAIL.
// env: ROOT (dist), SIZE (844x390; 390x844; 1280x800), SIDE (defender; attacker), OWN / FOE (stone / flame), OUT=<folder>
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(process.cwd(), env.ROOT || 'dist')
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const side = env.SIDE || 'defender'
const own = env.OWN || 'stone'
const foe = env.FOE || 'flame'
const phone = Math.min(width, height) < 600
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
  const page = await browser.newPage({ viewport: { width, height }, isMobile: phone, hasTouch: phone, deviceScaleFactor: env.OUT ? 2 : 1 })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text()) || /ov83/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
  }, own)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 300 })
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${side}-${own}-${n}-${width}x${height}.jpg`), type: 'jpeg', quality: 86 })
  }
  await page.evaluate(([s, a, b]) => void window.__bastions.startSiege(s, a, b, {}), [side, own, foe])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
  const frames = (n) => page.evaluate((k) => new Promise((done) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : done()); f() }), n)
  const run = (s) => page.evaluate((n) => { const b = window.__bastions; b.setHealth(1); b.filmLook(true); b.advanceSim(n); b.filmLook(false) }, s)
  const info = () => page.evaluate(() => window.__bastions.siegeInfo().followers.find((f) => f.id === 'ov83-gatehouse-portcullis'))
  const view = (from, to) => page.evaluate(([f, t]) => window.__bastions.pinCamera(f, t), [from, to])
  const programs = () => page.evaluate(() => window.__bastions.programList().map(String))
  /** Attackers at the doors, a step at a time so that they stay there. */
  const crowd = (n) => page.evaluate((n) => {
    let i = 0
    for (const b of window.__bastions.siegeMatch().bands.values()) if (b.q.side === 'attack') for (const s of b.q.members) if (i < n) Object.assign(s, { x: -3 + (i % 5) * 1.5, z: -43.9 - Math.floor(i++ / 5) * 1.2, hp: s.maxHp })
  }, n)
  const press = async (s, n) => { for (let t = 0; t < s; t += 0.2) { await crowd(n); await run(0.2) } }
  await frames(4)
  let v = await info()
  say('it is there, drawn up', v?.phase === 'raised', JSON.stringify(v))
  const before = await programs()
  const FRONT = [[4.5, 4.4, -58], [0, 3.6, -42]]
  const YARD = [[-2.6, 4.6, -26], [0.6, 3.4, -41]]
  await view(...FRONT)
  await frames(5)
  await shot('1-up-front')
  await view(...YARD)
  await frames(4)
  await shot('2-up-yard')
  if (side === 'defender') {
    await run(4)
    const open = page.locator('.ebod-siege .ebod-open')
    const seen = () => page.evaluate(() => !!document.querySelector('.ebpc-tile')?.checkVisibility())
    say('nothing of it on the page while the drawer is shut', !(await seen()))
    const tap = (l) => (phone ? l.tap() : l.click())
    await page.evaluate(() => window.__bastions.pinCamera(null))
    await tap(open)
    await frames(14)
    const more = page.locator('.ebod-siege .ebho-more')
    if (!(await seen()) && (await more.count())) {
      await tap(more)
      await frames(14)
    }
    say('its line is in the drawer', await seen(), await page.evaluate(() => document.querySelector('.ebpc-tile')?.innerText.replace(/\n/g, ' | ')))
    const boxes = await page.evaluate(() => {
      const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, n: e.className } }
      const mine = box(document.querySelector('.ebpc-tile'))
      const others = [...document.querySelectorAll('.ebod-siege .ebod-drawer button, .ebod-siege .ebod-open')].filter((e) => !e.matches('.ebpc-tile') && e.checkVisibility()).map(box)
      const hit = others.filter((o) => o.l < mine.r - 0.5 && o.r > mine.l + 0.5 && o.t < mine.b - 0.5 && o.b > mine.t + 0.5)
      const el = document.elementFromPoint((mine.l + mine.r) / 2, (mine.t + mine.b) / 2)
      const wide = [...document.querySelectorAll('.ebpc-tile :is(b,small,em)')].filter((e) => e.scrollWidth > e.clientWidth + 1).length
      return { mine, hit: hit.map((h) => h.n), on: !!el?.closest('.ebpc-tile'), wide }
    })
    const { mine } = boxes
    say('on the screen, over nothing else, a thumb high', mine.l >= 0 && mine.t >= 0 && mine.r <= width && mine.b <= height && !boxes.hit.length && boxes.on && !boxes.wide && mine.b - mine.t >= 44, JSON.stringify(boxes))
    await shot('3-drawer')
    await tap(page.locator('.ebpc-tile'))
    await frames(3)
    await run(0.3)
    v = await info()
    say('a tap lets it go', v.phase === 'falling' || v.phase === 'down', v.phase)
    say('and shuts the drawer', !(await seen()))
    await run(1.2)
    say('it lies on the sill', (await info()).phase === 'down')
    // the winch: the hero walks up to it and strikes
    await page.evaluate(() => { const b = window.__bastions; b.warp(2.3, -36.4) })
    await run(0.2)
    await frames(3)
    await shot('4-winch')
    const met = await page.evaluate(() => {
      const m = window.__bastions.siegeMatch()
      const t = m.heroTargets('defender').find((q) => q.id === 830000)
      return t ? m.strikeAt('defender', t.id, 10, 0, 0, 0) : 'no winch'
    })
    v = await info()
    say('a blow on the winch winds it up', met === false && v.phase === 'rising', `${met} ${v.phase}`)
    await run(1.4)
    await view(...YARD)
    await frames(4)
    await shot('5-rising')
    // (the player's word holds for a while: down again, for what comes next)
    await page.evaluate(() => { const m = window.__bastions.siegeMatch(); m.strikeAt('defender', 830000, 10, 0, 0, 0); window.__bastions.warp(0, -28) })
  }
  // the choke point
  await press(side === 'defender' ? 8 : 3, 8)
  v = await info()
  // (it goes up again for squads on their way through: until it is down)
  for (let i = 0; i < 30 && v.phase !== 'down'; i++) {
    await press(1, 8)
    v = await info()
  }
  if (side === 'defender') say('pikes hold the gateway behind it', v.phase === 'down' && v.pikes >= 2 && v.made.struck > 0, JSON.stringify(v))
  else say('it came down before them', v.phase === 'down' && v.made.drops > 0, JSON.stringify(v))
  for (let i = 0; i < 9; i++) { await crowd(8); await run(0.1); await frames(1) }
  await view(...FRONT)
  await frames(4)
  await shot('6-choke-front')
  await view([-3.4, 3.4, -31.5], [0.4, 1.5, -42])
  await frames(4)
  await shot('7-choke-yard')
  await view([7.5, 3.2, -46.5], [-1, 1.4, -42.4])
  await frames(4)
  await shot('8-choke-side')
  // beaten: dented, buckled, broken, then down with the gate
  const blows = (to) => page.evaluate((to) => {
    const m = window.__bastions.siegeMatch()
    const f = () => window.__bastions.siegeInfo().followers.find((q) => q.id === 'ov83-gatehouse-portcullis')
    for (let i = 0; i < 4000 && (!to || f().hp > to * f().max) && f().phase === 'down'; i++) m.strikeWall('gate', 2, null)
    return f()
  }, to)
  await page.evaluate(() => { for (const b of window.__bastions.siegeMatch().bands.values()) if (b.q.side === 'attack') for (const s of b.q.members) Object.assign(s, { z: s.z - 8 }) })
  for (const [to, name] of [[0.6, '9-dented'], [0.2, '10-buckled'], [0, '11-broken']]) {
    // (it may be up just then, for squads of their own)
    for (let i = 0; i < 40 && !['down', 'broken'].includes((await info()).phase); i++) await press(0.6, 5)
    await blows(to)
    await run(0.05)
    await frames(3)
    if (to === 0) { await run(1); await frames(25) }
    await view([1.8, 2.9, -51], [0.2, 2.5, -42])
    await frames(4)
    await shot(name)
  }
  v = await info()
  say('beaten to scrap', v.phase === 'broken', `${JSON.stringify(v)} gate ${await page.evaluate(() => window.__bastions.siegeMatch().walls.parts.find((q) => q.id === 'war-gate').hp)}`)
  const made = (await programs()).filter((p) => !before.includes(p) && /ov83/.test(p))
  say('no shader of its own is made in the fight', made.length === 0, made.join(' '))
  await page.evaluate(() => { const m = window.__bastions.siegeMatch(); for (let i = 0; i < 4000 && m.stage === 'outer'; i++) m.strikeWall('gate', 20, null) })
  await run(0.4)
  await frames(30)
  await view([5, 5, -55], [0, 1.5, -41])
  await frames(5)
  await shot('12-fallen')
  say('it fell with the gate', (await info()).fallen === true)
  await page.evaluate(() => window.__bastions.pauseAction('quit'))
  await frames(8)
  say('nothing is left of it', (await page.evaluate(() => window.__bastions.siegeInfo())) === null && (await page.locator('.ebpc-tile').count()) === 0)
  say('no errors', errors.length === 0, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
