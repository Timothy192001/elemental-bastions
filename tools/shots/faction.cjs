// Elemental Bases: the Faction Picker in the built game (npm run build first). PASS / FAIL: a first launch asks, the
// answer is kept over a reload, Settings changes it (menu and in a running match), Cancel keeps it, keys do not leak.
// env: ROOT (dist), PHONE=1 (844x390 touch), OUT=<folder> (pictures)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp4': 'video/mp4' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const phone = !!env.PHONE
  const ctx = await browser.newContext(phone ? { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } })
  const page = await ctx.newPage()
  page.setDefaultTimeout(300000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    if (!localStorage.getItem('eb_settings')) localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
  })
  const info = () => page.evaluate(() => window.__bastions.factionInfo())
  const state = () => page.evaluate(() => window.__bastions.snapshot().state)
  const shot = async (n) => { if (env.OUT) { fs.mkdirSync(env.OUT, { recursive: true }); await page.screenshot({ path: path.join(env.OUT, `${n}${phone ? '-phone' : ''}.jpg`), type: 'jpeg', quality: 85 }) } }
  const load = async () => {
    await page.goto(`http://127.0.0.1:${server.address().port}/`)
    await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  }
  // (clicked from inside the page: the software renderer keeps Playwright's own clicks waiting)
  const click = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel)
  const key = (k) => page.keyboard.press(k)

  await load()
  let i = await info()
  say('a first launch asks for a faction', i.open && i.faction === null, JSON.stringify(i))
  const top = await page.evaluate(() => !!document.elementFromPoint(innerWidth / 2, innerHeight / 2).closest('.ebfp-root'))
  say('the picker is on top of the menu', top)
  await page.waitForTimeout(1200)
  await shot('first')
  await key('Escape')
  say('it cannot be closed without choosing', (await info()).open)
  const hubPick = () => page.evaluate(() => document.querySelector('.ebhub-mode[aria-checked="true"]')?.dataset.mode)
  const was = await hubPick()
  await key('3')
  say('its keys do not open a game mode', (await info()).open && (await hubPick()) === was && !(await page.evaluate(() => document.getElementById('menu').classList.contains('ebq-open'))))
  await key('Enter')
  i = await info()
  say('Enter chooses Flame', !i.open && i.faction === 'flame', JSON.stringify(i))
  say('the menu is there afterwards', (await state()) === 'menu' && await page.evaluate(() => getComputedStyle(document.querySelector('#menu h1')).opacity === '1'))

  await load()
  i = await info()
  say('a second launch does not ask', !i.open && i.faction === 'flame', JSON.stringify(i))

  await click('#ebs-settings-button')
  await shot('settings')
  const fits = await page.evaluate(() => { const r = document.querySelector('.ebs-settings-actions'); return [...r.children].every((b) => { const q = b.getBoundingClientRect(); return q.left >= 0 && q.right <= innerWidth && q.bottom <= innerHeight && q.width > 0 }) })
  say('the settings buttons fit', fits)
  await click('.ebs-faction')
  i = await info()
  say('Settings opens it, settings closed', i.open && !(await page.$('#ebs-settings-overlay')))
  await page.waitForTimeout(1200)
  await shot('change')
  await key('Escape')
  i = await info()
  say('Cancel keeps the faction', !i.open && i.faction === 'flame')

  // in a match: the world holds still under it, and goes on after
  await page.evaluate(() => window.__bastions.menuMode('trial2'))
  await click('.ebq-start')
  await page.waitForFunction(() => ['intro', 'play'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.skipIntro())
  const time = () => page.evaluate(() => window.__bastions.botInfo().matchTime)
  await page.waitForFunction(() => window.__bastions.botInfo().matchTime > 0, null, { polling: 100 }) // (after the count)
  await page.evaluate(() => window.__bastions.openSettings())
  await click('.ebs-faction')
  const t0 = await time()
  await page.waitForTimeout(2500)
  const t1 = await time()
  say('a match holds still under it', (await info()).open && t0 > 0 && t0 === t1, `${t0} ${t1}`)
  await click('.ebfp-card[data-faction="tide"]')
  await click('.ebfp-confirm')
  i = await info()
  say('changed to Tide in a match', !i.open && i.faction === 'tide', JSON.stringify(i))
  await page.evaluate(() => { if (document.body.classList.contains('ebf-paused')) window.__bastions.pause(false) })
  await page.waitForTimeout(6000)
  say('the match goes on', (await state()) === 'play' && (await time()) > t1, `${await time()}`)
  await shot('match')
  const save = await page.evaluate(() => localStorage.getItem('elemental-bases-save-v1'))
  say('the save holds it', JSON.parse(save).faction === 'tide', save)
  say('no page errors', !errors.length, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
