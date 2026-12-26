// The campaign at the War Gate in the built game (`npm run build` first): PASS / FAIL.
// env: SIZE (844x390), FACTION (flame), OUT=<folder> for pictures, ROOT (dist), PART=gate (without the siege, but with the search)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const touch = Math.min(width, height) < 700
const faction = env.FACTION || 'flame'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${width}x${height}`, what, ok ? '' : more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: touch, hasTouch: touch, deviceScaleFactor: env.OUT ? 2 : 1 })).newPage()
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => { if (!/reading 'isReady'/.test(e.message)) errors.push(e.message) })
  page.on('console', (m) => { if (/siege-campaign|feature/.test(m.text()) && m.type() !== 'log') errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    if (localStorage.getItem('eb_tutorial_seen')) return
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-onboarding-v1', JSON.stringify({ version: 1, over: true, done: ['siege'] }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('elemental-bases-campaign-v1', JSON.stringify({ version: 1, stars: { 'gale-outpost': ['win'], 'gale-keep': ['win'] } }))
    localStorage.setItem('elemental-bases-progress-v1', JSON.stringify({ version: 1, wallet: { gold: 420, essence: 80, shards: 0 }, levels: {},
      rosters: { [f]: { capacity: 30, troops: { vanguard: { 1: 8 }, shieldbearer: { 1: 6 }, ranged: { 1: 6 } }, fallen: {} } }, at: Date.now() }))
  }, faction)
  const load = async () => {
    await page.goto(`http://127.0.0.1:${server.address().port}/`)
    await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
    await page.evaluate((f) => { window.__bastions.openCity(f, { quality: 'low' }) }, faction)
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  }
  const press = (q) => (touch ? page.tap(q) : page.click(q))
  const settle = (ms = 300) => page.waitForTimeout(ms)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${n}-${width}x${height}.jpg`), type: 'jpeg', quality: 80 })
  }
  const popup = async () => {
    const at = await page.evaluate(() => window.__bastions.cityPoints().find((p) => p[0] === 'War Gate'))
    await page.evaluate(([, x, z]) => { window.__bastions.cityWarp(x, z - 1.2, 0); window.__bastions.cityHold(true); window.__bastions.cityRun(0.3, true) }, at)
    await page.waitForSelector('.ebwk-prompt:visible')
    await press('.ebwk-prompt')
    await page.waitForSelector('.ebga-gate .ebsr')
    await settle()
  }
  /** every button of the screen big enough, on the page, on top, its words inside, clear of the others and of the line */
  const lies = (q) => page.evaluate((q) => {
    const out = []
    const all = [...document.querySelectorAll(`${q} button, ${q} .ebsr-line`)].filter((b) => b.getClientRects().length)
    for (const b of all) {
      const r = b.getBoundingClientRect()
      const n = b.textContent.slice(0, 16)
      if (b.tagName === 'BUTTON' && (r.width < 43.5 || r.height < 43.5)) out.push(`small ${n} ${r.width}x${r.height}`)
      if (r.left < 0 || r.right > innerWidth) out.push(`off the side ${n}`)
      // (a screen taller than the page scrolls: only upright)
      if ((r.top < 0 || r.bottom > innerHeight) && innerWidth > innerHeight) out.push(`off the page ${n} ${r.top} ${r.bottom}`)
      if (r.bottom <= innerHeight && !b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) out.push(`covered ${n}`)
      if (b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1) out.push(`text runs out ${n}`)
      for (const o of all) { const p = o.getBoundingClientRect(); if (o !== b && r.left < p.right - 0.5 && p.left < r.right - 0.5 && r.top < p.bottom - 0.5 && p.top < r.bottom - 0.5) out.push(`${n} on ${o.textContent.slice(0, 16)}`) }
    }
    return out.join('; ')
  }, q)
  const line = () => page.innerText('.ebsr-line')
  const won = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.ebsr-pick')].map((b) => [b.dataset.pick, b.querySelectorAll('.won').length])))

  await load()
  say('nothing of it on the walk', !await page.$('.ebsr'))
  await popup()
  let l = await lies('.ebga-gate')
  say('the popup: all in reach', !l, l)
  say('two badges for Gale, none elsewhere', JSON.stringify(await won()) === JSON.stringify({ gale: 2, tide: 0, flame: 0, stone: 0, rival: 0 }), JSON.stringify(await won()))
  say('the next bastion is named', /Eddy Landing/.test(await line()), await line())
  await shot('popup')
  await press('.ebga-all')
  await page.waitForSelector('.ebwg-attack .ebsr')
  await settle()
  l = await lies('.ebwg-root')
  say('the full gate: all in reach', !l, l)
  await shot('gate')
  await press('.ebsr-pick[data-pick=gale]')
  say('a shut citadel says what it asks', /For the Grand Citadel: win \d+ more star/.test(await line()), await line())
  await shot('gate-shut')
  await press('.ebsr-pick[data-pick=rival]')
  await settle()
  l = await lies('.ebwg-root')
  say('Rival: all in reach', !l, l)
  await shot('gate-rival')
  await page.keyboard.press('ArrowUp')
  say('the keys go along the row', /Rubble Post/.test(await line()), await line())
  await press('.ebwg-cancel')
  await settle()
  await load()
  await popup()
  say('the choice is there after a reload', await page.getAttribute('.ebsr-pick[data-pick=stone]', 'aria-pressed') === 'true')

  if (env.PART !== 'gate') {
    await press('.ebsr-pick[data-pick=tide]')
    await press('.ebga-way[data-go=attack]')
    await page.waitForSelector('.ebtk')
    await settle()
    await press('.ebtk-way[data-tactic=charge]')
    await page.waitForFunction(() => window.__bastions.siegeMatch(), null, { polling: 200, timeout: 200000 })
    const m = await page.evaluate(() => ({ foe: window.__bastions.siegeMatch().o.defender, queue: window.__bastions.stage4Info().queue }))
    say('the march is on Tide, without a search', m.foe === 'tide' && m.queue === 'closed', JSON.stringify(m))
    await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200, timeout: 200000 })
    const before = await page.evaluate(() => window.__bastions.baseInfo().profile)
    await page.evaluate(() => { window.__bastions.advanceSim(2); window.__bastions.siegeMatch().end('attacker', 'core-destroyed') })
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('elemental-bases-campaign-v1')).stars['tide-outpost'], null, { polling: 200 })
    await settle(1500)
    const after = await page.evaluate(() => window.__bastions.baseInfo().profile)
    say('paid once: gold, stone and a bed, no trophies', after.wallet.gold > before.wallet.gold && after.stone > before.stone && after.housing.beds === before.housing.beds + 1 && after.rating.rating === before.rating.rating, JSON.stringify([before.wallet, after.wallet, before.stone, after.stone, before.housing, after.housing]))
    await page.waitForSelector('text=Eddy Landing taken')
    await shot('won')
    // the summary's own way home
    await page.getByRole('button', { name: /return to your city/i }).click()
    await page.waitForFunction(() => window.__bastions.cityInfo()?.ready, null, { polling: 200 })
    await settle(1500)
    await shot('home')
    await popup()
    const w = await won()
    say('its badge is at the gate, and the next bastion named', w.tide === 1 && /Charcoal Camp/.test(await line()), `${JSON.stringify(w)} ${await line()}`)
    await shot('popup-after')
  }
  else {
    await press('.ebsr-pick[data-pick=rival]')
    await press('.ebga-way[data-go=attack]')
    await page.waitForSelector('.ebtk')
    await settle()
    await press('.ebtk-way[data-tactic=charge]')
    await page.waitForFunction(() => window.__bastions.stage4Info().queue !== 'closed', null, { polling: 100 })
    say('Rival: the search, as before', true)
  }
  say('no errors', !errors.length, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
