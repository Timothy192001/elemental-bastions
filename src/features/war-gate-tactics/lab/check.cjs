// The War Gate's tactics in the built game (`npm run build` first): PASS / FAIL.
// env: SIZE=844x390 (or any other), NOTCH=1 (a phone's safe areas), FACTION (flame), OUT=<folder> for pictures, ROOT (dist),
//      PART=card | raid | siege (all), TACTIC=charge | hold | flank for the siege (flank), SIDE=attack | defend (attack)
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
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: touch, hasTouch: touch, deviceScaleFactor: env.OUT ? 2 : 1 })
  const page = await ctx.newPage()
  page.setDefaultTimeout(90000)
  const errors = []
  // (three.js, when a raid is left while its shaders are still being compiled: so without this feature too)
  page.on('pageerror', (e) => { if (!/reading 'isReady'/.test(e.message)) errors.push(e.message) })
  page.on('console', (m) => { if (/war-gate-tactics|feature/.test(m.text()) && m.type() !== 'log') errors.push(m.text().slice(0, 300)) })
  if (env.NOTCH) {
    const insets = width > height ? { left: 47, right: 47, bottom: 21 } : { top: 47, bottom: 34 }
    await (await ctx.newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets })
  }
  await page.addInitScript((f) => {
    if (localStorage.getItem('eb_tutorial_seen')) return
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-onboarding-v1', JSON.stringify({ version: 1, over: true, done: ['siege'] }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('elemental-bases-progress-v1', JSON.stringify({ version: 1, wallet: { gold: 420, essence: 80, shards: 0 }, levels: {},
      rosters: { [f]: { capacity: 30, troops: { vanguard: { 1: 8 }, shieldbearer: { 1: 6 }, ranged: { 1: 6 } }, fallen: {} } }, at: Date.now() }))
  }, faction)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate((f) => { window.__bastions.openCity(f, { quality: 'low' }) }, faction)
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.cityHold(true))
  const press = (q) => (touch ? page.tap(q) : page.click(q))
  const settle = (ms = 300) => page.waitForTimeout(ms)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${width}x${height}${env.NOTCH ? '-notch' : ''}-${n}.png`) })
  }
  const visible = (q) => page.locator(`${q}:visible`).count()
  const at = await page.evaluate(() => window.__bastions.cityPoints().find((p) => p[0] === 'War Gate'))
  const openGate = async () => {
    await page.evaluate(([, x, z]) => { window.__bastions.cityWarp(x, z - 1.2, 0); window.__bastions.cityHold(true); window.__bastions.cityRun(0.3, true) }, at)
    await page.waitForSelector('.ebwk-prompt:visible')
    await press('.ebwk-prompt')
    await page.waitForSelector('.ebga-gate')
    await settle()
  }
  const card = async (way) => {
    await openGate()
    await press(`.ebga-way[data-go="${way}"]`)
    await page.waitForSelector('.ebtk')
    await settle()
  }
  /** every button on the page, big enough, on top, its words inside it, clear of the others */
  const lies = () => page.evaluate(() => {
    const out = []
    const all = [...document.querySelectorAll('.ebtk button')]
    if (all.length !== 4) out.push(`${all.length} buttons`)
    for (const b of all) {
      const r = b.getBoundingClientRect()
      const n = b.textContent.slice(0, 16)
      if (r.width < 44 || r.height < 44) out.push(`small ${n}`)
      if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) out.push(`off the page ${n}`)
      if (!b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) out.push(`covered ${n}`)
      if (b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1) out.push(`text runs out ${n}`)
      for (const o of all) { const q = o.getBoundingClientRect(); if (o !== b && r.left < q.right && q.left < r.right && r.top < q.bottom && q.top < r.bottom) out.push(`${n} on ${o.textContent.slice(0, 16)}`) }
    }
    return out.join('; ')
  })
  const only = (p) => !env.PART || env.PART === p

  if (only('card')) {
    say('nothing of it on the walk', !await page.$('.ebtk'))
    await openGate()
    say('the popup counts three waves', /Three waves/.test(await page.innerText('.ebga-gate')), await page.innerText('.ebga-gate'))
    await page.keyboard.press('Escape')
    for (const way of ['defend', 'attack']) {
      await card(way)
      const l = await lies()
      say(`${way}: three tactics and Back, all of it in reach`, !l, l)
      say(`${way}: they are named`, /All-Out Charge[^]*Hold the Line[^]*Flank Assault/.test(await page.innerText('.ebtk')))
      await shot(`card-${way}`)
      if (way === 'defend') await press('.ebtk-back')
      else await page.keyboard.press('Escape')
      say(`${way}: back, and no battle has begun`, !await page.$('.ebtk') && await page.evaluate(() => !window.__bastions.cityRaid() && !window.__bastions.siegeInfo()))
    }
    if (await visible('.ebwg-cancel')) await press('.ebwg-cancel')
    await settle(600)
    await page.evaluate(() => { window.__bastions.cityWarp(0, 10, 0); window.__bastions.cityHold(true) })
    const walked = await page.evaluate(async () => {
      const b = window.__bastions
      const a = b.cityInfo().at
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'w', bubbles: true }))
      b.cityRun(1, false)
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW', key: 'w', bubbles: true }))
      const c = b.cityInfo().at
      return Math.hypot(c.x - a.x, c.z - a.z) 
    })
    await shot('walk')
    say('the hero walks again', walked > 1, `${walked} ${JSON.stringify(await page.evaluate(() => [document.body.dataset.state, document.activeElement?.className, [...document.querySelectorAll('[role=dialog]')].filter((e) => e.checkVisibility()).map((e) => e.className)]))}`)
  }

  if (only('raid')) {
    await card('defend')
    await press('.ebtk-way[data-tactic="flank"]')
    await page.waitForFunction(() => window.__bastions.cityRaid() && !document.querySelector('.ebct-manning'), null, { polling: 100 })
    await settle(600)
    const raid = () => page.evaluate(() => {
      const d = window.__bastions.cityRaid()
      const { minX, maxX } = d.walls.space.plan.gate
      return { ...d.report(), order: d.walls.order, out: d.walls.garrison.living.filter((s) => s.z > d.walls.space.plan.gate.maxZ + 8 && (s.x < minX || s.x > maxX)).length, guns: d.walls.cannons.list.filter((c) => typeof c.gunner === 'number').length }
    })
    await page.evaluate(() => window.__bastions.cityHold(true))
    let r = await raid()
    say('the raid has three waves', r.waves === 3, JSON.stringify(r))
    say('Flank Assault: the garrison has that order', r.order === 'focus-breachers', r.order)
    say('no scouts to ask for another', !await visible('.ebwp-root,.ebwp'))
    // (its own frames give the tactic its looks)
    for (let i = 0; i < 24; i++) { await page.evaluate(() => window.__bastions.cityRun(0.5, false)); await settle(40) }
    r = await raid()
    say('two ambushes beside the road, staffs at the cannons', r.out >= 6 && r.guns >= 2, JSON.stringify(r))
    if (env.OUT) { await page.evaluate(() => { window.__bastions.cityView([0, 34, 20], [0, 0, 66]); window.__bastions.cityRun(0.05, true) }); await shot('raid-flank'); await page.evaluate(() => window.__bastions.cityView(null)) }
    // the end card
    const before = await page.evaluate(() => window.__bastions.baseInfo().profile.stone)
    await page.evaluate(() => { window.__bastions.cityRaid().raid.lose(); window.__bastions.cityRun(0.2, true) })
    await page.waitForSelector('.ebtk-stone', { timeout: 8000 }).catch(() => {})
    const line = await page.locator('.ebtk-stone').textContent({ timeout: 500 }).catch(() => 'none')
    const after = await page.evaluate(() => window.__bastions.baseInfo().profile.stone)
    say('its end card tells the Stone that went to the base', (after - before > 0) === (line !== 'none') && (after === before || line.includes(`+${after - before} Stone`)), `${line} ${before} ${after}`)
    // held, with the tactic kept
    await settle(600)
    await page.waitForSelector('.ebvs-end [data-end=again]:visible')
    // (the card takes no tap in its first moments, and here a frame may last as long)
    const mustering = () => page.evaluate(() => window.__bastions.cityRaid()?.raid.phase === 'muster')
    for (let i = 0; i < 6 && !await mustering(); i++) {
      await settle(900)
      await press('.ebvs-end [data-end=again]').catch(() => {})
      await settle(900)
    }
    await page.evaluate(() => { window.__bastions.cityHold(true); window.__bastions.cityRun(0.2, false) })
    r = await raid()
    say('Replay: the same tactic, no question', r.order === 'focus-breachers' && r.phase === 'muster' && !await page.$('.ebtk'), JSON.stringify(r))
    await page.evaluate(() => { const { raid } = window.__bastions.cityRaid(); raid.enter('held'); window.__bastions.cityRun(0.2, true) })
    await page.waitForSelector('.ebtk-stone', { timeout: 8000 }).catch(() => {})
    say('held: Victory, and more Stone', /^Victory: \+\d+ Stone/.test(await page.locator('.ebtk-stone').textContent({ timeout: 500 }).catch(() => 'none')))
    // (a hero may cheer before the card shows)
    await page.evaluate(() => { for (let i = 0; i < 40; i++) window.__bastions.cityRun(0.1, false) })
    await page.waitForFunction(() => { const e = document.querySelector('.ebvs-end'); return e && getComputedStyle(e).opacity === '1' }, null, { polling: 200, timeout: 5000 }).catch(() => {})
    await settle(500)
    say('the card shows', await page.evaluate(() => getComputedStyle(document.querySelector('.ebcw-end')).opacity === '1'))
    const over = await page.evaluate(() => [...document.querySelectorAll('.ebcw-end button:not([hidden])')].filter((b) => { const r = b.getBoundingClientRect(); return r.bottom > innerHeight || r.right > innerWidth }).length)
    say('its buttons are still on the page', !over)
    await shot('raid-held')
    await press('[data-end=leave]')
    await settle()
  }

  if (only('siege')) {
    const side = env.SIDE || 'attack'
    const tactic = env.TACTIC || 'flank'
    if (side === 'attack') await card('attack')
    else {
      await openGate()
      await press('.ebga-all')
      await page.waitForSelector('.ebwg-root:visible')
      await press('.ebwg-defend .ebwg-go')
      await page.waitForSelector('.ebtk')
      await settle()
    }
    await press(`.ebtk-way[data-tactic="${tactic}"]`)
    await page.waitForFunction(() => window.__bastions.stage4Info().queue !== 'closed', null, { polling: 200 })
    say('the search begins', true)
    for (let i = 0; i < 25 && !(await page.evaluate(() => window.__bastions.siegeInfo())); i++) {
      await settle(1000)
      await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.getClientRects().length && /^(fight an AI|attack|defend|siege|hold) ?.*now/i.test(b.textContent.trim()))?.click())
    }
    await page.waitForFunction(() => window.__bastions.siegeInfo() && document.getElementById('boot').hidden, null, { polling: 300, timeout: 200000 })
    const info = () => page.evaluate(() => window.__bastions.siegeInfo())
    const mine = side === 'attack' ? 'attack' : 'defend'
    let i = await info()
    const xs = i.squads.filter((s) => s.side === mine).map((s) => s.x)
    say('the opening formation stands', tactic !== 'flank' || side !== 'attack' || (Math.min(...xs) < -15 && Math.max(...xs) > 15), xs.join())
    await page.waitForFunction(() => { window.__bastions.siegeSkip(); return window.__bastions.snapshot().state === 'play' }, null, { polling: 100, timeout: 200000 })
    await page.evaluate(() => window.__bastions.advanceSim(1))
    const words = () => page.evaluate(() => [...document.querySelectorAll('.ebtk-word')].map((e) => { for (const a of e.getAnimations()) { a.currentTime = 700; a.pause() } return e.textContent }).join())
    /** the word stands on nothing the player reads or presses (then it may go on) */
    const clear = async (n) => {
      await shot(n)
      const on = await page.evaluate(() => {
        const word = document.querySelector('.ebtk-word')
        if (!word) return 'no word'
        const r = document.createRange()
        r.selectNodeContents(word)
        const a = r.getBoundingClientRect()
        const out = a.left < 0 || a.right > innerWidth ? ['off the page'] : []
        for (const e of document.querySelectorAll('button,#vitals,.ebsg-map,.ebsg-status,.ebsg-say')) {
          const b = e.getBoundingClientRect()
          if (e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && b.width && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) out.push(e.className || e.id)
        }
        for (const x of word.getAnimations()) x.play()
        return out.join()
      })
      say(`${n}: the word covers nothing`, !on, on)
    }
    let w = await words()
    say('wave 1 is told', /Wave 1 of 3/.test(w), w)
    await clear('siege-wave-1')
    await page.evaluate(() => window.__bastions.advanceSim(12))
    i = await info()
    say('the squads move by themselves', i.squads.filter((s) => s.side === 'attack').some((s) => s.task && s.task !== 'hold'), JSON.stringify(i.squads.slice(0, 4)))
    for (let k = 0; k < 40 && !(await info())?.result && (await info())?.phase === 'stage1_outer_siege'; k++) await page.evaluate(() => window.__bastions.advanceSim(6))
    await page.evaluate(() => window.__bastions.advanceSim(5))
    i = await info()
    if (i?.phase === 'stage2_inner_citadel') { w = await words(); say('wave 2 is told', /Wave [23] of 3/.test(w), w); await clear('siege-wave-2') }
    for (let k = 0; k < 60 && await page.evaluate(() => window.__bastions.snapshot().state === 'play'); k++) await page.evaluate(() => window.__bastions.advanceSim(2))
    w = await words()
    say('the end is one word', /Victory|Defeat/.test(w), w)
    await clear('siege-end')
    await page.waitForFunction(() => !document.getElementById('end').hidden, null, { polling: 200, timeout: 60000 })
    const line = await page.locator('#ebst-end').textContent()
    // (a base laid waste brings none)
    const { stone } = await page.evaluate(() => window.__bastions.baseInfo().profile)
    say('the end screen names the Stone', stone > 0 ? line.includes(`+${stone} stone`) : !/stone/.test(line), `${stone}: ${line}`)
    await settle(3200)
    say('the word is gone by itself', !await page.$('.ebtk-word'))
    await shot('siege-page')
  }
  say('no errors', !errors.length, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
