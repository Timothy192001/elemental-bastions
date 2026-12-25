// Siege tactics in the built game (`npm run build` first): PASS / FAIL.
// env: SIZE=844x390 (or any other), NOTCH=1 (a phone's safe areas), FACTION (flame), OUT=<folder> for pictures, ROOT (dist),
//      PART=defend | siege (both), LOST=1 (the raid is lost instead of held)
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
  page.setDefaultTimeout(120000)
  const errors = []
  // (three.js, when a raid is left while its shaders are still being compiled: so without this feature too)
  page.on('pageerror', (e) => { if (!/reading 'isReady'/.test(e.message)) errors.push(e.message) })
  page.on('console', (m) => { if (m.type() === 'error' || /siege-tactics/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  if (env.NOTCH) {
    const insets = width > height ? { left: 47, right: 47, bottom: 21 } : { top: 47, bottom: 34 }
    await (await ctx.newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets })
  }
  await page.addInitScript((f) => {
    if (localStorage.getItem('elemental-bases-save-v1')) return
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('elemental-bases-progress-v1', JSON.stringify({ version: 1, wallet: { gold: 420, essence: 80, shards: 0 }, levels: { 'outer-walls': 3 },
      rosters: { [f]: { capacity: 60, troops: { vanguard: { 1: 20 }, shieldbearer: { 1: 10 }, ranged: { 1: 16 }, breacher: { 1: 14 } }, fallen: {} } }, at: Date.now() }))
  }, faction)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  const booted = () => page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await booted()
  const press = (q) => (touch ? page.tap(q) : page.click(q))
  const run = (s, draw = true) => page.evaluate(([s, d]) => window.__bastions.cityRun(s, d), [s, draw])
  const info = () => page.evaluate(() => window.__bastions.cityInfo())
  const settle = (ms = 300) => page.waitForTimeout(ms)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${width}x${height}${env.NOTCH ? '-notch' : ''}-${n}.png`) })
  }
  /** A card with ours on it: on the page, nothing on it or running out of it, and every button on the page still pressed. */
  const lies = (card, ours, rest) => page.evaluate(([card, ours, rest]) => {
    const seen = (e) => { const r = e.getBoundingClientRect(); return e.getClientRects().length && r.width > 1 && r.height > 1 && getComputedStyle(e).visibility !== 'hidden' }
    const box = (e) => e.getBoundingClientRect()
    const cut = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5
    const name = (e) => `${e.className || e.tagName} "${e.textContent.trim().slice(0, 18)}"`
    const c = document.querySelector(card)
    if (!c || !seen(c)) return 'no card'
    const r = box(c)
    const out = []
    if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) out.push('off the page')
    const mine = [...document.querySelectorAll(ours)].filter(seen)
    if (!mine.length) out.push('nothing of ours there')
    for (const m of mine) {
      const b = box(m)
      if (b.left < r.left || b.right > r.right || b.bottom > r.bottom) out.push(`runs out of the card: ${name(m)}`)
      if (m.scrollWidth > m.clientWidth + 1) out.push(`too wide: ${name(m)}`)
    }
    for (const o of document.querySelectorAll(rest)) if (seen(o) && o.textContent.trim() && !c.contains(o) && !o.contains(c) && cut(r, box(o))) out.push(`card on ${name(o)}`)
    for (const b of c.querySelectorAll('button')) if (seen(b)) { const q = box(b); if (!b.contains(document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2))) out.push(`covered ${name(b)}`) }
    return [...new Set(out)].join('; ')
  }, [card, ours, rest])
  const clear = async (what, ...a) => { const l = await lies(...a); say(what, !l, l) }
  const wallet = () => page.evaluate(() => JSON.parse(localStorage.getItem('elemental-bases-progress-v1')).wallet)

  if (env.PART !== 'siege') {
    const REST = '.ebct-root button, .ebcw-note, .ebwd-name, .ebwd-flag, .ebwd-say, .ebsx-say, .ebus-root *, .ebsb-root'
    await page.evaluate((f) => { window.__bastions.openCity(f, { quality: 'low' }) }, faction)
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    const buttons = await page.locator('button').count()
    say('nothing of it on the walk', !await page.$('[class^="ebtf"]'))
    await page.evaluate(() => window.__bastions.cityDefend(true))
    await page.waitForSelector('.ebtf-waves', { state: 'attached' })
    await page.waitForFunction(() => { const b = [...document.querySelectorAll('button')].find((b) => /To the walls/.test(b.textContent)); b?.click(); return !!b }, null, { polling: 200, timeout: 15000 }).catch(() => undefined)
    await page.waitForFunction(() => document.querySelector('.ebsx-row button:not([hidden])') && document.querySelector('[data-army]'), null, { polling: 200, timeout: 20000 }).catch(() => say('the raid has its other buttons', false))
    await page.evaluate(() => window.__bastions.cityHold(true))
    await run(0.2)
    await settle(700)
    say('it brought no button', !await page.$('button[class*="ebtf"], [class*="ebtf"] button'), `${buttons}`)
    await clear('state card before the first wave', '.ebcw-state', '.ebtf-waves, .ebcw-state .ebcw-bar', REST)
    await shot('1-muster')
    // (at its tallest, with the hero hurt)
    await page.evaluate(() => { document.querySelectorAll('.ebcw-state .ebcw-bar').forEach((b) => { b.hidden = false; b.style.removeProperty('display') }) })
    await clear('state card at its tallest', '.ebcw-state', '.ebtf-waves, .ebcw-state .ebcw-bar', REST)
    await press('.ebcw-next')
    await run(3)
    await settle(600)
    await clear('state card in a wave', '.ebcw-state', '.ebtf-waves, .ebcw-state .ebcw-bar', REST)
    // both halves by thumb, and what each costs
    await press('[data-army="hold"]')
    for (let i = 0; i < 4; i++) await run(4, false)
    say('Hold & Fire: they are at their posts', await page.evaluate(() => { const g = window.__bastions.cityRaid().walls.garrison; return g.living.filter((s) => s.arrived).length >= g.living.length - 2 }))
    await run(0.1)
    await settle(300)
    await shot('2-hold')
    await page.evaluate(() => { const d = window.__bastions.cityRaid(); if (d.gate.portcullis.state === 'raised') d.portcullis() })
    await run(3, false)
    await press('[data-army="charge"]')
    await run(1.5, false)
    const going = await page.evaluate(() => { const g = window.__bastions.cityRaid().walls.garrison; return [g.living.filter((s) => Math.hypot(s.vx, s.vz) > 1).length, g.living.length] })
    say('Charge from a barred gate: they are off within 1.5 s', going[0] > going[1] * 0.5, going.join('/'))
    await run(0.1)
    await settle(300)
    await clear('state card under Charge', '.ebcw-state', '.ebtf-waves, .ebcw-state .ebcw-bar', REST)
    await shot('3-charge')
    await page.evaluate(() => { const g = window.__bastions.cityRaid().walls.garrison; g.soldiers.slice(0, 14).forEach((s) => { s.hp = 0 }) })
    await run(0.4)
    await settle(300)
    await page.waitForFunction(() => { const g = window.__bastions.cityRaid().walls.garrison; return document.querySelector('[aria-label^="Army:"]').getAttribute('aria-label').startsWith(`Army: ${g.living.length} `) }, null, { polling: 100, timeout: 15000 }).catch(() => undefined)
    say('the army\'s bar says who is left', await page.evaluate(() => { const g = window.__bastions.cityRaid().walls.garrison; return document.querySelector('[aria-label^="Army:"]').getAttribute('aria-label') === `Army: ${g.living.length} of ${g.soldiers.length} standing` }), await page.getAttribute('[aria-label^="Army:"]', 'aria-label'))
    await shot('4-few-left')
    const before = await wallet()
    if (env.LOST) await page.evaluate(() => { window.__bastions.cityRaid().city.hitWall('war-gate', 1e6); window.__bastions.cityRun(0.3, true) })
    else for (let i = 0; i < 60 && !await page.evaluate(() => {
      const d = window.__bastions.cityRaid()
      d.raid.sound()
      for (const r of [...d.raid.living]) d.raid.hurt(r.id, { damage: 1e6 })
      window.__bastions.cityRun(2, false)
      return d.raid.over
    }); i++) await settle(20)
    await run(0.3)
    await page.waitForSelector('.ebvs-pay', { timeout: 8000 }).catch(() => say('the scorecard is there', false))
    // (the hero's cheer comes first: hero-victory-emotes; the card fades in after it)
    await page.evaluate(() => window.__bastions.cityHold(false))
    await page.waitForFunction(() => !document.querySelector('.ebhv-wait') && [...document.querySelectorAll('.ebcw-end, .ebcw-end>div')].every((e) => getComputedStyle(e).opacity === '1'), null, { polling: 100 })
    await settle(400)
    const after = await wallet()
    console.log(`     ${JSON.stringify(before)} -> ${JSON.stringify(after)}`)
    if (!env.LOST) say('the base has its pay (one-player-loop-rewards)', after.gold > before.gold)
    await clear('the end card: all of it there, both buttons free', '.ebcw-end>div', '.ebvs-pay', '.nothing')
    await shot(env.LOST ? '5-lost' : '5-held')
    await page.locator('.ebcw-end button', { hasText: /again|replay/i }).first()[touch ? 'tap' : 'click']()
    await page.waitForFunction(() => document.querySelectorAll('.ebtf-waves').length === 1 && !window.__bastions.cityRaid().raid.over, null, { polling: 200 })
    say('Replay: a new raid, its strip empty', await page.getAttribute('.ebtf-waves', 'aria-label') === '0 of 5 waves beaten')
    await page.evaluate(() => window.__bastions.cityDefend(false))
    await settle(500)
    say('nothing left on the walk', !await page.$('[class^="ebtf"]'))
  }

  if (env.PART !== 'defend') {
    if (!env.PART) { await page.reload(); await booted() }
    const step = (s) => page.evaluate((n) => { const b = window.__bastions; b.filmLook(true); b.advanceSim(n); b.filmLook(false) }, s)
    const frames = (n) => page.evaluate((k) => new Promise((done) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : done()); f() }), n)
    page.setDefaultTimeout(120000)
    await page.evaluate((f) => void window.__bastions.startSiege('attacker', f, f === 'stone' ? 'tide' : 'stone'), faction)
    await page.waitForFunction(() => window.__bastions.siegeInfo() && document.getElementById('boot').hidden, null, { polling: 300 })
    await page.waitForFunction(() => { const b = [...document.querySelectorAll('button')].find((x) => /skip/i.test(x.textContent) && x.getClientRects().length); b?.click(); return !!b }, null, { polling: 100 })
    await page.waitForSelector('.ebtf-line')
    await page.evaluate(() => window.__bastions.freezeSim(true))
    await frames(6)
    const REST = 'button, .ebsg-map, .ebsg-order, .ebsg-say, .ebs-btn, #topbar'
    await clear('siege card at the start', '.ebsg-status', '.ebtf-line', REST)
    say('it says how many foes are left', /^Foes \d+ \/ \d+$/.test((await page.textContent('.ebtf-line'))), await page.textContent('.ebtf-line'))
    await shot('6-siege')
    await page.evaluate(() => window.__bastions.siegeMatch().command({ command: 'attack-wall' }))
    for (let i = 0; i < 6; i++) await step(5)
    await frames(8)
    await clear('siege card in the fight', '.ebsg-status', '.ebtf-line', REST)
    console.log(`     ${await page.innerText('.ebtf-line')}`)
    await shot('7-siege-fight')
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
