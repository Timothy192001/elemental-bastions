// The paced raid in the built game (`npm run build` first): PASS / FAIL. Each cue lies on nothing of the raid's page, takes no
// pointer, gives way to an order's banner, and is gone by itself; the horns are blown; the formations stand on the road.
// env: SIZES=844x390,390x844,1280x800, NOTCH=1 (a phone's safe areas), FACTION=tide, OUT=<folder> for pictures, ROOT=dist.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0

async function look(browser, size) {
  const [width, height] = size.split('x').map(Number)
  const touch = Math.min(width, height) < 700
  const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${size}${env.NOTCH ? ' notch' : ''}`, what, ok ? '' : more) }
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: touch, hasTouch: touch })
  const page = await ctx.newPage()
  page.setDefaultTimeout(90000)
  const errors = []
  // (three.js, when a raid is left while its shaders are still being compiled: so without this feature too)
  page.on('pageerror', (e) => { if (!/reading 'isReady'/.test(e.message)) errors.push(e.message) })
  page.on('console', (m) => { if (m.type() === 'error' || /siege-wave-pacing/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  if (env.NOTCH) await (await ctx.newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets: width > height ? { left: 47, right: 47, bottom: 21 } : { top: 47, bottom: 34 } })
  const city = env.FACTION || 'tide'
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    window.__starts = 0
    const { start } = OscillatorNode.prototype
    OscillatorNode.prototype.start = function (...a) { window.__starts++; return start.apply(this, a) }
  }, city)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate((f) => { window.__bastions.openCity(f, { quality: 'low' }) }, city)
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  const buttons = () => page.evaluate(() => document.querySelectorAll('.ebct-root button').length)
  await page.evaluate(() => window.__bastions.cityDefend(true))
  await page.waitForSelector('.ebwp-go')
  await page[touch ? 'tap' : 'click']('.ebwp-go')
  await page.waitForFunction(() => document.querySelector('.ebsx-row') && document.querySelector('.ebus-gauge') && document.getElementById('ebwz-css'), null, { polling: 200 })
  await page.evaluate(() => window.__bastions.cityHold(true))
  const had = await buttons()
  /** the city steps and the features see each step, as in a frame */
  const run = (s) => page.evaluate(async (s) => {
    for (let t = 0; t < s; t += 0.1) {
      window.__bastions.cityRun(0.1, false)
      await new Promise((r) => requestAnimationFrame(r))
    }
    window.__bastions.cityRun(0.01, true)
  }, s)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${size}${env.NOTCH ? '-notch' : ''}-${n}.png`) })
  }
  // held in the middle of its animation, and measured there
  const lies = () => page.evaluate(() => {
    const el = document.querySelector('.ebwz')
    if (!el) return 'no cue'
    for (const a of el.getAnimations({ subtree: true })) { a.pause(); a.currentTime = 900 }
    const box = (e) => e.getBoundingClientRect()
    const seen = (e) => {
      if (!e.getClientRects().length || box(e).width <= 1) return false
      for (let p = e; p; p = p.parentElement) { const s = getComputedStyle(p); if (s.visibility === 'hidden' || s.opacity === '0') return false }
      return true
    }
    const r = box(el)
    const out = []
    if (!seen(el)) out.push('not to be seen')
    if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) out.push('off the page')
    if (getComputedStyle(el).pointerEvents !== 'none') out.push('takes the pointer')
    for (const t of el.children) if (t.scrollWidth > t.clientWidth + 1) out.push(`runs out: ${t.textContent}`)
    for (const o of document.querySelectorAll('button, .ebcw-state, .ebcw-note, .ebwd-banner, .ebwd-gun, .ebwd-say, .ebsx-say, .ebut-say, .ebut > *, .ebus-gauge, .ebsb-root, .ebbi-banner, .ebbi-bar, .ebtl-toast')) {
      if (el.contains(o) || !seen(o)) continue
      const b = box(o)
      if (r.left < b.right - 0.5 && b.left < r.right - 0.5 && r.top < b.bottom - 0.5 && b.top < r.bottom - 0.5) out.push(`on ${o.className} "${o.textContent.trim().slice(0, 20)}"`)
    }
    return [...new Set(out)].join('; ')
  })
  const title = () => page.evaluate(() => document.querySelector('.ebwz b')?.textContent ?? '')
  const rest = (wave) => page.evaluate((wave) => {
    const d = window.__bastions.cityRaid()
    d.raid.raiders.length = 0
    d.raid.owed.length = 0
    d.raid.wave = wave
    d.raid.phase = 'rest'
    d.raid.left = 26
  }, wave)
  const names = ['Skirmishers', 'Siege Push']
  await page.evaluate(() => window.__bastions.cityWarp(9.6, 40.4, 0, 7))
  for (const wave of [1, 2]) {
    if (wave > 1) {
      await rest(wave - 1)
      await run(0.2)
      const l = await lies()
      say(`the breather after wave ${wave - 1} is told, and lies on nothing`, /fall back/.test(await title()) && !l, l || await title())
      if (wave === 2) await shot('rest')
    }
    await page.evaluate(() => { window.__bastions.cityRaid().raid.left = 5.5 })
    await run(0.2)
    let l = await lies()
    say(`the horns before wave ${wave}: ${await title()}`, (await title()).includes(names[wave - 1]) && !l, l)
    if (wave === 2) await shot('warning')
    const before = await page.evaluate(() => window.__starts)
    await page.waitForTimeout(1600) // (the far horn ends)
    await page.evaluate(() => window.__bastions.cityRaid().raid.sound())
    await run(0.2)
    l = await lies()
    say(`wave ${wave} is called: ${await title()}`, (await title()) === names[wave - 1] && !l, l || await title())
    say('its horn is blown', await page.evaluate(() => window.__starts) - before >= 9)
    await shot(`wave-${wave}`)
    await run(wave === 1 ? 7 : 12.5)
    if (env.OUT) {
      // from the road, looking at who comes
      await page.evaluate(() => { window.__bastions.cityWarp(0, 66, 0, 0); window.__bastions.cityRun(0.05, true) })
      await shot(`march-${wave}`)
      await page.evaluate(() => { window.__bastions.cityWarp(9.6, 40.4, 0, 7) })
    }
    const n = await page.evaluate(() => window.__bastions.cityRaid().raid.raiders.length)
    say(`${n} are on the road, in squads`, n > 6, n)
  }
  // the last one is the longest line of all: its rams are named
  await rest(2)
  await page.evaluate(() => { window.__bastions.cityRaid().raid.left = 5.5 })
  await run(0.2)
  const last = await lies()
  const line = await page.evaluate(() => document.querySelector('.ebwz span')?.textContent ?? '')
  say(`the horns before the last wave: ${line}`, /Champion Assault/.test(await title()) && /2 rams/.test(line) && !last, last)
  await shot('warning-3')
  // an order given now is read at once
  await page.keyboard.press('Digit3')
  await page.waitForTimeout(400)
  say('it gives way to an order', !await page.$('.ebwz') || !await page.$('.ebtc-open'))
  // the champion comes with a banner and horn of its own
  await rest(2)
  await run(0.2)
  await page.waitForTimeout(600)
  await page.evaluate(() => window.__bastions.cityRaid().raid.sound())
  await run(0.2)
  await page.waitForSelector('.ebbi-banner', { state: 'attached' })
  await run(1.5)
  say('the champion’s banner stands alone', !await page.$('.ebwz'))
  say('no button was added', await buttons() <= had + 1, `${had} ${await buttons()}`)
  await page.evaluate(() => { const d = window.__bastions.cityRaid(); d.city.hitWall('war-gate', 1e6); window.__bastions.cityRun(0.3, true) })
  await page.waitForTimeout(400)
  say('nothing on the raid’s last page', !await page.$('.ebwz, .ebwz-on'))
  await page.evaluate(() => window.__bastions.closeCity())
  await page.waitForTimeout(400)
  say('and nothing left behind', !await page.$('.ebwz, #ebwz-css'))
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await ctx.close()
}

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  for (const size of (env.SIZES || '844x390,390x844,1280x800').split(',')) await look(browser, size)
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
