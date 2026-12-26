// The loop gone round twice in one visit, in the built game (`npm run build` first), PASS / FAIL: base, War Gate, campaign
// siege, home by the summary, and again; then a duel won, a rematch, and "Restart" in it, which is no victory.
// env: SIZE (844x390), ROOT (dist), PART=siege / duel (both)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { SIZE = '844x390', ROOT = 'dist', PART = 'siege,duel' } = process.env
const [width, height] = SIZE.split('x').map(Number)
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, ok ? '' : more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: true, hasTouch: true, deviceScaleFactor: 1 })).newPage()
  page.setDefaultTimeout(200000)
  const errors = []
  page.on('pageerror', (e) => { if (!/reading 'isReady'/.test(e.message)) errors.push(e.message) })
  page.on('console', (m) => { if (/feature|call stack/.test(m.text()) && m.type() === 'error') errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-onboarding-v1', JSON.stringify({ version: 1, over: true, done: ['siege'] }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('elemental-bases-progress-v1', JSON.stringify({ version: 1, wallet: { gold: 420, essence: 80, shards: 0 }, levels: {},
      rosters: { flame: { capacity: 30, troops: { vanguard: { 1: 8 }, shieldbearer: { 1: 6 }, ranged: { 1: 6 } }, fallen: {} } }, at: Date.now() }))
  })
  const until = (fn, arg) => page.waitForFunction(fn, arg, { polling: 200 })
  const saves = () => page.evaluate(() => {
    const read = (k) => JSON.parse(localStorage.getItem(k) ?? 'null')
    return { wins: read('eb_campaign_rank_v1')?.wins ?? { duel: 0, attack: 0, defend: 0 }, taken: Object.keys(read('elemental-bases-campaign-v1')?.stars ?? {}).length, gold: read('elemental-bases-progress-v1').wallet.gold }
  })
  const inCity = () => until(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) })

  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await until(() => window.__bastions && document.getElementById('boot').hidden)
  await page.evaluate(() => { window.__bastions.openCity('flame', { quality: 'low' }) })
  await inCity()

  for (let round = 1; PART.includes('siege') && round <= 2; round++) {
    const at = await page.evaluate(() => window.__bastions.cityPoints().find((p) => p[0] === 'War Gate'))
    await page.evaluate(([, x, z]) => { window.__bastions.cityWarp(x, z - 1.2, 0); window.__bastions.cityHold(true); window.__bastions.cityRun(0.3, true) }, at)
    await page.waitForSelector('.ebwk-prompt:visible')
    await page.tap('.ebwk-prompt')
    await page.waitForSelector('.ebga-gate .ebsr')
    await page.waitForTimeout(400)
    await page.tap('.ebga-way[data-go=attack]')
    await page.waitForSelector('.ebtk')
    await page.waitForTimeout(400)
    await page.tap('.ebtk-way[data-tactic=charge]')
    await until(() => window.__bastions.siegeMatch())
    await until(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' })
    await page.evaluate(() => window.__bastions.siegeMatch().end('attacker', 'citadel-captured'))
    await page.waitForSelector('.ebcf-root .ebcf-home')
    const won = await saves()
    say(`round ${round}: the bastion and the victory are kept once`, won.wins.attack === round && won.taken === round, JSON.stringify(won))
    await page.evaluate(() => document.querySelector('.ebcf-home').click())
    await inCity()
    await page.waitForTimeout(1500)
    const home = await page.evaluate(() => ({ summary: document.querySelectorAll('.ebcf-root,.ebcf-engines,.ebsr').length, failed: !!window.__bastions.cityInfo()?.failed }))
    const now = await saves()
    say(`round ${round}: home, with nothing of the siege on the page and nothing paid again`, !home.summary && !home.failed && now.gold === won.gold && now.wins.attack === round, JSON.stringify({ home, won, now }))
  }

  if (PART.includes('duel')) {
    const begin = () => until(() => document.body.dataset.state === 'play' || document.body.dataset.state === 'intro')
    await page.evaluate(() => void window.__bastions.startMode('fire', { mode: 'duel', difficulty: 'recruit', weather: 'clear', duel: { foe: 'water', rounds: 1, standoff: false, dojo: null } }))
    await begin()
    await page.evaluate(() => { window.__bastions.skipIntro(); window.__bastions.forceEnd('win') })
    await until(() => JSON.parse(localStorage.getItem('eb_campaign_rank_v1')).wins.duel === 1)
    // (the button waits a moment before it takes a press)
    await until(() => { if (document.body.dataset.state === 'ended') document.getElementById('rematch').click(); return document.body.dataset.state !== 'ended' })
    await begin()
    await page.evaluate(() => { window.__bastions.skipIntro(); window.__bastions.pause(true); window.__bastions.pauseAction('restart') })
    await page.waitForTimeout(6000)
    await begin()
    const last = await saves()
    say('"Restart" after an earlier victory is no victory', last.wins.duel === 1, JSON.stringify(last))
  }
  say('no errors', !errors.length, errors.slice(0, 5).join(' / '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
