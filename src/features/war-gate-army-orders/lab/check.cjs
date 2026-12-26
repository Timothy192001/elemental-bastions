// The War Gate's popup and the army orders in the built game (`npm run build` first): PASS / FAIL.
// env: SIZE=844x390 (or any other), NOTCH=1 (a phone's safe areas), FACTION (flame), OUT=<folder> for pictures, ROOT (dist),
//      PART=gate | defend (both)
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
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${width}x${height}${env.NOTCH ? ' notch' : ''}`, what, ok ? '' : more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: touch, hasTouch: touch })
  const page = await ctx.newPage()
  page.setDefaultTimeout(40000)
  const errors = []
  // (three.js, when a raid is left while its shaders are still being compiled: so without this feature too)
  page.on('pageerror', (e) => { if (!/reading 'isReady'/.test(e.message)) errors.push(e.message) })
  page.on('console', (m) => { if (m.type() === 'error' || /war-gate-army/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  if (env.NOTCH) {
    const insets = width > height ? { left: 47, right: 47, bottom: 21 } : { top: 47, bottom: 34 }
    await (await ctx.newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets })
  }
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    // a player who has soldiers to attack with
    localStorage.setItem('elemental-bases-progress-v1', JSON.stringify({ version: 1, wallet: { gold: 420, essence: 80, shards: 0 }, levels: {},
      rosters: { [f]: { capacity: 30, troops: { vanguard: { 1: 4 }, ranged: { 1: 3 } }, fallen: {} } }, at: Date.now() }))
  }, faction)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  const enter = async () => {
    await page.evaluate((f) => { window.__bastions.openCity(f, { quality: 'low' }) }, faction)
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await page.evaluate(() => window.__bastions.cityHold(true))
  }
  const press = (q) => (touch ? page.tap(q) : page.click(q))
  const run = (s, draw = true) => page.evaluate(([s, d]) => window.__bastions.cityRun(s, d), [s, draw])
  const info = () => page.evaluate(() => window.__bastions.cityInfo())
  const settle = (ms = 300) => page.waitForTimeout(ms)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${width}x${height}${env.NOTCH ? '-notch' : ''}-${n}.png`) })
  }
  /** `of`: what is ours; every other piece of the page has to be clear of it. */
  const lies = (of) => page.evaluate((of) => {
    const seen = (e) => { const r = e.getBoundingClientRect(); return e.getClientRects().length && r.width > 1 && r.height > 1 && getComputedStyle(e).visibility !== 'hidden' }
    const box = (e) => e.getBoundingClientRect()
    const cut = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5
    const name = (e) => `${e.className || e.tagName} "${e.textContent.trim().slice(0, 18)}"`
    const mine = [...document.querySelectorAll(of)].filter(seen)
    const rest = of.includes('gate') ? [] : [...document.querySelectorAll('.ebct-root button, .ebcw-state, .ebcw-note, .ebwd-name, .ebwd-flag, .ebwd-say, .ebsx-say, .ebus-root *, .ebus-gauge *, .ebsb-root')].filter((e) => seen(e) && !e.closest('.ebga'))
    const out = mine.length ? [] : ['nothing there']
    for (const m of mine) {
      const r = box(m)
      if (r.width < 44 || r.height < 44) out.push(`small ${name(m)} ${r.width.toFixed()}x${r.height.toFixed()}`)
      if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) out.push(`off the page ${name(m)}`)
      if (!m.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) out.push(`covered ${name(m)}`)
      if (m.scrollWidth > m.clientWidth + 1 || m.scrollHeight > m.clientHeight + 1) out.push(`text runs out: ${name(m)}`)
      for (const o of rest) if (cut(r, box(o))) out.push(`${name(m)} on ${name(o)}`)
      for (const o of mine) if (o !== m && cut(r, box(o))) out.push(`${name(m)} on ${name(o)}`)
    }
    return [...new Set(out)].join('; ')
  }, of)
  const clear = async (what, of) => { const l = await lies(of); say(what, !l, l) }
  const visible = (q) => page.locator(`${q}:visible`).count()

  await enter()
  if (env.PART !== 'defend') {
    say('nothing of it on the walk', !await page.$('.ebga, .ebga-gate'))
    const buttons = await visible('.ebct-root button')
    const at = await page.evaluate(() => window.__bastions.cityPoints().find((p) => p[0] === 'War Gate'))
    const toGate = async () => {
      await page.evaluate(([, x, z]) => { window.__bastions.cityWarp(x, z - 1.2, 0); window.__bastions.cityHold(true); window.__bastions.cityRun(0.3, true) }, at)
      await page.waitForSelector('.ebwk-prompt:visible')
    }
    const openGate = async () => { await toGate(); await press('.ebwk-prompt') ; await page.waitForSelector('.ebga-gate') ; await settle() }
    await toGate()
    say('the gate says War Gate', await page.innerText('.ebwk-prompt') === 'War Gate')
    await settle(700)
    await shot('gate-prompt')
    await press('.ebwk-prompt')
    await page.waitForSelector('.ebga-gate')
    await settle()
    await clear('popup: all of it on the page', '.ebga-gate button')
    say('popup: Attack and Defend', /Attack/.test(await page.innerText('.ebga-gate')) && /Defend/.test(await page.innerText('.ebga-gate')))
    say('it lies under no full screen', !await visible('.ebwg-root'))
    await shot('gate-popup')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Escape')
    say('Escape: back on the walk', !await page.$('.ebga-gate') && !!await info())
    await openGate()
    await press('.ebga-all')
    say('all siege options: the full screen', await visible('.ebwg-root') === 1 && !await page.$('.ebga-gate'))
    await press('.ebwg-cancel')
    await page.evaluate(() => { window.__bastions.cityWarp(0, 20, 0); window.__bastions.cityHold(true); window.__bastions.cityRun(0.3, true) })
    await settle(700)
    say('no button more than before, away from the gate', await visible('.ebct-root button') <= buttons, `${await visible('.ebct-root button')} / ${buttons}`)
    // (war-gate-tactics asks how, before either)
    const tactic = async () => { if (await page.waitForSelector('.ebtk-way', { timeout: 5000 }).catch(() => null)) await press('.ebtk-way') }
    // Defend
    await openGate()
    await press('.ebga-way[data-go="defend"]')
    await tactic()
    await page.waitForFunction(() => window.__bastions.cityRaid(), null, { polling: 100 })
    say('Defend: up on the walls', !!(await info()).defense)
    await page.evaluate(() => window.__bastions.cityDefend(false))
    // Attack: a new player's practice siege, or the search
    await openGate()
    await press('.ebga-way[data-go="attack"]')
    await tactic()
    await settle(1500)
    const went = await page.evaluate(() => {
      const seen = (q) => { const e = document.querySelector(q); return !!e && e.getClientRects().length > 0 }
      return { gate: seen('.ebwg-root'), queue: seen('.ebmq-root') || seen('.ebqs-root'), practice: [...document.querySelectorAll('[class*="ebgd-"]')].some((e) => e.getClientRects().length && /practice|siege/i.test(e.textContent)), siege: !!window.__bastions.siegeInfo?.() }
    })
    say('Attack: on its way to a siege, past the full screen', !went.gate && (went.queue || went.practice || went.siege), JSON.stringify(went))
    await shot('attack')
  }

  if (env.PART !== 'gate') {
    if (!env.PART) {
      await page.reload()
      await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
      await enter()
    }
    await page.evaluate(() => { window.__bastions.cityHold(false); window.__bastions.cityDefend(true) })
    await page.waitForSelector('.ebga-pick', { state: 'attached' })
    // the scouts' report lies over it all at first
    await page.waitForFunction(() => { const b = [...document.querySelectorAll('button')].find((b) => /To the walls/.test(b.textContent)); b?.click(); return !!b }, null, { polling: 200, timeout: 15000 }).catch(() => undefined)
    await page.waitForFunction(() => document.querySelector('.ebsx-row button:not([hidden])') && document.querySelector('.ebtc-open'), null, { polling: 200, timeout: 20000 }).catch(() => say('the raid has its other buttons', false))
    await page.evaluate(() => window.__bastions.cityHold(true))
    await run(0.2)
    await settle(700)
    await clear('orders on the wall: on nothing', '.ebga button')
    await shot('wall')
    await press('[data-army="hold"]')
    say('the switch beats', await page.locator('.ebga-pick.ebga-beat').count() === 1)
    await run(0.3)
    await settle()
    say('Hold & Fire stands', await page.getAttribute('[data-army="hold"]', 'aria-pressed') === 'true' && (await info()).defense.order === 'man-cannons')
    say('the wall\'s banner says so', /Hold and Fire/.test(await page.textContent('.ebwd-flag')))
    await clear('with the player\'s cannon offered: on nothing', '.ebga button')
    say('a cannon is offered', await visible('.ebga-own') === 1)
    await shot('hold')
    await press('.ebga-own')
    await run(3)
    await settle()
    const d = (await info()).defense
    say('the hero serves a cannon', !!d.manning)
    say('and stands at it', await page.evaluate(() => { const r = window.__bastions.cityRaid(); const s = r.walls.gunnerSpot; const o = window.__bastions.cityInfo().defense.on; return Math.hypot(s.x - o.x, s.z - o.z) < 0.6 }), JSON.stringify(d.on))
    await clear('at the cannon: on nothing', '.ebga button')
    await page.evaluate(() => { const c = window.__bastions.cityRaid().walls.manning; c.load = 0 })
    await page.keyboard.press('Space')
    await run(0.06)
    await shot('cannon-fire')
    say('it fires', await page.evaluate(() => window.__bastions.cityRaid().walls.manning.load > 1))
    await page.keyboard.press('KeyE')
    await run(0.5, false)
    await page.keyboard.press('KeyH')
    await run(0.4)
    await settle()
    say('H: Charge', (await info()).defense.order === 'forward-sally' && await page.getAttribute('[data-army="charge"]', 'aria-pressed') === 'true')
    await shot('charge')
    for (let i = 0; i < 24; i++) { await run(0.4, false); await settle(30) }
    await page.evaluate(() => { window.__bastions.cityWarp(4, 52, 0, 0); window.__bastions.cityRun(0.2, true) })
    await settle(900)
    await clear('out in the field: on nothing', '.ebga button')
    say('men are out there', await page.evaluate(() => window.__bastions.cityRaid().walls.abroad > 8))
    await shot('field')
    await press('.ebtc-open')
    await settle(200)
    say('it gives way to the drawer of all orders', await visible('.ebga button') === 0)
    await page.keyboard.press('Escape')
    await settle(200)
    say('and comes back', await visible('.ebga-pick') === 1)
    await page.keyboard.press('Digit1')
    await run(0.2)
    // (a software renderer may take a second to its next frame)
    say('another order: neither half is lit', await page.waitForFunction(() => !document.querySelector('.ebga-pick [aria-pressed="true"]'), null, { polling: 100, timeout: 5000 }).then(() => true, () => false), JSON.stringify((await info()).defense.order))
    await page.evaluate(() => { const d = window.__bastions.cityRaid(); d.city.hitWall('war-gate', 1e6); window.__bastions.cityRun(0.3, true) })
    await settle()
    say('gone when the raid is over', await visible('.ebga button') === 0)
    await page.evaluate(() => window.__bastions.cityDefend(false))
    await settle(500)
    say('nothing left on the walk', !await page.$('.ebga'))
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
