// The weather in the built game (npm run build first): PASS / FAIL and pictures. A fight is run on, not drawn, until each
// weather has come. env: PART (attack | defend | raid), EL / FOE (tide / flame: factions; the raid's foe is its own),
// WANT (squall,ashfall,dust,gusts), SIZE (844x390; 390x844), OUT=<folder for pictures>, ROOT (dist)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const part = env.PART || 'attack'
const [el, foe] = [env.EL || 'tide', env.FOE || 'flame']
const want = new Set((env.WANT || 'squall,ashfall,dust,gusts').split(','))
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
const name = `${part}-${el}-${width}x${height}`
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${name}: ${what}`, more) }
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  page.setDefaultTimeout(200000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /siege-weather/.test(m.text())) errors.push(m.text().slice(0, 900)) })
  await page.addInitScript((el) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', '{"faction":"' + el + '"}')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
    // (three.js tells whoever listens here of every scene it makes)
    window.scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) window.scenes.push(e.detail) })
    window.sky = () => {
      let found = null
      for (const s of window.scenes) s.traverse((o) => { if (o.name === 'siege-weather') found = o })
      return found?.userData.info() ?? null
    }
  }, el)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 300 })
  const sky = () => page.evaluate(() => window.sky())
  const frames = (n) => page.evaluate((k) => new Promise((done) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : done()); f() }), n)
  const buttons = () => page.evaluate(() => [...document.querySelectorAll('button')].map((b) => b.id || b.className || b.dataset.do || b.textContent.trim()))
  say('nothing in the menu', !(await sky()))
  const raid = part === 'raid'
  if (raid) {
    await page.evaluate(() => void window.__bastions.openCity())
    await page.waitForFunction(() => window.__bastions.cityInfo()?.ready, null, { polling: 300 })
    await page.evaluate(() => { window.__bastions.cityHold(true); window.__bastions.cityDefend(true) })
    await page.waitForFunction(() => window.__bastions.cityRaid(), null, { polling: 300 })
    await page.evaluate(() => { window.__bastions.cityRun(0.1, true); window.__bastions.cityRaid().raid.sound() })
  } else {
    await page.evaluate(([p, a, b]) => void window.__bastions.startSiege(p, a, b, {}), [part === 'defend' ? 'defender' : 'attacker', el, foe])
    await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
    await page.waitForFunction(() => { window.__bastions.siegeSkip(); return window.__bastions.state === 'play' }, null, { polling: 300 })
    await page.evaluate(() => window.__bastions.freezeSim(true))
  }
  const run = (s, draw) => page.evaluate(([s, raid, draw]) => {
    const h = window.__bastions
    if (raid) {
      // (a gate that falls would end the raid: this is about its weather)
      for (const p of h.cityRaid().city.walls.parts) p.hp = p.maxHp
      return h.cityRun(s, draw)
    }
    // (worked out, not drawn: a software renderer takes most of the time)
    h.setHealth(1)
    h.filmLook(true)
    h.advanceSim(s)
    if (draw) h.filmLook(false)
  }, [s, raid, draw])
  const first = await sky()
  say('there before the first weather, and nothing drawn', first && first.level === 0 && first.drawn === 0, JSON.stringify(first))
  const had = await buttons()
  let surged = false
  const line = () => page.evaluate((raid) => document.querySelector(raid ? '.ebcw-note' : '#ebf-call')?.textContent ?? '', raid)
  for (let t = 0; t < 220 && want.size; t += 1) {
    const before = (await sky())?.shifts
    await run(1, false)
    const s = await sky()
    if (!s) break
    if (s.shifts !== before) {
      const l = await line()
      say(`${s.weather} is told, or waits for the champion's bar`, /hit harder/.test(l) === (s.surge > 1) || !raid && !!(await page.evaluate(() => document.body.classList.contains('eb-siege-champion'))), l)
      surged ||= s.surge > 1
      if (env.OUT) { await run(0.05, true); await frames(1); fs.mkdirSync(env.OUT, { recursive: true }); await page.screenshot({ path: path.join(env.OUT, `${name}-${s.weather}-line.jpg`), type: 'jpeg', quality: 85 }) }
    }
    if (s.phase !== 'stay' || !want.delete(s.weather)) continue
    await run(2, false)
    await run(0.05, true)
    await frames(2)
    say(`${s.weather} is drawn`, (await sky()).drawn > 60, JSON.stringify(await sky()))
    if (env.OUT) await page.screenshot({ path: path.join(env.OUT, `${name}-${s.weather}.jpg`), type: 'jpeg', quality: 88 })
  }
  const over = await page.evaluate((raid) => !raid && !!window.__bastions.siegeMatch()?.result, raid)
  say('every weather came, or the siege was decided first', !want.size || over, want.size ? `decided before: ${[...want].join(' ')}` : '')
  say("the player's own strengthened them", surged)
  // (other features bring theirs as the fight goes on: they are named)
  const more = (await buttons()).filter((b) => !had.includes(b))
  say('no button of ours', !more.some((b) => /weather/i.test(b)), `others: ${more.join(', ')}`)
  if (raid) await page.evaluate(() => { window.__bastions.cityHold(false); window.__bastions.cityDefend(false) })
  else await page.evaluate(() => { window.__bastions.freezeSim(false); window.__bastions.pauseAction('quit') })
  await frames(6)
  say('gone with the fight', !(await sky()))
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
