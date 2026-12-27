// The campaign map's two ways in, in the built game (`npm run build` first): PASS / FAIL.
// env: SIZE (844x390), FACTION (flame), OUT=<folder> for pictures, ROOT (dist), PART=gate / siege / base (the base's own screen, no city)
// (gate and siege), LOSE=1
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
  page.on('console', (m) => { if (/ov74|feature|city station/.test(m.text()) && m.type() !== 'log') errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    if (localStorage.getItem('eb_tutorial_seen')) return
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-onboarding-v1', JSON.stringify({ version: 1, over: true, done: ['siege'] }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('elemental-bases-campaign-v1', JSON.stringify({ version: 1, stars: { 'gale-outpost': ['win', 'swift'], 'gale-keep': ['win'] } }))
    localStorage.setItem('elemental-bases-progress-v1', JSON.stringify({ version: 1, wallet: { gold: 420, essence: 80, shards: 0 }, levels: {},
      rosters: { [f]: { capacity: 30, troops: { vanguard: { 1: 8 }, shieldbearer: { 1: 6 }, ranged: { 1: 6 } }, fallen: {} } }, at: Date.now() }))
  }, faction)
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
    await page.waitForSelector('.ebga-gate .ebcm-map')
    await settle()
  }
  /** every button big enough, on the page (a screen that is taller scrolls, upright only), on top, its words inside, clear of the rest */
  const lies = (q) => page.evaluate((q) => {
    const out = []
    const all = [...document.querySelectorAll(q)].filter((b) => b.getClientRects().length)
    for (const b of all) {
      const r = b.getBoundingClientRect()
      const n = b.textContent.slice(0, 18)
      if (b.tagName === 'BUTTON' && (r.width < 43.5 || r.height < 43.5)) out.push(`small ${n} ${r.width}x${r.height}`)
      if (r.left < 0 || r.right > innerWidth) out.push(`off the side ${n}`)
      if ((r.top < 0 || r.bottom > innerHeight) && innerWidth > innerHeight) out.push(`off the page ${n} ${r.top} ${r.bottom}`)
      if (r.top >= 0 && r.bottom <= innerHeight && !b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) out.push(`covered ${n}`)
      if (b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1) out.push(`text runs out ${n}`)
      for (const o of all) { const p = o.getBoundingClientRect(); if (o !== b && r.left < p.right - 0.5 && p.left < r.right - 0.5 && r.top < p.bottom - 0.5 && p.top < r.bottom - 0.5) out.push(`${n} on ${o.textContent.slice(0, 18)}`) }
    }
    return out.join('; ')
  }, q)
  const end = async () => {
    say('no errors', !errors.length, errors.join(' | '))
    await browser.close()
    server.close()
    process.exit(bad ? 1 : 0)
  }
  const mission = () => page.innerText('.ebsc-info h3')

  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  if (env.PART === 'base') {
    // (as a player gets there: the base's screen, and the gate over it)
    await page.evaluate(() => { window.__bastions.openBase('base'); window.__bastions.openBase('war-gate') })
    await page.waitForSelector('.ebwg-root .ebcm-map')
    await press('.ebwg-root .ebcm-map')
    await page.waitForSelector('.ebsc-root:visible')
    say('from the base screen: the map', await mission() === 'Eddy Landing', await mission())
    await press('.ebsc-go')
    await page.waitForSelector('.ebap-go:visible')
    await settle()
    await press('.ebap-go')
    await page.waitForFunction(() => window.__bastions.siegeMatch()?.o.defender === 'tide', null, { polling: 200, timeout: 200000 })
    say('and the siege it starts', true)
    return end()
  }
  await page.evaluate((f) => { window.__bastions.openCity(f, { quality: 'low' }) }, faction)
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  say('nothing of it on the walk', !await page.$('.ebcm-map'))

  if (env.PART !== 'siege') {
    await popup()
    let l = await lies('.ebga-gate h2,.ebga-gate button,.ebga-gate .ebsr-line')
    say('the popup: all in reach', !l, l)
    say('it counts the stars', /3\/36/.test(await page.innerText('.ebcm-map')), await page.innerText('.ebcm-map'))
    await shot('gate-popup')
    await press('.ebsr-pick[data-pick=stone]')
    await press('.ebcm-map')
    await page.waitForSelector('.ebsc-root:visible')
    say('the map, at the land chosen in the gate; the gate is gone', await mission() === 'Rubble Post' && !await page.$('.ebga-gate'), await mission())
    await settle()
    await shot('map')
    await page.keyboard.press('Escape')
    await settle()
    say('Escape: back on the walk, nothing left over', await page.evaluate(() => !!window.__bastions.cityInfo()?.ready && !document.querySelector('.ebsc-root,.ebcm-map')))
    await popup()
    await press('.ebga-all')
    await page.waitForSelector('.ebwg-root .ebcm-map')
    await settle()
    l = await lies('.ebwg-head h2,.ebwg-head p,.ebwg-root button')
    say('the full gate: all in reach', !l, l)
    await shot('gate-full')
    await page.keyboard.press('m')
    await page.waitForSelector('.ebsc-root:visible')
    say('M opens it from the full gate', await page.evaluate(() => document.querySelector('.ebwg-root').hidden))
    await page.keyboard.press('Escape')
    await settle()
  }

  if (env.PART !== 'gate') {
    await popup()
    await press('.ebsr-pick[data-pick=tide]')
    await press('.ebcm-map')
    await page.waitForSelector('.ebsc-root:visible')
    await press('.ebsc-go')
    await page.waitForSelector('.ebap-go:visible')
    await settle()
    await press('.ebap-go')
    await page.waitForFunction(() => window.__bastions.siegeMatch(), null, { polling: 200, timeout: 200000 })
    await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200, timeout: 200000 })
    say('nothing of it in the siege', !await page.$('[class*=ebcm-]'))
    await settle(2500)
    await page.evaluate((lose) => { window.__bastions.advanceSim(2); window.__bastions.siegeMatch().end(lose ? 'defender' : 'attacker', lose ? 'troops-lost' : 'core-destroyed') }, !!env.LOSE)
    await page.waitForSelector('.ebcm-next')
    await settle(800)
    const l = await lies('.ebcf-acts button')
    say('the summary: all in reach', !l, l)
    const news = await page.evaluate(() => [document.querySelector('.ebcm-news')?.textContent ?? '', document.querySelector('.ebcm-next').textContent])
    say('it says what has opened', env.LOSE ? !news[0] && news[1] === 'Campaign map' : /Now open: Floodgate Keep/.test(news[0]) && news[1] === 'Next stage', news.join(' | '))
    await shot('summary')
    const stars = () => page.evaluate(() => JSON.parse(localStorage.getItem('elemental-bases-campaign-v1')).stars)
    const paid = JSON.stringify(await stars())
    await press('.ebcm-next')
    await page.waitForSelector('.ebsc-root:visible', { timeout: 120000 })
    await settle(800)
    say('home, and the map is open at the next stage', await mission() === (env.LOSE ? 'Eddy Landing' : 'Floodgate Keep') && await page.evaluate(() => !!window.__bastions.cityInfo()?.ready && !document.querySelector('.ebcf-root')), await mission())
    say('the stars are saved, once', JSON.stringify(await stars()) === paid && (!!env.LOSE || /tide-outpost/.test(paid)), paid)
    await shot('map-next')
    await page.keyboard.press('Escape')
    await settle(600)
    say('closed, it stays closed', !await page.$('.ebsc-root'))
  }
  await end()
})().catch((e) => { console.error(e); process.exit(1) })
