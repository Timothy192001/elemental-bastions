// The deciding blow in the built game (npm run build first): PASS / FAIL, about a minute, most of it the game loading.
//   WHAT=duel OUT=<folder> node src/features/deciding-blow-view/lab/check.cjs
// env: WHAT=duel (a round's K.O., and a thumb that stays on the stick into the next round) or siege (its last seconds); OUT=<folder>
// for pictures at both phone sizes, each moment also without this feature's sheet ("before"); ROOT=dist.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { WHAT = 'duel', ROOT = 'dist', OUT } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }
const SIZES = [[844, 390], [390, 844]]
const SMALL = [420, 240]

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (small while it loads: drawing in software is what takes the time)
  const page = await browser.newPage({ viewport: { width: SMALL[0], height: SMALL[1] }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(() => {
    // (a phone's match goes full screen, and a full screen cannot be given another size)
    Element.prototype.requestFullscreen = () => Promise.resolve()
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 100 })
  /** what shows of the controls, and where the call stands */
  const look = () => B(() => {
    const seen = (e) => {
      for (let a = e; a && a !== document.documentElement; a = a.parentElement) {
        const s = getComputedStyle(a)
        if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.05) return false
      }
      const r = e.getBoundingClientRect()
      return r.width > 4 && r.height > 4 && r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight
    }
    const call = document.getElementById('ebd-call')
    const range = document.createRange()
    if (call) range.selectNodeContents(call)
    const r = call && seen(call) ? call.getBoundingClientRect() : null
    return {
      buttons: [...document.querySelectorAll('#touch button, #hud button, #ebe-touch [class*=ebe-mv], .ebfr-thumb')].filter(seen).map((b) => b.id || b.textContent.trim().slice(0, 12)).filter((n) => !/pause/i.test(n)),
      call: r && { text: call.textContent, lines: new Set([...range.getClientRects()].map((q) => Math.round(q.top))).size, left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top / innerHeight * 100), bottom: Math.round(r.bottom) },
      state: document.body.dataset.state,
    }
  })
  const sheet = (on) => B((v) => { for (const s of document.querySelectorAll('style')) if (s.textContent.includes('eblb-round')) s.disabled = !v }, on)
  const shot = async (name) => { if (OUT) { fs.mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: path.join(OUT, `${name}.jpg`), type: 'jpeg', quality: 90 }) } }
  const size = (width, height) => page.setViewportSize({ width, height })
  const frames = (n) => B(async (k) => { for (let i = 0; i < k; i++) await new Promise((r) => requestAnimationFrame(r)) }, n)
  const both = async (name, call) => {
    for (const [width, height] of SIZES) {
      await size(width, height)
      await sheet(false)
      await frames(2)
      await page.waitForTimeout(300)
      const was = await look()
      await shot(`${name}-${width}x${height}-before`)
      await sheet(true)
      await frames(1)
      await page.waitForTimeout(300)
      const now = await look()
      await shot(`${name}-${width}x${height}-now`)
      const at = `${name}, ${width}x${height}:`
      say(`${at} the buttons were in the picture`, was.buttons.length > 5, `${was.buttons.length} (${was.state})`)
      say(`${at} and are out of it`, now.buttons.length === 0, now.buttons.join(', '))
      if (call) say(`${at} the call: one line, low, on the page`, now.call && now.call.lines === 1 && now.call.top > 70 && now.call.left >= 4 && now.call.right <= width - 4 && now.call.bottom <= height, `${JSON.stringify(was.call)} -> ${JSON.stringify(now.call)}`)
    }
  }

  if (WHAT === 'duel') {
    await B(() => void window.__bastions.startMode('fire', { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe: 'earth', rounds: 3, standoff: false, dojo: null } }))
    await page.waitForFunction(() => window.__bastions.duelInfo().active && !window.__bastions.loadInfo().up, null, { polling: 100 })
    const fight = () => B(async () => {
      const H = window.__bastions
      for (let i = 0; i < 60; i++) {
        if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') return true
        H.skipIntro()
        H.advanceSim(0.2)
        await new Promise((r) => requestAnimationFrame(r))
      }
      return false
    })
    say('the first round starts', await fight())
    await size(...SMALL)
    await frames(2)
    const during = await look()
    say('in the fight every button is there', during.buttons.length > 5, `${during.buttons.length}`)
    // a real thumb on the stick, before the last blow
    const cdp = await page.context().newCDPSession(page)
    const thumb = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] })
    await B(() => {
      const H = window.__bastions
      H.stillFoes(999, true)
      H.warp(0, 9)
      H.warpFoe(0, 10.6)
      H.advanceSim(0.5)
      H.labStrike(H.nearestFoe().id, 'fire', false, 9999)
      H.advanceSim(0.3)
      H.freezeSim(true)
    })
    await both('round', true)
    await size(...SMALL)
    await frames(2)
    // (put down while the buttons are out of sight, and kept there)
    await thumb('touchStart', 80, 190)
    await thumb('touchMove', 80, 130)
    await B(() => window.__bastions.freezeSim(false))
    say('the second round starts', await fight())
    await B(() => window.__bastions.stillFoes(999, true))
    await frames(2)
    const next = await look()
    say('the buttons are back for it', next.buttons.length === during.buttons.length, `${next.buttons.length}`)
    const far = await B(async () => {
      const H = window.__bastions
      const a = H.duelInfo().player
      const from = [a.x, a.z]
      for (let i = 0; i < 6; i++) { H.advanceSim(0.1); await new Promise((r) => requestAnimationFrame(r)) }
      const b = H.duelInfo().player
      return Math.hypot(b.x - from[0], b.z - from[1])
    })
    say('and the thumb that waited on the stick walks', far > 0.5, `${far.toFixed(2)} m`)
    await thumb('touchEnd')
  } else {
    await B(() => void window.__bastions.startSiege('attacker', 'flame', 'stone', { wallLevel: 3, turretLevel: 3 }))
    await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
    await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
    // (retreat decides it as well as a fight does; the game then ends it by itself)
    await B(async () => {
      const H = window.__bastions
      H.advanceSim(1)
      H.siegeMatch().retreat()
      for (let i = 0; i < 40 && document.body.dataset.state === 'play'; i++) { H.advanceSim(0.1); await new Promise((r) => requestAnimationFrame(r)) }
      H.freezeSim(true)
    })
    say('the siege is decided', (await look()).state === 'ending', (await look()).state)
    await both('siege', false)
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
