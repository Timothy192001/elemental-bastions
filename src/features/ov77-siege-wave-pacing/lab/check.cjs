// The recovery window in the built game (`npm run build` first): PASS / FAIL. The count on the page stands and goes on, its line
// lies on nothing and takes no pointer, the player's call goes before it, and no button is added.
// env: SIZE=844x390, FACTION=tide, OUT=<folder> for pictures.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { env } = process
const root = path.resolve(__dirname, '../../../../dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${width}x${height}`, what, ok ? '' : more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, serviceWorkers: 'block', isMobile: true, hasTouch: true })
  const page = await ctx.newPage()
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /ov77/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  const city = env.FACTION || 'tide'
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, city)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate((f) => { window.__bastions.openCity(f, { quality: 'low' }) }, city)
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.cityDefend(true))
  await page.waitForSelector('.ebwp-go')
  await page.tap('.ebwp-go')
  await page.waitForFunction(() => document.querySelector('.ebsx-row') && document.getElementById('ebwz-css'), null, { polling: 200 })
  await page.evaluate(() => window.__bastions.cityHold(true))
  // the city steps and the features see each step, as in a frame
  const run = (s) => page.evaluate(async (s) => {
    for (let t = 0; t < s - 1e-6; t += 0.1) {
      window.__bastions.cityRun(0.1, false)
      await new Promise((r) => requestAnimationFrame(r))
    }
    window.__bastions.cityRun(0.01, true)
  }, s)
  const buttons = () => page.evaluate(() => document.querySelectorAll('.ebct-root button').length)
  const left = () => page.evaluate(() => window.__bastions.cityRaid().raid.left)
  const count = () => page.evaluate(() => document.querySelector('.ebcw-state span').textContent)
  const title = () => page.evaluate(() => document.querySelector('.ebwz b')?.textContent ?? '')
  /** The first wave has been beaten, `gate` of the War Gate's health is left, and the count is about to reach the hold. */
  const rest = (gate) => page.evaluate((gate) => {
    const d = window.__bastions.cityRaid()
    d.raid.raiders.length = d.raid.owed.length = 0
    d.raid.wave = 1
    d.raid.phase = 'rest'
    d.raid.left = 15
    const g = d.city.walls.parts.find((p) => p.id === 'war-gate')
    g.hp = g.maxHp * gate
  }, gate)
  const lies = () => page.evaluate(() => {
    const el = document.querySelector('.ebwz')
    if (!el) return 'no line'
    for (const a of el.getAnimations({ subtree: true })) { a.pause(); a.currentTime = 900 }
    const seen = (e) => {
      if (!e.getClientRects().length || e.getBoundingClientRect().width <= 1) return false
      for (let p = e; p; p = p.parentElement) { const s = getComputedStyle(p); if (s.visibility === 'hidden' || s.opacity === '0') return false }
      return true
    }
    const r = el.getBoundingClientRect()
    const out = []
    if (!seen(el)) out.push('not to be seen')
    if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) out.push('off the page')
    if (getComputedStyle(el).pointerEvents !== 'none') out.push('takes the pointer')
    for (const o of document.querySelectorAll('button, .ebcw-state, .ebcw-note, .ebwd-banner, .ebwd-gun, .ebwd-say, .ebsx-say, .ebut-say, .ebut > *, .ebus-gauge, .ebtl-toast')) {
      if (!seen(o)) continue
      const b = o.getBoundingClientRect()
      if (r.left < b.right - 0.5 && b.left < r.right - 0.5 && r.top < b.bottom - 0.5 && b.top < r.bottom - 0.5) out.push(`on ${o.className} "${o.textContent.trim().slice(0, 20)}"`)
    }
    return [...new Set(out)].join('; ')
  })

  const had = await buttons()
  await rest(0.2)
  await run(0.3)
  const to = (await left()) - 8
  await run(to + 0.2)
  const l = await lies()
  say(`the line: ${await title()}`, (await title()) === 'The road stays quiet' && !l, l || await title())
  if (env.OUT) {
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${width}x${height}-hold.png`) })
  }
  const [a, said] = [await left(), await count()]
  await run(3)
  say(`the count stands: ${said}`, Math.abs((await left()) - a) < 0.2 && (await count()).startsWith('Next in 8 s'), `${a} ${await left()} ${await count()}`)
  await page.evaluate(() => { const g = window.__bastions.cityRaid().city.walls.parts.find((p) => p.id === 'war-gate'); g.hp = g.maxHp * 0.7 })
  await run(1)
  say('and goes on once the gate will do', (await left()) < 7.3 && (await left()) > 6, await left())
  await rest(0.2)
  await page.evaluate(() => { const r = window.__bastions.cityRaid().raid; r.wave = 2 })
  await run(0.3)
  await run((await left()) - 8 + 0.6)
  const held = await left()
  await page.tap('.ebcw-next')
  await run(0.3)
  const now = await page.evaluate(() => { const { phase, wave } = window.__bastions.cityRaid().raid; return `${phase} ${wave}` })
  say('"Call the wave" goes before it', held > 7 && now === 'wave 3', `${held} ${now}`)
  // (the champion of the last wave brings a health bar, never a button)
  say('no button was added', await buttons() <= had, `${had} ${await buttons()}`)
  await page.evaluate(() => window.__bastions.closeCity())
  await page.waitForTimeout(400)
  say('nothing left behind', !await page.$('.ebwz, #ebwz-css'))
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
