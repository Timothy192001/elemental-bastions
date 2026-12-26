// Siege relics in the built game (`npm run build` first): PASS / FAIL.
// env: PART (yard: pictures of the pedestals; gate: the War Gate's line, a siege won, the relic in the yard; raid: walls held;
// lines: the War Gate's line at its longest, with all eight relics),
// SIZE (844x390; 390x844), FACTION (flame), OUT=<folder> for pictures, ROOT (dist), QUALITY (low; medium, high), TIME (midday)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const touch = Math.min(width, height) < 700
const faction = env.FACTION || 'flame'
const part = env.PART || 'gate'
const KEY = 'eb_siege_relics_v1'
const ALL = ['stone', 'tide', 'flame', 'gale'].flatMap((f) => [`${f}-attack`, `${f}-defend`])
const start = part === 'yard' || part === 'lines' ? ALL : part === 'raid' ? ['stone-attack', 'tide-attack', 'gale-attack'] : ['gale-attack', 'stone-defend', 'tide-defend']
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
let l = ''
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${width}x${height}`, what, ok ? '' : more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: touch, hasTouch: touch, deviceScaleFactor: env.OUT ? 2 : 1 })).newPage()
  page.setDefaultTimeout(200000)
  const errors = []
  page.on('pageerror', (e) => { if (!/reading 'isReady'/.test(e.message)) errors.push(e.message) })
  page.on('console', (m) => { if (/siege relics|siege-loot|feature/.test(m.text()) && m.type() !== 'log') errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(([f, key, won]) => {
    if (localStorage.getItem('eb_tutorial_seen')) return
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-onboarding-v1', JSON.stringify({ version: 1, over: true, done: ['siege'] }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('elemental-bases-progress-v1', JSON.stringify({ version: 1, wallet: { gold: 420, essence: 80, shards: 0 }, levels: {},
      rosters: { [f]: { capacity: 30, troops: { vanguard: { 1: 8 }, shieldbearer: { 1: 6 }, ranged: { 1: 6 } }, fallen: {} } }, at: Date.now() }))
    localStorage.setItem(key, JSON.stringify({ version: 1, won }))
  }, [faction, KEY, start])
  const press = (q) => (touch ? page.tap(q) : page.click(q))
  const settle = (ms = 300) => page.waitForTimeout(ms)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${n}-${faction}-${width}x${height}.jpg`), type: 'jpeg', quality: 84 })
  }
  const kept = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)).won, KEY)
  const ready = () => page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  const load = async () => {
    await page.goto(`http://127.0.0.1:${server.address().port}/`)
    await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
    await page.evaluate(([f, quality, time]) => { window.__bastions.openCity(f, { quality, time }) }, [faction, env.QUALITY || 'low', env.TIME || 'midday'])
    await ready()
  }
  const view = async (n, from, to) => {
    await page.evaluate(([f, t]) => { const b = window.__bastions; b.cityHold(true); b.cityView(f, t); b.cityRun(0.04, true) }, [from, to])
    await shot(n)
  }
  /** what is written there: on the page, wide enough, cut off nowhere, on nothing else that is written or pressed */
  const lies = (q, scrolls) => page.evaluate(([q, scrolls]) => {
    const el = document.querySelector(q)
    if (!el?.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return `${q} is not there`
    const out = []
    const r = el.getBoundingClientRect()
    if (r.left < 0 || r.right > innerWidth || !scrolls && (r.top < 0 || r.bottom > innerHeight)) out.push(`off the page ${[r.left, r.top, r.right, r.bottom].map(Math.round)}`)
    if (r.width < 150) out.push(`narrow: ${r.width}`)
    if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) out.push('text runs out')
    if (r.bottom <= innerHeight && !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) out.push('covered')
    const card = el.closest('.ebga-card, .ebwg-root, #end, .ebcf-card, .ebcw-end') ?? document.body
    for (const o of card.querySelectorAll('button, p, h1, h2, h3, h4, li, dt, dd, span')) {
      if (o.contains(el) || el.contains(o) || !o.textContent.trim() || !o.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
      const p = o.getBoundingClientRect()
      if (r.left < p.right - 0.5 && p.left < r.right - 0.5 && r.top < p.bottom - 0.5 && p.top < r.bottom - 0.5) out.push(`on "${o.textContent.trim().slice(0, 24)}"`)
    }
    return out.join('; ')
  }, [q, scrolls])
  const popup = async () => {
    const at = await page.evaluate(() => window.__bastions.cityPoints().find((p) => p[0] === 'War Gate'))
    await page.evaluate(([, x, z]) => { window.__bastions.cityWarp(x, z - 1.2, 0); window.__bastions.cityHold(true); window.__bastions.cityRun(0.3, true) }, at)
    await page.waitForSelector('.ebwk-prompt:visible')
    await press('.ebwk-prompt')
    await page.waitForSelector('.ebga-gate .ebrl-gate')
    await settle()
  }

  await load()
  say('nothing of it on the walk', !await page.$('.ebrl-gate, .ebrl-won'))
  if (part === 'yard') {
    await page.addStyleTag({ content: '.ebct-root > *:not(canvas), body > div:not(.ebct-root) { opacity: 0 !important }' })
    await page.evaluate(() => { const b = window.__bastions; b.cityWarp(0, 26, 0); b.cityRun(1) })
    await view('walk', [0, 3.2, 20], [0, 3, 40])
    await view('attack', [16.6, 2.3, 30.6], [16.6, 1.35, 36.5])
    await view('defend', [-16.6, 2.3, 30.6], [-16.6, 1.35, 36.5])
    await view('side', [10.6, 2.1, 32.4], [17.6, 1.3, 37])
  }
  if (part === 'gate' || part === 'lines') {
    await popup()
    if (part === 'gate') say('the popup says what is home', await page.innerText('.ebrl-gate') === 'Relics 3 of 8. In your sieges: +1% health, +1% speed, +3% wall strength.', await page.innerText('.ebrl-gate'))
    l = await lies('.ebga-gate .ebrl-gate', height > width)
    say('its line in the popup', !l, l)
    await shot(`${part}-popup`)
    const buttons = await page.$$eval('[class*=ebrl] button, button[class*=ebrl]', (b) => b.length)
    say('no button of its own', buttons === 0)
    await press('.ebga-all')
    await page.waitForSelector('.ebwg-attack .ebsr')
    await settle()
    l = await lies('.ebwg-root .ebrl-gate', height > width)
    say('its line in the full gate', !l, l)
    l = await page.evaluate(() => [...document.querySelectorAll('.ebwg-root button')].filter((b) => b.getClientRects().length).map((b) => [b.textContent.trim().slice(0, 14), b.getBoundingClientRect()]).filter(([, r]) => r.left < 0 || r.right > innerWidth || innerWidth > innerHeight && r.bottom > innerHeight).map(([n, r]) => `${n} ${r.bottom}`).join())
    say('every button of the gate is still in reach', !l, l)
    await shot(`${part}-full`)
  }
  if (part === 'gate') {

    // an attack on Tide, taken
    await press('.ebsr-pick[data-pick=tide]')
    await press('.ebwg-attack .ebwg-go, .ebwg-attack [data-go], .ebwg-attack button:not(.ebsr-pick)')
    await page.waitForSelector('.ebtk')
    await settle()
    await press('.ebtk-way[data-tactic=charge]')
    await page.waitForFunction(() => window.__bastions.siegeMatch(), null, { polling: 200 })
    await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
    say('nothing of it in the fight', !await page.$('.ebrl-gate, .ebrl-won'))
    // (a captain has 112 health; the Frost Chalice adds a hundredth)
    const hp = await page.evaluate(() => window.__bastions.snapshot().player.hp)
    say('the perks are on the hero', hp > 112.5 && hp < 114, hp)
    await page.evaluate(() => { window.__bastions.advanceSim(2); window.__bastions.siegeMatch().end('attacker', 'core-destroyed') })
    await page.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).won.length > 3, KEY, { polling: 200 })
    await page.waitForSelector('.ebcf-card .ebrl-won')
    await settle(500)
    say('one relic, of those who were beaten', (await kept()).filter((r) => !start.includes(r)).join() === 'tide-attack', (await kept()).join())
    await shot('won')
    l = await lies('.ebrl-won', height > width)
    say('the end card says so', !l && await page.innerText('.ebrl-won') === 'Relic won: Drowned Horn, +5% recovery in your sieges', l)
    await page.getByRole('button', { name: /return to your city/i }).click()
    await ready()
    await settle(1000)
    await popup()
    say('the gate counts it', /^Relics 4 of 8\. .*\+5% recovery/.test(await page.innerText('.ebrl-gate')), await page.innerText('.ebrl-gate'))
    await load()
    say('there after a reload', (await kept()).length === 4)
  }
  if (part === 'raid') {
    const held = await page.evaluate(async () => {
      const b = window.__bastions
      await b.cityDefend(true)
      b.cityHold(true)
      const { raid } = b.cityRaid()
      for (let i = 0; i < 4000 && !raid.over; i++) {
        raid.sound()
        for (const r of raid.living) raid.hurt(r.id, { damage: 1e5 })
        b.cityRun(0.1, false)
        if (i % 20 === 19) await new Promise((r) => setTimeout(r))
      }
      b.cityHold(false)
      return raid.phase
    })
    say('the walls are held', held === 'held', held)
    await page.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).won.length > 3, KEY, { polling: 200 })
    await settle(1500)
    const foe = { stone: 'flame', flame: 'tide', tide: 'gale', gale: 'stone' }[faction]
    say('one relic, of those who came', (await kept()).filter((r) => !start.includes(r)).join() === `${foe}-defend`, (await kept()).join())
    await shot('held')
    l = await lies('.ebcw-end .ebrl-won', height > width)
    say('the end card says so', !l, l)
  }
  say('no errors', !errors.length, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
