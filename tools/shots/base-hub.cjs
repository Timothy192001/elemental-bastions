// Elemental Bases: the four building screens in the built game (npm run build first). PASS / FAIL: each opens by the
// hook, sits on top, closes with Escape and leaks no keys; one purse for camp and forge; a match runs on afterwards.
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
  const load = async (faction) => {
    await page.goto(`http://127.0.0.1:${server.address().port}/`)
    await page.evaluate((f) => localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } })), faction)
    await page.reload()
    await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  }
  const shot = async (n) => { if (env.OUT) { fs.mkdirSync(env.OUT, { recursive: true }); await page.screenshot({ path: path.join(env.OUT, `${n}${phone ? '-phone' : ''}.jpg`), type: 'jpeg', quality: 85 }) } }
  const open = (p) => page.evaluate((x) => window.__bastions.openBase(x), p)
  const info = () => page.evaluate(() => window.__bastions.baseInfo())
  const click = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel)
  const hubPick = () => page.evaluate(() => document.querySelector('.ebhub-mode[aria-checked="true"]')?.dataset.mode)
  const saved = () => page.evaluate(() => localStorage.getItem('elemental-bases-save-v1'))

  await load('flame')
  const was = await hubPick()
  const save = await saved()
  const roots = { army: '.ebtr-root', blacksmith: '.ebbs-root', arena: '.ebag-root', 'war-gate': '.ebwg-root' }
  for (const [id, root] of Object.entries(roots)) {
    say(`${id} opens`, (await open(id)) && (await info()).building === id)
    say(`${id} is on top and fits`, await page.evaluate((r) => {
      const e = document.querySelector(r)
      return !!document.elementFromPoint(innerWidth / 2, innerHeight / 2).closest(r) && e.scrollWidth <= innerWidth
    }, root))
    say(`${id}: no second screen over it`, !(await open(id === 'army' ? 'arena' : 'army')) && (await info()).building === id)
    await shot(id)
    // (3 picks an arena door, but must never reach the menu underneath)
    await page.keyboard.press('3')
    await page.keyboard.press('Escape')
    say(`${id} closes with Escape, the menu's pick kept`, (await info()).building === null && (await hubPick()) === was)
  }
  say('the marketplace has no screen yet', !(await open('marketplace')))

  await open('training-ground')
  await click('.ebtr-train')
  let s = (await info()).state
  say('a soldier is ordered and paid for', s.camps.flame?.queue.length === 1 && s.resources.gold === 210, JSON.stringify(s.resources))
  await page.keyboard.press('Escape')
  await open('workshop')
  say('the Blacksmith has the same purse', (await page.evaluate(() => document.querySelector('.ebbs-purse').textContent)).includes('210 gold'))
  await click('.ebbs-forge')
  s = (await info()).state
  say('a piece is forged from it', Object.keys(s.items).length === 1 && s.resources.gold < 210, JSON.stringify(s.resources))
  await page.keyboard.press('Escape')
  await open('arena')
  await click('.ebag-enter')
  say('the Arena lets go with no match to start', (await info()).building === null && (await open('arena')))
  await page.keyboard.press('Escape')
  await open('war-gate')
  await click('.ebwg-defend .ebwg-go')
  say('the War Gate closes on a choice', (await info()).building === null)
  say('the save is untouched', (await saved()) === save)

  // over a running match the world holds still, and goes on after
  await page.evaluate(() => window.__bastions.menuMode('trial2'))
  await click('.ebq-start')
  await page.waitForFunction(() => ['intro', 'play'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.skipIntro())
  const time = () => page.evaluate(() => window.__bastions.botInfo().matchTime)
  await page.waitForFunction(() => window.__bastions.botInfo().matchTime > 0, null, { polling: 100 })
  say('a Trial 2 match runs with its bending', await page.evaluate(() => !!window.__bastions.trial2Info()))
  say('a screen opens over it', await open('army'))
  const t0 = await time()
  await page.waitForTimeout(2000)
  say('the match holds still under it', (await time()) === t0, `${t0}`)
  await shot('match')
  await page.keyboard.press('Escape')
  await page.evaluate(() => { if (document.body.classList.contains('ebf-paused')) window.__bastions.pause(false) })
  await page.waitForFunction((t) => window.__bastions.botInfo().matchTime > t, t0, { polling: 100, timeout: 20000 }).catch(() => {})
  say('and goes on after', (await info()).building === null && (await time()) > t0, `${await time()}`)
  say('no page errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
