// The placeable traps in the built game (`npm run build` first): PASS / FAIL. With the drawer shut the page has no button of
// this; behind More the three tiles can be tapped and lie clear of everything; a tap on the ground lays the trap; attackers
// set it off; nothing is left after the fight.
// env: FRONT=raid | siege, SIZE=844x390 (or 390x844, 667x375, 1280x800), FACTION (stone), QUALITY (low), OUT=<folder> for
// pictures, ROOT (dist)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const front = env.FRONT || 'raid'
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const touch = Math.min(width, height) < 700
const faction = env.FACTION || 'stone'
const quality = env.QUALITY || 'low'
const drawer = `.ebod-${front}`
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const heard = []
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${Math.round(process.uptime())} s`, front, `${width}x${height}`, what, ok ? '' : more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: touch, hasTouch: touch })
  const page = await ctx.newPage()
  page.setDefaultTimeout(120000)
  const errors = heard
  // (three.js, when a raid is left while its shaders are still being compiled: so without this feature too)
  page.on('pageerror', (e) => { if (!/reading 'isReady'/.test(e.message)) errors.push(e.message) })
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /ov71/.test(m.text())) errors.push(m.text().slice(0, 900)) })
  await page.addInitScript(([f, q]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q, reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [faction, quality])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  const frames = (n) => page.evaluate((k) => new Promise((done) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : done()); f() }), n)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${front}-${width}x${height}-${n}.png`) })
  }
  let run
  if (front === 'raid') {
    await page.evaluate(([f, q]) => { window.__bastions.openCity(f, { quality: q }) }, [faction, quality])
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await page.evaluate(() => { window.__bastions.cityDefend(true) })
    await page.waitForFunction(() => window.__bastions.cityRaid()?.group.getObjectByName('ov71-traps')?.visible, null, { polling: 100 })
    await page.evaluate(() => window.__bastions.cityHold(true))
    if (await page.isVisible('.ebwp-go').catch(() => false)) await page.click('.ebwp-go')
    run = (s) => page.evaluate((n) => window.__bastions.cityRun(n, true), s)
  } else {
    await page.evaluate(([f, foe]) => void window.__bastions.startSiege('defender', f, foe), [faction, faction === 'flame' ? 'tide' : 'flame'])
    await page.waitForFunction(() => window.__bastions.siegeInfo() && document.getElementById('boot').hidden, null, { polling: 300 })
    await page.waitForFunction(() => [...document.querySelectorAll('button')].some((x) => /skip/i.test(x.textContent) && x.getClientRects().length), null, { polling: 100 })
    await page.evaluate(() => [...document.querySelectorAll('button')].find((x) => /skip/i.test(x.textContent) && x.getClientRects().length).click())
    await frames(3)
    await page.waitForFunction(() => document.querySelector('.ebot'), null, { polling: 100 })
    run = async (s) => {
      await page.evaluate((n) => { const b = window.__bastions; b.filmLook(true); b.advanceSim(n); b.filmLook(false) }, s)
      await frames(2)
    }
  }
  await page.waitForSelector('.ebot', { state: 'attached' })
  await frames(3)
  const seen = () => page.evaluate(() => [...document.querySelectorAll('.ebot-tile, .ebot-say')].filter((e) => e.checkVisibility()).length)
  say('nothing of it while the drawer is shut', (await seen()) === 0)
  await shot('shut')
  const press = (sel) => (touch ? page.tap(sel) : page.click(sel))
  const orders = async () => {
    if (await page.evaluate((d) => document.querySelector(`${d} .ebod-open`).getAttribute('aria-expanded') !== 'true', drawer)) await press(`${drawer} .ebod-open`)
    // (it slides out; it is on the page it was left on)
    await page.waitForTimeout(300)
    if (!(await page.isVisible('.ebot-tile'))) await press(`${drawer} .ebho-more`)
    await frames(2)
    await page.waitForTimeout(260)
  }
  await orders()
  await shot('drawer')
  const boxes = await page.evaluate((d) => {
    const w = document.querySelector(`${d} .ebod-drawer`).getBoundingClientRect()
    const all = [...document.querySelectorAll(`${d} .ebod-drawer button`)].filter((b) => b.checkVisibility()).map((b) => { const r = b.getBoundingClientRect(); return { n: b.textContent, mine: b.matches('.ebot-tile'), l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height, wide: [...b.children].some((c) => c.scrollWidth > c.clientWidth + 1 && c.tagName !== 'svg'), top: document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)?.closest('button') === b } })
    return { all, w: { l: w.left, t: w.top, r: w.right, b: w.bottom } }
  }, drawer)
  const mine = boxes.all.filter((b) => b.mine)
  say('three tiles, 44 px or more', mine.length === 3 && mine.every((b) => b.w >= 44 && b.h >= 44), JSON.stringify(mine))
  say('on the page', mine.every((b) => b.l >= 0 && b.t >= 0 && b.r <= width && b.b <= height), JSON.stringify(mine))
  say('nothing over them, nothing cut', mine.every((b) => b.top && !b.wide), JSON.stringify(mine))
  say('no two buttons of the drawer over each other', !boxes.all.some((a, i) => boxes.all.some((b, k) => k > i && a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1)), JSON.stringify(boxes.all))
  const info = () => page.evaluate(() => window.__bastions.cityRaid()?.group.getObjectByName('ov71-traps')?.userData.info())
  // each is picked, seen in the hand, and laid by a tap on the ground
  const at = front === 'raid' ? [[0.5, 0.5], [0.5, 0.34], [0.5, 0.42]] : [[0.5, 0.45], [0.46, 0.44], [0.54, 0.44]]
  const kinds = ['ember-mine', 'frost-snare', 'stone-spikes']
  let laid = 0
  if (front === 'siege') await page.evaluate(() => {
    // (what lies there and what goes off is told as the siege's own traps are)
    const { events } = window.__bastions.siegeMatch()
    const was = events.push
    window.trapsHeard = []
    events.push = function (...a) {
      for (const { from, e } of a) if (from === 'traps') window.trapsHeard.push({ type: e.type, x: e.x, z: e.z })
      return was.apply(this, a)
    }
  })
  for (let i = 0; i < 3; i++) {
    await orders()
    await press(`.ebot-tile[data-trap=${kinds[i]}]`)
    await frames(3)
    const hint = await page.evaluate(() => { const e = document.querySelector('.ebot-say'); const r = e.getBoundingClientRect(); return { on: e.checkVisibility(), text: e.textContent, in: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight } })
    if (i === 0) {
      say('picked: the drawer shuts and a line says what to do', hint.on && hint.in && /Tap/.test(hint.text), JSON.stringify(hint))
      await shot('hand')
    }
    // (wherever in the view there is open ground)
    for (const [dx, dy] of [[0, 0], [0, 0.08], [0, -0.06], [0.08, 0.02], [-0.08, 0.02], [0, 0.16], [0.12, 0.1], [-0.12, 0.1]]) {
      const x = (at[i][0] + dx) * width
      const y = (at[i][1] + dy) * height
      if (touch) await page.touchscreen.tap(x, y)
      else await page.mouse.click(x, y)
      await frames(2)
      if (!(await page.isVisible('.ebot-say'))) { laid++; break }
    }
  }
  if (front === 'siege') await page.evaluate(() => { window.trapsLaid = window.trapsHeard.filter((e) => e.type === 'triggered').slice(-3) })
  say('three taps on the ground lay three traps', laid === 3, `${laid}`)
  if (await page.isVisible('.ebot-say')) { await press(`${drawer} .ebod-open`); await frames(2); await press(`${drawer} .ebod-open`) }
  await run(0.5)
  await shot('laid')
  await run(2)
  await shot('armed')
  if (front === 'raid') {
    const i = await info()
    say('they lie there', i?.marks === 3 && i.bodies.every((n) => n === 1), JSON.stringify(i))
  }
  await orders()
  await shot('after')
  await press(`${drawer} .ebod-open`)
  if (front === 'raid') {
    await page.evaluate(() => { const r = window.__bastions.cityRaid().raid; r.sound() })
    let went = false
    for (let i = 0; i < 160 && !went; i++) {
      await page.evaluate(() => window.__bastions.cityRun(0.25, false))
      went = ((await info())?.splinters ?? 0) > 0
    }
    say('a raider sets one off', went)
    await run(0.05)
    await shot('fired')
    await page.evaluate(() => { window.__bastions.cityDefend(false) })
    await page.waitForFunction(() => !document.querySelector('.ebot'), null, { polling: 100 })
    say('nothing of it is left', await page.evaluate(() => !document.querySelector('.ebot,.ebot-say')))
  }
  else {
    let hit = null
    for (let i = 0; i < 170 && !hit; i++) hit = await page.evaluate(() => { window.__bastions.filmLook(true); window.__bastions.advanceSim(0.5); return window.trapsHeard.find((e) => e.type === 'burst' && window.trapsLaid.some((l) => l.x === e.x && l.z === e.z)) ?? null })
    say('an attacker sets one off', !!hit, JSON.stringify(await page.evaluate(() => [window.trapsLaid, window.trapsHeard])).slice(0, 900))
    if (hit && env.OUT) {
      await page.evaluate(({ x, z }) => { const b = window.__bastions; const { h } = b.groundHere(x, z); b.pinCamera([x + 4, h + 4.5, z - 8], [x, h + 0.5, z]); b.filmLook(false) }, hit)
      await frames(2)
      await shot('fired')
    }
  }
  say('no errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e, heard); process.exit(1) })
