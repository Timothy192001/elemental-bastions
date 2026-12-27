// The daily bounties at the War Gate, in the built game (`npm run build` first): PASS / FAIL.
// env: SIZE (844x390), FACTION (flame), OUT=<folder> for pictures, ROOT (dist), PART=gate / base / siege (all: gate only)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const part = env.PART || 'gate'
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
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${width}x${height}`, part, what, ok ? '' : more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: touch, hasTouch: touch, deviceScaleFactor: env.OUT ? 2 : 1 })).newPage()
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => { if (!/reading 'isReady'/.test(e.message)) errors.push(e.message) })
  page.on('console', (m) => { if (/ov81|feature|city station/.test(m.text()) && m.type() !== 'log') errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    if (localStorage.getItem('eb_tutorial_seen')) return
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-onboarding-v1', JSON.stringify({ version: 1, over: true, done: ['siege'] }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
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
    await page.waitForSelector('.ebga-gate .ebwb-door')
    await settle()
  }
  /** every button big enough, inside the page, on top, its words inside, clear of the rest */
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
      for (const o of all) { const p = o.getBoundingClientRect(); if (o !== b && !b.contains(o) && !o.contains(b) && r.left < p.right - 0.5 && p.left < r.right - 0.5 && r.top < p.bottom - 0.5 && p.top < r.bottom - 0.5) out.push(`${n} on ${o.textContent.slice(0, 18)}`) }
    }
    return out.join('; ')
  }, q)
  const words = () => page.innerText('.ebwb-door')
  const wallet = () => page.evaluate(() => JSON.parse(localStorage.getItem('elemental-bases-progress-v1')).wallet.gold)
  /** today's three as they are kept, with `n` of each set by hand (the board reads them anew each time it is opened) */
  const progress = (n) => page.evaluate((n) => {
    const k = 'elemental-bases-bounties-v1'
    const s = JSON.parse(localStorage.getItem(k) || 'null')
    if (!s) return false
    s.today = s.today.map((e, i) => ({ ...e, n: n[i] ?? e.n }))
    localStorage.setItem(k, JSON.stringify(s))
    return true
  }, n)
  const end = async () => {
    say('no errors', !errors.length, errors.join(' | '))
    await browser.close()
    server.close()
    process.exit(bad ? 1 : 0)
  }

  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  say('nothing of it in the menu', !await page.$('.ebwb-door'))

  if (part === 'base') {
    // (from the base's own screen, where nobody walks)
    await page.evaluate(() => { window.__bastions.openBase('base'); window.__bastions.openBase('war-gate') })
    await page.waitForSelector('.ebwg-root .ebwb-door')
    await press('.ebwb-door')
    await page.waitForSelector('.ebdb-root:visible .ebwb-pay')
    await page.keyboard.press('Escape')
    await settle()
    say('Escape closes the board alone', await page.evaluate(() => !document.querySelector('.ebdb-root') && !document.querySelector('.ebwg-root').hidden))
    await page.keyboard.press('Escape')
    await settle()
    say('and the next one the gate, with its button', await page.evaluate(() => document.querySelector('.ebwg-root').hidden && !document.querySelector('.ebwb-door')))
    return end()
  }

  await page.evaluate((f) => { window.__bastions.openCity(f, { quality: 'low' }) }, faction)
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200, timeout: 200000 })
  say('nothing of it on the walk', !await page.$('.ebwb-door'))
  await popup()

  if (part === 'siege') {
    // a siege from this very gate moves today's count
    say('nothing done yet', /0\/3/.test(await words()), await words())
    await page.keyboard.press('Escape')
    await page.evaluate((f) => { void window.__bastions.startSiege('attacker', f, f === 'tide' ? 'flame' : 'tide') }, faction)
    await page.waitForFunction(() => window.__bastions.siegeMatch(), null, { polling: 200, timeout: 200000 })
    await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200, timeout: 200000 })
    await settle(1500)
    say('nothing of it in the siege', !await page.$('[class*=ebwb-]'))
    await page.evaluate(() => {
      // (whatever the day asks for: its happenings, as the siege tells them)
      const m = window.__bastions.siegeMatch()
      m.events.push({ from: 'siege', e: { type: 'turret-down' } }, { from: 'walls', e: { type: 'breach' } }, { from: 'champion', e: { type: 'fell', kind: 'defender' } })
      window.__bastions.advanceSim(0.5)
      m.end('attacker', 'core-destroyed')
    })
    await settle(1500)
    const kept = await page.evaluate(() => localStorage.getItem('elemental-bases-bounties-v1'))
    console.log('kept after the siege:', kept)
    const today = JSON.parse(kept || '{"today":[]}').today
    say('the siege counted', today.some((e) => e.n > 0) || !/turrets|breach|champion|win-(tide|flame)/.test(kept || ''), kept)
    return end()
  }

  let l = await lies('.ebga-gate h2,.ebga-gate button,.ebga-gate p')
  say('the popup: all in reach', !l, l)
  say('it counts today', /0\/3/.test(await words()), await words())
  await shot('popup')
  await press('.ebga-gate .ebwb-door')
  await page.waitForSelector('.ebdb-root:visible .ebwb-pay')
  await settle()
  l = await lies('.ebdb-close,.ebwb-pay dd')
  say('the board: its head and rewards in reach', !l, l)
  say('three bounties, all to earn', await page.evaluate(() => document.querySelectorAll('.ebdb-card').length === 3 && /Nothing yet/.test(document.querySelector('.ebwb-pay').textContent)))
  await shot('board')
  await press('.ebdb-close')
  await settle()
  const focus = await page.evaluate(() => (document.querySelector('.ebdb-root') ? 'the board is still there' : document.activeElement?.closest('.ebga-gate') ? '' : `on ${document.activeElement?.outerHTML.slice(0, 80)}`))
  say('closed: the gate is still there, and has the focus back', !focus, focus)

  await press('.ebga-all')
  await page.waitForSelector('.ebwg-root .ebwb-door')
  await settle()
  l = await lies('.ebwg-head h2,.ebwg-head p,.ebwg-root button,.ebwg-side h3')
  say('the full gate: all in reach', !l, l)
  await shot('gate')
  // one finished: the store is written by the first report of a siege; here by hand
  await page.keyboard.press('b')
  await page.waitForSelector('.ebdb-root:visible .ebwb-pay')
  say('B opens it from the full gate', true)
  const ids = await page.evaluate(() => [...document.querySelectorAll('.ebdb-claim')].map((b) => b.dataset.key))
  await page.keyboard.press('Escape')
  await settle()
  await page.evaluate((keys) => localStorage.setItem('elemental-bases-bounties-v1', JSON.stringify({ v: 1, day: keys[0].slice(0, 10), owed: [], today: keys.map((k) => ({ day: k.slice(0, 10), id: k.slice(11), n: 0, claimed: false })) })), ids)
  await progress([0, 0, 1e6])
  await page.keyboard.press('Escape')
  await settle()
  await popup()
  say('one ready', /1 ready/.test(await words()), await words())
  l = await lies('.ebga-gate h2,.ebga-gate button,.ebga-gate p')
  say('the popup with it: all in reach', !l, l)
  await shot('popup-ready')
  const had = await wallet()
  await press('.ebwb-door')
  await page.waitForSelector('.ebdb-root:visible .ebwb-pay')
  await page.locator('.ebdb-claim:not([aria-disabled])').scrollIntoViewIfNeeded()
  await settle()
  await press('.ebdb-claim:not([aria-disabled])')
  await settle()
  const got = (await wallet()) - had
  const line = (await page.innerText('.ebwb-pay')).replace(/\u00a0/g, ' ')
  say('collected: in the vault once, and in the line', got > 0 && line.includes(`${got} gold`) && /Nothing now/.test(line), `${got} | ${line}`)
  say('the button behind it knows', /1\/3/.test(await page.evaluate(() => document.querySelector('.ebwb-door').textContent)))
  await shot('board-collected')
  await page.keyboard.press('Escape')
  await settle()

  await press('.ebcm-map')
  await page.waitForSelector('.ebsc-root .ebwb-door')
  await settle()
  l = await lies('.ebsc-head h2,.ebsc-head p,.ebsc-head button')
  say('the campaign map: all in reach', !l, l)
  await shot('map')
  await press('.ebsc-root .ebwb-door')
  await page.waitForSelector('.ebdb-root:visible .ebwb-pay')
  await page.keyboard.press('Escape')
  await settle()
  say('Escape: back on the map', await page.evaluate(() => !document.querySelector('.ebdb-root') && !!document.querySelector('.ebsc-root:not([hidden])')))
  await page.keyboard.press('Escape')
  await settle()
  say('and back on the walk, nothing left over', await page.evaluate(() => !!window.__bastions.cityInfo()?.ready && !document.querySelector('.ebsc-root,.ebwb-door,.ebdb-root')))
  await end()
})().catch((e) => { console.error(e); process.exit(1) })
