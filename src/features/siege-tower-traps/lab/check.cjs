// The siege traps in the built game (`npm run build` first): PASS / FAIL. The button and the page lie on nothing and can
// be tapped, laying and taking up pays, the raid waits meanwhile, the traps go off in a wave, and nothing is left after.
// env: SIZE=844x390 (or any other), NOTCH=1 (a phone's safe areas), FACTION (flame), OUT=<folder> for pictures, ROOT (dist)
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
  page.setDefaultTimeout(60000)
  const errors = []
  // (three.js, when a raid is left while its shaders are still being compiled: so without this feature too)
  page.on('pageerror', (e) => { if (!/reading 'isReady'/.test(e.message)) errors.push(e.message) })
  page.on('console', (m) => { if (m.type() === 'error' || /siege-tower-traps/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  if (env.NOTCH) {
    const insets = width > height ? { left: 47, right: 47, bottom: 21 } : { top: 47, bottom: 34 }
    await (await ctx.newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets })
  }
  await page.addInitScript((f) => {
    if (localStorage.getItem('eb_tutorial_seen')) return
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('eb_progression_v1', JSON.stringify({ coins: 400 }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate((f) => { window.__bastions.openCity(f, { quality: 'low' }) }, faction)
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  say('no button on the walk', !await page.$('.ebtx-open'))
  await page.evaluate(() => window.__bastions.cityDefend(true))
  await page.waitForSelector('.ebtx-open', { state: 'attached' })
  // (the other features' rows come in with the raid)
  await page.waitForFunction(() => document.querySelector('.ebsx-row') && document.querySelector('.ebtc-open'), null, { polling: 200, timeout: 15000 }).catch(() => say('the raid has its other buttons', false))
  await page.evaluate(() => window.__bastions.cityHold(true))
  const press = (s) => page[touch ? 'tap' : 'click'](s)
  const settle = () => page.waitForTimeout(350)
  // the scouts' report first, if there is one
  if (await page.isVisible('.ebwp-go').catch(() => false)) await press('.ebwp-go')
  await settle()
  const run = (s) => page.evaluate((s) => window.__bastions.cityRun(s, true), s)
  const raid = () => page.evaluate(() => { const { raid } = window.__bastions.cityRaid(); return { phase: raid.phase, left: raid.left, time: raid.time, hp: raid.raiders.reduce((n, r) => n + r.hp, 0) } })
  const coins = () => page.evaluate(() => JSON.parse(localStorage.getItem('eb_progression_v1')).coins)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${width}x${height}${env.NOTCH ? '-notch' : ''}-${n}.png`) })
  }
  /** What is wrong with the buttons under `mine`, and what else of the page they lie on. */
  const lies = (mine) => page.evaluate((mine) => {
    const seen = (e) => { const r = e.getBoundingClientRect(); return e.getClientRects().length && r.width > 1 && r.height > 1 && getComputedStyle(e).visibility !== 'hidden' }
    const cut = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5
    const name = (e) => `${e.className || e.tagName} "${e.textContent.trim().slice(0, 18)}"`
    const box = (e) => e.getBoundingClientRect()
    const own = [...document.querySelectorAll(mine)].filter(seen)
    const rest = [...document.querySelectorAll('.ebct-root button, .ebcw-state, .ebcw-note, .ebwd-name, .ebwd-flag, .ebwd-say, .ebsx-say, .ebus-root *, .ebus-gauge *, .ebtx-coins, .ebtx h2')].filter((e) => seen(e) && !own.includes(e))
    const out = own.length ? [] : ['nothing there']
    for (const m of own) {
      m.scrollIntoView({ block: 'nearest' })
      const r = box(m)
      if (r.width < 43.5 || r.height < 43.5) out.push(`small ${name(m)} ${r.width}x${r.height}`)
      if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) out.push(`off the page ${name(m)}`)
      if (!m.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) out.push(`covered ${name(m)}`)
      if (m.scrollWidth > m.clientWidth + 1 || m.scrollHeight > m.clientHeight + 1) out.push(`text runs out: ${name(m)}`)
      for (const o of [...rest, ...own]) if (o !== m && !o.contains(m) && !m.contains(o) && cut(r, box(o))) out.push(`${name(m)} on ${name(o)}`)
    }
    // nor has it pushed the rows it is in onto anything
    const [tops, under] = [[...document.querySelectorAll('.ebct-top button')].filter(seen), [...document.querySelectorAll('.ebcw-state, .ebwd-flag, .ebwd-say, .ebsx-row button, .ebus-gauge, .ebtc button')].filter(seen)]
    for (const t of tops) if (t.scrollWidth > t.clientWidth + 1) out.push(`text runs out: ${name(t)} ${t.scrollWidth} of ${t.clientWidth}`)
    for (const t of tops) for (const u of under) if (!t.contains(u) && !u.contains(t) && cut(box(t), box(u))) out.push(`${name(t)} on ${name(u)}`)
    const page = document.querySelector('.ebtx:not([hidden])')
    if (page) {
      if (page.scrollWidth > page.clientWidth + 1) out.push('scrolls sideways')
      if (innerWidth > innerHeight && page.scrollHeight > page.clientHeight + 1) out.push(`scrolls: ${page.scrollHeight} of ${page.clientHeight}`)
      for (const e of page.querySelectorAll('h2, h3, p, .ebtx-coins')) if (e.scrollWidth > e.clientWidth + 1) out.push(`cut off: ${name(e)}`)
      page.scrollTop = 0
    }
    return [...new Set(out)].join('; ')
  }, mine)

  let l = await lies('.ebtx-open')
  say('the button lies on nothing', !l, l)
  await shot('button')
  await press('.ebtx-open')
  await settle()
  l = await lies('.ebtx button')
  say('the page lies on nothing', !l, l)
  await shot('page')
  const was = await raid()
  await run(3)
  const then = await raid()
  say('the raid waits', then.left === was.left && then.time === was.time, JSON.stringify([was, then]))
  for (const [pad, kind] of [['far-left', 'oil-trough'], ['far-right', 'snare-rune'], ['mid-left', 'spike-barricade'], ['mid-right', 'gust-vent']]) {
    await press(`.ebtx [data-pad="${pad}"]`)
    await press(`.ebtx [data-buy="${kind}"]`)
  }
  say('four laid and paid', await coins() === 180 && /4\/6/.test(await page.innerText('.ebtx-open').catch(() => '') || await page.textContent('.ebtx-open')), String(await coins()))
  await shot('laid')
  await press('.ebtx [data-pad="near-left"]')
  await press('.ebtx [data-buy="oil-trough"]')
  await press('.ebtx [data-sell]')
  say('taken up for half', await coins() === 150, String(await coins()))
  for (const pad of ['near-left', 'near-right']) {
    await press(`.ebtx [data-pad="${pad}"]`)
    await press('.ebtx [data-buy="oil-trough"]')
  }
  await press('.ebtx [data-sell]')
  await press('.ebtx [data-buy="snare-rune"]')
  await press('.ebtx [data-sell]')
  l = await lies('.ebtx button')
  say('what cannot be paid: lies on nothing either', !l, l)
  const left = await coins()
  await press('.ebtx [data-pad="near-right"]')
  await page.evaluate(() => { const b = document.querySelector('.ebtx [data-buy][aria-disabled]'); b?.click() })
  say('and is not sold', left === await coins() && left < 60 && /more Coins/.test(await page.innerText('.ebtx-say')), `${left} ${await page.innerText('.ebtx-say')}`)
  await shot('short')
  await page.keyboard.press('Escape')
  await settle()
  say('Escape shuts it and stays on the walls', !await page.isVisible('.ebtx') && !!await raid())
  await page.keyboard.press('KeyL')
  say('L opens it', await page.isVisible('.ebtx'))
  await page.keyboard.press('KeyN')
  say('no other key gets through', (await raid()).phase === was.phase)
  await page.keyboard.press('KeyL')
  l = await lies('.ebtx-open')
  say('shut again: lies on nothing', !l, l)
  // a wave over them
  await run(0.2)
  await page.waitForTimeout(1500)
  await run(0.2)
  const looks = () => page.evaluate(() => { const g = window.__bastions.cityRaid().group.getObjectByName('siege-tower-traps'); return { shown: g?.visible, parts: g?.children.filter((m) => m.visible).map((m) => m.count) } })
  const see = await looks()
  say('they are in the picture, at most eight parts', see.shown && see.parts.length <= 8 && see.parts.length > 5, JSON.stringify(see))
  await page.keyboard.press('KeyN')
  await run(0.2)
  say('no laying in a wave', (await raid()).phase === 'wave' && await page.isDisabled('.ebtx-open'))
  await page.keyboard.press('KeyL')
  say('nor by key', !await page.isVisible('.ebtx'))
  // (what the traps deal goes through the raid's own `hurt`)
  await page.evaluate(() => { const { raid } = window.__bastions.cityRaid(); const { hurt } = raid; window.dealt = 0; raid.hurt = function (id, b) { if (/siege-tower-traps|works/.test(new Error().stack) && b.damage) window.dealt++; return hurt.call(raid, id, b) } })
  let sheet = 0
  for (let i = 0; i < 40 && !sheet; i++) {
    await run(0.5)
    sheet = await page.evaluate(() => {
      const m = window.__bastions.cityRaid().group.getObjectByName('siege-tower-traps').children.find((c) => c.material.name === 'siege-traps-sheet')
      const a = m.geometry.attributes.aLook
      return Math.max(...Array.from({ length: m.count }, (_, i) => a.getY(i)))
    })
  }
  say('one goes off in the wave', sheet > 0)
  await shot('wave')
  await run(1)
  say('and it is felt', await page.evaluate(() => window.dealt) > 0)
  await page.evaluate(() => { const d = window.__bastions.cityRaid(); d.city.hitWall('war-gate', 1e6); window.__bastions.cityRun(0.3, true) })
  await settle()
  say('no button when the raid is over', !await page.isVisible('.ebtx-open') && await page.isVisible('.ebcw-end'))
  await press('.ebcw-end [data-end="again"]')
  await run(0.2)
  await page.waitForFunction(() => /[45]\/6/.test(document.querySelector('.ebtx-open')?.textContent), null, { polling: 100, timeout: 10000 }).catch(() => say('they stand in the next raid', false))
  say('one button in the next raid', await page.locator('.ebtx-open').count() === 1)
  await page.evaluate(() => window.__bastions.cityDefend(false))
  await settle()
  say('nothing left on the walk', !await page.$('.ebtx-open, .ebtx, #ebtx-css, .ebtx-on'))
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
