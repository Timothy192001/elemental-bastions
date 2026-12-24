// "Defend" in the walkable city (src/bases/integration/city-defense) in the built game (npm run build first), and the
// archways and night lights on the walk. PASS / FAIL and pictures.
// env: ROOT (dist), FACTION (tide), PHONE=1 (844x390 touch), OUT=<folder>, QUALITY (medium), TIME (goldenHour),
// VIEWS=a,b (only these pictures)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }
const faction = env.FACTION || 'tide'
const phone = !!env.PHONE

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: phone ? { width: 844, height: 390 } : { width: 1280, height: 800 }, serviceWorkers: 'block', ...(phone ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(200000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || (/THREE\./.test(m.text()) && !/KHR_parallel|already non-indexed/.test(m.text()))) errors.push(m.text().slice(0, 600)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  const info = () => page.evaluate(() => window.__bastions.cityInfo())
  const run = (s, draw = false) => page.evaluate(([s, d]) => window.__bastions.cityRun(s, d), [s, draw])
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${faction}-${n}${phone ? '-phone' : ''}.jpg`), type: 'jpeg', quality: 84 })
  }
  const see = async (n, from, to) => {
    if (env.VIEWS && !env.VIEWS.split(',').includes(n)) return
    await page.evaluate(([f, t]) => window.__bastions.cityView(f, t), [from, to])
    await run(0.1, true)
    await shot(n)
    await page.evaluate(() => window.__bastions.cityView(null))
  }
  await page.evaluate(() => document.querySelector('[data-act="modes"]').click())
  await page.evaluate(([q, t]) => window.__bastions.openCity(undefined, { quality: q, time: t }), [env.QUALITY || 'medium', env.TIME || 'goldenHour'])
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  let i = await info()
  say(`${faction}: the city opens`, i.ready, i.failed)
  await page.evaluate(() => window.__bastions.cityHold(true))
  say('the night lights are there', i.night && i.night.lamps > 10, JSON.stringify(i.night))
  await see('gate-out', [3, 3.4, 64], [0, 5, 43])
  await see('gate-in', [-3, 3, 26], [0, 4.6, 40])
  if (!env.VIEWS || env.VIEWS.includes('night')) {
    await page.evaluate(() => window.__bastions.cityTime('night'))
    await run(0.4)
    i = await info()
    say('they come on after dark', i.night.night > 0.9 && i.night.lit > 0, JSON.stringify(i.night))
    await see('night-yard', [6, 3, 27], [-3, 1.5, 8])
    await see('night-gate', [2, 3, 60], [0, 5, 43])
    await page.evaluate((t) => window.__bastions.cityTime(t), env.TIME || 'goldenHour')
  }
  await page.click('.ebct-views [data-do="defend"]')
  await page.waitForFunction(() => { const r = document.querySelector('.ebct-root'); return r.classList.contains('ebct-defend') && !r.classList.contains('ebct-manning') }, null, { polling: 200 })
  i = await info()
  say('up on the walls', i.view === 'defend' && i.defense && i.defense.on.y > 6, JSON.stringify(i.defense?.on))
  await run(0.2, true)
  const over = await page.evaluate(() => {
    const out = []
    const list = [...document.querySelectorAll('.ebct-top button, .ebcw button, .ebwd button')].filter((b) => b.getClientRects().length)
    for (const b of list) {
      const r = b.getBoundingClientRect()
      if (r.height < 43.5 || r.width < 43.5 || r.left < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight) out.push(`${b.textContent.trim()} ${r.width}x${r.height}`)
      const card = document.querySelector('.ebcw-state').getBoundingClientRect()
      if (!b.closest('.ebcw-state') && r.left < card.right && r.right > card.left && r.top < card.bottom && r.bottom > card.top) out.push(`on the card: ${b.textContent.trim()}`)
      if (!b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) out.push(`covered: ${b.textContent.trim()}`)
    }
    return out.join('; ')
  })
  say('its buttons fit and can be pressed', !over, over)
  await shot('walls')
  const act = async (a) => { await page.click(`.ebcw [data-act="${a}"]`) }
  await act('portcullis')
  await act('brace')
  await act('wave')
  await run(8)
  i = await info()
  say('portcullis down, doors braced, raiders on the road', i.defense.portcullis === 'lowered' && i.defense.braces === 6 && i.defense.phase === 'wave' && i.defense.raiders > 0, JSON.stringify(i.defense))
  await page.click('.ebwd-open')
  await shot('orders')
  await page.click('.ebwd-pill[data-order="man-cannons"]')
  i = await info()
  say('an order is given', i.defense.order === 'man-cannons')
  // the cannon to the left of the gate
  await page.evaluate(() => { window.__bastions.cityWarp(12, 43.4, 0, 7); window.__bastions.cityRun(0.2) })
  await page.keyboard.press('KeyE')
  await run(1)
  i = await info()
  say('the hero serves a cannon', !!i.defense.manning, i.defense.manning)
  await run(5)
  await page.keyboard.press('Space')
  await run(0.5, true)
  await shot('cannon')
  await page.keyboard.press('KeyE')
  await run(7)
  await see('raid', [17, 12, 72], [0, 1.5, 47])
  await act('drop')
  await run(1.35)
  await see('drop', [9, 5, 58], [0, 4, 44])
  await see('brace', [-6, 3.6, 30], [0, 2.4, 41])
  await run(45)
  i = await info()
  say('the first wave is beaten by the garrison and the hero\'s orders', i.defense.felled > 8 && i.defense.gate > 0.4, JSON.stringify(i.defense))
  await page.evaluate(() => {
    const d = window.__bastions.cityRaid()
    d.city.hitWall('front-left-1', 900)
    d.city.hitWall('war-gate', 700)
    d.city.fire.ignite('tent-1', 1)
    d.city.fire.ignite('smithy', 1)
  })
  // (they come in groups: until the last of the wave is out and down)
  for (let k = 0; k < 40 && (await info()).defense.phase === 'wave'; k++) {
    await page.evaluate(() => { const d = window.__bastions.cityRaid(); for (const r of d.raid.living) d.raid.hurt(r.id, { damage: 9999 }) })
    await run(1)
  }
  await run(14)
  i = await info()
  say('between waves the crews come out', i.defense.phase === 'rest' && i.defense.crews > 0, JSON.stringify(i.defense))
  const tent = await page.evaluate(() => { const b = window.__bastions.cityRaid().city.fire.states[0]; return window.__bastions.cityRaid().city.crews.workers.filter((w) => w.task !== 'indoors').map((w) => [w.x, w.z])[0] ?? [0, 30] })
  await see('crews', [tent[0] + (tent[0] > 0 ? -9 : 9), 4.5, tent[1] - 7], [tent[0], 1.5, tent[1]])
  await see('front', [-26, 9, 66], [-8, 3, 43])
  await see('yard', [0, 15, -6], [0, 3, 40])
  // the gate falls
  await page.evaluate(() => { const d = window.__bastions.cityRaid(); d.city.hitWall('war-gate', 99999) })
  await run(0.3, true)
  i = await info()
  say('a fallen gate ends it', i.defense.phase === 'lost' && await page.isVisible('.ebcw-end'))
  await shot('lost')
  await page.click('.ebcw-end [data-end="again"]')
  await run(0.2)
  i = await info()
  say('and it can be tried again', i.defense.phase === 'muster' && i.defense.gate === 1)
  const mem = await page.evaluate(() => document.querySelectorAll('.ebwd, .ebcw').length)
  say('with one page over it, not two', mem === 2, String(mem))
  await page.keyboard.press('Escape')
  await run(0.3, true)
  i = await info()
  say('Escape goes down to the outpost', i.view === 'outpost' && !i.defense && !await page.evaluate(() => document.querySelector('.ebwd, .ebcw')))
  await page.click('.ebct-views [data-do="city"]')
  await run(0.3, true)
  say('and the giant city is still there', (await info()).view === 'city')
  await page.keyboard.press('Escape')
  say('Escape leaves to the main menu', await page.evaluate(() => !window.__bastions.cityInfo()))
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 6).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
