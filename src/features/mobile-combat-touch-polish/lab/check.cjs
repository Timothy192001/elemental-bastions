// Several real fingers (Chrome's own touch input) in the built game (`npm run build` first): PASS / FAIL.
// env: PART=duel | base, SIZE=844x390 (or 390x844), OUT=<folder> for pictures, ROOT (dist)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const part = env.PART || 'duel'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const t0 = Date.now()
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${Math.round((Date.now() - t0) / 1000)}s ${part} ${width}x${height}`, what, ok ? '' : more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: true, hasTouch: true, deviceScaleFactor: Number(env.DPR || 0.5) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => { if (!/reading 'isReady'/.test(e.message)) errors.push(e.message) })
  page.on('console', (m) => { if (m.type() === 'error' || /mobile-combat/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'stone', resources: { gold: 250, essence: 50 } }))
    window.__buzz = []
    navigator.vibrate = (ms) => (window.__buzz.push(ms), true)
    window.__heard = []
  })
  const cdp = await ctx.newCDPSession(page)
  const on = new Map()
  const points = () => [...on].map(([id, [x, y]]) => ({ id, x, y }))
  const mid = async (q) => page.evaluate((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] }, q)
  const down = async (id, at) => { on.set(id, typeof at === 'string' ? await mid(at) : at); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points() }) }
  const move = async (id, at) => { on.set(id, at); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points() }) }
  // (Chrome's way: an end names the finger that lifts)
  const up = async (id) => { const [x, y] = on.get(id); on.delete(id); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ id, x, y }] }) }
  const shot = async (n) => { if (env.OUT) { fs.mkdirSync(env.OUT, { recursive: true }); await page.screenshot({ path: path.join(env.OUT, `${part}-${width}x${height}-${n}.png`) }) } }
  const B = (f, a) => page.evaluate(f, a)
  const until = (f, a) => page.waitForFunction(f, a, { polling: 50, timeout: 30000 }).then(() => true, () => false)

  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  say('the game is up', true)

  if (part === 'duel') {
    await B(() => { window.__bastions.startMode('earth', { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'recruit', fighterClass: 'samurai', weather: 'clear', army: 'standard', duel: { foe: 'fire', rounds: 3, standoff: false, dojo: null } }) })
    await page.waitForFunction(() => window.__bastions.snapshot().mode === 'duel' && ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
    say('the duel is loaded', true)
    await B(async () => {
      const H = window.__bastions
      H.skipIntro()
      for (let i = 0; i < 80 && !(H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight' && !H.duelInfo().standoff); i++) {
        H.skipIntro()
        if (H.duelInfo().active) H.duelSetup({ standoff: false })
        H.advanceSim(0.2)
        await new Promise((r) => requestAnimationFrame(r))
      }
      H.stillFoes(600, true)
      // the controls' own ears, for they keep a press to themselves
      window.__heard.length = 0
      for (const [n, q] of [['move', '.ebe-mv:not(.ebe-dodge,.ebe-block)'], ['dodge', '.ebe-dodge'], ['block', '.ebe-block']]) {
        const b = document.querySelector(`#ebe-touch ${q}`)
        for (const t of ['pointerdown', 'pointerup', 'pointercancel']) b.addEventListener(t, () => window.__heard.push(`${n} ${t}`), true)
      }
    })
    await page.waitForSelector('#ebe-touch .ebe-dodge')
    say('the round is on', true)
    const MOVE = '#ebe-touch .ebe-mv:not(.ebe-dodge,.ebe-block)'
    const heard = () => B(() => window.__heard.splice(0).join())
    const where = () => B(() => { const p = window.__bastions.snapshot().player; return [p.x, p.z] })
    const buttons = await B(() => document.querySelectorAll('button').length)
    const a = await where()
    const s = [width * 0.2, height * 0.7]
    await down(1, s)
    await move(1, [s[0], s[1] - 60])
    await page.waitForTimeout(600)
    const b = await where()
    say('the left thumb walks', Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.3, JSON.stringify([a, b]))
    await heard()
    await down(2, MOVE)
    say('the ring is there as the move charges, the stick still held', await until(() => document.querySelector('.ebtp-ring')))
    await down(3, MOVE)
    await up(3)
    say('a second finger on it is no press', await heard() === 'move pointerdown')
    say('and it still charges', await until(() => document.querySelector('.ebtp-ring')))
    say('it goes round', await until(() => document.querySelector('.ebtp-ring.full')))
    await shot('full')
    say('the ring is on the page and takes no touch', await B(() => { const e = document.querySelector('.ebtp-ring'); const r = e.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && getComputedStyle(e).pointerEvents === 'none' }))
    say('the thumb is told: begun, full', (await B(() => window.__buzz.join())).includes('8,24'), await B(() => window.__buzz.join()))
    const casts = () => B(() => JSON.stringify(window.__bastions.trial2Info()?.me?.move ?? null))
    await up(2)
    say('let go: it is thrown', await until(() => !!window.__bastions.trial2Info()?.me?.move), await casts())
    say('one lift, and the ring is gone', await heard() === 'move pointerup' && await until(() => !document.querySelector('.ebtp-ring')))
    say('the stick was never let go of', await B(() => getComputedStyle(document.getElementById('nub')).display) === 'block')
    await page.waitForTimeout(1500)
    await heard()
    await down(2, '#ebe-touch .ebe-dodge')
    await up(2)
    await down(2, '#ebe-touch .ebe-dodge')
    await up(2)
    const d = await heard()
    // (the script's own taps can be slower than a shaking thumb; then both are meant)
    say('Dodge: every press has its lift', d === 'dodge pointerdown,dodge pointerup' || d === 'dodge pointerdown,dodge pointerup,dodge pointerdown,dodge pointerup', d)
    await down(2, '#ebe-touch .ebe-block')
    await B(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))))
    say('Block is up while the finger stays', await B(() => document.querySelector('.ebe-block').classList.contains('down')))
    await B(() => window.dispatchEvent(new Event('blur')))
    say('the app put away: nothing is held', await B(() => !document.querySelector('#ebe-touch .down') && getComputedStyle(document.getElementById('nub')).display === 'none'))
    await up(2)
    await up(1)
    say('no button more than before', await B(() => document.querySelectorAll('button').length) === buttons)
  } else {
    await B(() => { window.__bastions.openCity('stone', { quality: 'low' }) })
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await B(() => window.__bastions.cityDefend(true))
    await page.waitForSelector('.ebga-pick', { state: 'attached' })
    await page.waitForFunction(() => { const b = [...document.querySelectorAll('button')].find((b) => /To the walls/.test(b.textContent)); b?.click(); return !!b }, null, { polling: 200, timeout: 15000 }).catch(() => undefined)
    await page.waitForSelector('.ebga-pick:visible')
    await B(() => { window.__clicks = []; for (const b of document.querySelectorAll('[data-army]')) b.addEventListener('click', () => window.__clicks.push(b.dataset.army)) })
    const clicks = () => B(() => window.__clicks.splice(0).join())
    const lit = (o) => until((o) => document.querySelector(`[data-army="${o}"]`).getAttribute('aria-pressed') === 'true', o)
    const HOLD = '[data-army="hold"]'
    const CHARGE = '[data-army="charge"]'
    // the left thumb walks along the wall all the while
    await down(1, [width * 0.2, height * 0.45])
    await move(1, [width * 0.2 + 30, height * 0.45])
    await down(2, HOLD)
    await up(2)
    say('Hold & Fire, given while the other thumb walks', await lit('hold'))
    await page.waitForTimeout(400)
    say('once', await clicks() === 'hold')
    const at = await mid(CHARGE)
    await down(2, at)
    await move(2, [at[0] + 14, at[1] - 8])
    await up(2)
    say('Charge, with a thumb that rolls', await lit('charge'))
    await page.waitForTimeout(400)
    say('once', await clicks() === 'charge')
    await down(2, HOLD)
    await move(2, [width * 0.6, height * 0.3])
    await up(2)
    await page.waitForTimeout(300)
    say('dragged off: no order', await clicks() === '')
    await up(1)
    await down(1, HOLD)
    await up(1)
    say('one finger alone', await lit('hold'))
    await page.waitForTimeout(400)
    say('once, and no click of the browser\'s after it', await clicks() === 'hold')
    say('the thumb is told', (await B(() => window.__buzz.filter((m) => m === 12).length)) === 3)
    say('both halves are 44 px or more', await B(() => [...document.querySelectorAll('[data-army]')].every((b) => { const r = b.getBoundingClientRect(); return r.width >= 44 && r.height >= 44 })))
    await shot('orders')
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
