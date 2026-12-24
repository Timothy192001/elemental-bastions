// The command bar in the built game (`npm run build` first): PASS / FAIL. Nothing of it lies on anything else of the raid's
// page, by the wall, at a cannon and out in the field, with the drawer shut and open; every order can be tapped; keys.
// env: SIZE=844x390 (or any other), NOTCH=1 (a phone's safe areas), FACTION (tide), OUT=<folder> for pictures, ROOT (dist)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const touch = Math.min(width, height) < 700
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
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)) })
  if (env.NOTCH) {
    const insets = width > height ? { left: 47, right: 47, bottom: 21 } : { top: 47, bottom: 34 }
    await (await ctx.newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets })
  }
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, env.FACTION || 'tide')
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate((f) => { window.__bastions.openCity(f, { quality: 'low' }) }, env.FACTION || 'tide')
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  say('no bar on the walk', !await page.$('.ebtc'))
  await page.evaluate(() => window.__bastions.cityDefend(true))
  await page.waitForSelector('.ebtc-open')
  // (the other features' rows come in with the raid)
  await page.waitForFunction(() => document.querySelector('.ebsx-row button:not([hidden])') && document.querySelector('.ebus-gauge'), null, { polling: 200 }).catch(() => say('the raid has its other buttons', false))
  await page.evaluate(() => window.__bastions.cityHold(true))
  const run = (s) => page.evaluate((s) => window.__bastions.cityRun(s, true), s)
  const info = () => page.evaluate(() => window.__bastions.cityInfo().defense)
  const settle = () => page.waitForTimeout(350)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${width}x${height}${env.NOTCH ? '-notch' : ''}-${n}.png`) })
  }
  const lies = () => page.evaluate(() => {
    const seen = (e) => { const r = e.getBoundingClientRect(); return e.getClientRects().length && r.width > 1 && r.height > 1 && getComputedStyle(e).visibility !== 'hidden' }
    const box = (e) => e.getBoundingClientRect()
    const cut = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5
    const name = (e) => `${e.className || e.tagName} "${e.textContent.trim().slice(0, 18)}"`
    const mine = [...document.querySelectorAll('.ebtc button')].filter(seen)
    const rest = [...document.querySelectorAll('.ebct-root button, .ebcw-state, .ebcw-note, .ebwd-name, .ebwd-flag, .ebwd-say, .ebsx-say, .ebus-root *, .ebus-gauge *, .ebsb-root, .ebs-settings-button')].filter((e) => seen(e) && !e.closest('.ebtc'))
    const out = mine.length ? [] : ['nothing there']
    for (const m of mine) {
      const r = box(m)
      if (r.width < 44 || r.height < 44) out.push(`small ${name(m)} ${r.width}x${r.height}`)
      if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) out.push(`off the page ${name(m)}`)
      if (!m.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) out.push(`covered ${name(m)}`)
      for (const t of m.querySelectorAll('.ebtc-name, .ebtc-state, .ebtc-standing, .ebtc-flags')) {
        const q = box(t)
        if (q.width && (q.right > r.right + 0.5 || q.bottom > r.bottom + 0.5 || t.scrollWidth > r.width)) out.push(`text runs out: ${name(t)}`)
      }
      for (const o of rest) if (cut(r, box(o))) out.push(`${name(m)} on ${name(o)}`)
      for (const o of mine) if (o !== m && cut(r, box(o))) out.push(`${name(m)} on ${name(o)}`)
    }
    for (const b of document.querySelectorAll('.ebwd-flag, .ebwd-say')) for (const o of document.querySelectorAll('.ebct-top button, .ebcw-state')) if (seen(b) && seen(o) && cut(box(b), box(o))) out.push(`${name(b)} on ${name(o)}`)
    return [...new Set(out)].join('; ')
  })
  const both = async (where) => {
    await settle()
    let l = await lies()
    say(`${where}, shut: on nothing`, !l, l)
    await shot(`${where}-shut`)
    if (touch) await page.tap('.ebtc-open')
    else await page.click('.ebtc-open')
    await settle()
    l = await lies()
    say(`${where}, open: on nothing`, !l && await page.locator('.ebtc-pill:visible').count() === 5, l)
    await shot(`${where}-open`)
    await page.keyboard.press('Escape')
    say(`${where}: Escape shuts it and stays on the walls`, await page.locator('.ebtc-pill:visible').count() === 0 && !!await info())
  }
  say('one Orders button', !await page.isVisible('.ebwd-open'))
  await both('wall')
  await page.evaluate(() => { window.__bastions.cityWarp(12, 43.4, 0, 7); window.__bastions.cityRun(0.2, true) })
  await both('cannon')
  await page.keyboard.press('KeyE')
  await run(1)
  await both('gunner')
  await page.keyboard.press('KeyE')
  // the state card at its tallest, and the champion's bar: out in the field in the last wave
  await page.evaluate(() => { const d = window.__bastions.cityRaid(); d.raid.wave = 4; d.raid.phase = 'rest'; d.raid.left = 9; d.health = 60; window.__bastions.cityWarp(4, 56, 0, 0); window.__bastions.cityRun(0.2, true) })
  await page.waitForFunction(() => [...document.querySelectorAll('.ebsx-row button')].filter((b) => !b.hidden).length === 4, null, { polling: 100, timeout: 8000 }).catch(() => say('its row is full in the field', false))
  await both('field')
  for (const o of ['man-cannons', 'lockdown-gate', 'forward-sally', 'focus-breachers', 'hold-ramparts']) {
    await page[touch ? 'tap' : 'click']('.ebtc-open')
    await page[touch ? 'tap' : 'click'](`.ebtc-pill[data-order="${o}"]`)
    say(`${o} by hand`, (await info()).order === o && await page.locator('.ebtc-pill:visible').count() === 0)
  }
  await page.keyboard.press('Digit2')
  await settle()
  say('a cooling order is refused, and the drawer says how long', (await info()).order === 'hold-ramparts' && /\d s/.test(await page.innerText('.ebtc-pill[data-order="man-cannons"]')))
  await shot('cooling')
  await page.keyboard.press('KeyQ')
  say('Q shuts it', await page.locator('.ebtc-pill:visible').count() === 0)
  // press, slide, let go
  if (!touch) {
    await run(14)
    await page.waitForTimeout(100)
    await page.hover('.ebtc-open')
    await page.mouse.down()
    await page.hover('.ebtc-pill[data-order="lockdown-gate"]', { force: true })
    await page.mouse.up()
    say('a slide gives one too', (await info()).order === 'lockdown-gate', (await info()).order)
  }
  await page.evaluate(() => { const d = window.__bastions.cityRaid(); d.city.hitWall('war-gate', 1e6); window.__bastions.cityRun(0.3, true) })
  await settle()
  say('gone when the raid is over', !await page.isVisible('.ebtc-open') && await page.isVisible('.ebcw-end'))
  await page.click('.ebcw-end [data-end="again"]')
  await run(0.2)
  await page.waitForFunction(() => document.querySelector('.ebtc-open')?.getClientRects().length, null, { polling: 100 })
  say('and there is one again', await page.locator('.ebtc').count() === 1 && (await info()).phase === 'muster')
  await page.keyboard.press('Escape')
  await settle()
  say('nothing left on the walk', !await page.$('.ebtc') && !await info())
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
