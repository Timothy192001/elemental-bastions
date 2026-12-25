// Held moves in the built game (npm run build first): a tap, a half and a full charge by real key or thumb, in a duel and on
// the city's walls. PASS / FAIL and pictures.
// env: WHERE duel | wall, SIDE earth | water | fire | air, PHONE=1 (touch), VIEW=WxH, KEY=1..5 (which move of the page),
//   OUT=<folder>, QUALITY (medium), MODE (duel: any mode of the menu), CLOSE=1 (duel: a camera at the side)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const t0 = Date.now()
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${Math.round((Date.now() - t0) / 1000)}s`, what, more) }
const side = env.SIDE || 'earth'
const faction = { earth: 'stone', water: 'tide', fire: 'flame', air: 'gale' }[side]
const phone = !!env.PHONE
const wall = env.WHERE === 'wall'
const [width, height] = (env.VIEW || (phone ? '844x390' : '1280x800')).split('x').map(Number)
const key = Number(env.KEY || 1)

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', ...(phone ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(200000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message + (e.stack || '').split('\n')[1]))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(([f, q]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    if (!localStorage.getItem('eb_settings')) localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [faction, env.QUALITY || 'medium'])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const B = (f, a) => page.evaluate(f, a)
  say('the game is up', true)

  if (wall) {
    await B(() => document.querySelector('[data-act="modes"]')?.click())
    await B((q) => window.__bastions.openCity(undefined, { quality: q, time: 'goldenHour' }), env.QUALITY || 'medium')
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await B(() => window.__bastions.cityHold(true))
    await B(() => document.querySelector('.ebct-views [data-do="defend"]').click())
    await page.waitForFunction(() => { const r = document.querySelector('.ebct-root'); return r.classList.contains('ebct-defend') && !r.classList.contains('ebct-manning') }, null, { polling: 200 })
    await B(() => window.__bastions.cityRun(0.3, true))
  } else {
    await B((m) => window.__bastions.menuMode(m), env.MODE || 'duel')
    await page.waitForSelector('.ebq-start')
    await B((s) => document.querySelector(`[data-key="side:${s}"]`)?.click(), side)
    await B(() => document.querySelector('.ebq-start').click())
    await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
    await B(() => { window.__bastions.skipIntro(); window.__bastions.freezeSim(true) })
    // through the count and "Round 1"
    const ready = await B(async () => {
      const H = window.__bastions
      for (let i = 0; i < 80; i++) {
        const d = H.duelInfo()
        if (H.snapshot().state === 'play' && !H.flow().countdown && ((d.phase === 'fight' && !d.standoff) || (i > 12 && !d.active))) return true
        H.skipIntro()
        if (d.active) H.duelSetup({ standoff: false }) // (no moves during a standoff, and losing one staggers)
        H.advanceSim(0.2)
        await new Promise((r) => requestAnimationFrame(r))
      }
      return JSON.stringify([H.snapshot().state, H.flow(), H.duelInfo()])
    })
    say('the fight is on', ready === true, ready)
    // the page as it is now (the film look stops the frame that draws the buttons)
    await B(async () => { window.__bastions.advanceSim(0.3); for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r)) })
    // the foe stands still, well ahead
    await B(() => { const H = window.__bastions; H.filmLook(true); H.stillFoes(600, true); H.advanceSim(1.2); const p = H.snapshot().player; const y = Math.atan2(-p.x, -p.z); window.__foe = [p.x + Math.sin(y) * 7, p.z + Math.cos(y) * 7]; H.warpFoe(...window.__foe); H.playOut(0.3) })
  }
  /** seconds of the game, a tick and a page frame at a time (the bar and the glow live in the page's frame) */
  const run = (s) => B(async ([s, wall]) => {
    const H = window.__bastions
    for (let t = 0; t < s - 1e-6; t += 1 / 30) {
      if (wall) H.cityRun(1 / 30)
      else H.playOut(1 / 30, 1 / 60)
      await new Promise((r) => requestAnimationFrame(r))
    }
  }, [s, wall])
  /** ... with nobody watching */
  const skip = (s) => B(([s, wall]) => { if (wall) window.__bastions.cityRun(s); else window.__bastions.advanceSim(s) }, [s, wall])
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    if (wall) await B(() => window.__bastions.cityRun(1 / 60, true))
    else await B((close) => {
      const H = window.__bastions
      if (close) { const p = H.snapshot().player; H.pinCamera([p.x + 4.2, 2.1, p.z + 2.2], [p.x, 1.2, p.z + 0.4]) }
      H.frameCost(1, false, H.filmClock())
    }, !!env.CLOSE)
    await page.screenshot({ path: path.join(env.OUT, `${wall ? 'wall' : 'duel'}-${side}-${key}-${n}-${width}.jpg`), type: 'jpeg', quality: 84 })
  }
  const bar = () => B(() => {
    const el = document.querySelector('.ebch')
    if (!el) return { on: false }
    const r = el.getBoundingClientRect()
    const over = []
    const boxes = [...document.querySelectorAll('.ebe-mv,.ebe-btn,.ebe-block,.ebe-dodge,.ebe-set,.ebe-stam,.ebe-strip,#btn-attack,#btn-jump,.ebm-minimap,#ebd-hud,.ebwd-throw,.ebwd-dock,.ebcw-state,.ebcw button,#vitals,#ebb-target,#ebb-challenge,#ebb-surge-btn,#hint')]
    for (const b of boxes) {
      const q = b.getBoundingClientRect()
      if (!q.width || !q.height || getComputedStyle(b).visibility === 'hidden' || getComputedStyle(b).opacity === '0') continue
      if (q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top) over.push(b.className || b.id)
    }
    return { on: el.classList.contains('on'), full: el.classList.contains('full'), n: el.querySelector('.ebch-n').textContent, seen: getComputedStyle(el).visibility, over: over.join(), in: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight }
  })
  const button = wall ? `.ebwd-throw:nth-child(${key})` : `.ebe-mv:visible >> nth=${key - 1}`
  const code = wall ? ['KeyR', 'KeyF'][key - 1] : `Digit${key}`
  const press = async (down) => {
    if (!phone) return down ? page.keyboard.down(code) : page.keyboard.up(code)
    await page.locator(button).first().dispatchEvent(down ? 'pointerdown' : 'pointerup', { pointerId: 7, pointerType: 'touch', button: 0, isPrimary: true, bubbles: true })
  }
  const state = () => B((wall) => {
    const H = window.__bastions
    if (wall) { const w = H.cityRaid().walls; return { move: w.caster.casting?.id ?? null, big: w.caster.casting?.big ?? 1, x: H.cityInfo().defense.on.x, z: H.cityInfo().defense.on.z } }
    const t = H.trial2Info?.()
    return { move: t?.me?.move ?? null, x: H.snapshot().player.x, z: H.snapshot().player.z, foe: H.nearestFoe()?.hp }
  }, wall)

  await run(0.2)
  let b = await bar()
  say('nothing on the page while nothing charges', !b.on, JSON.stringify(b))
  const hp0 = (await state()).foe
  await press(true)
  await run(0.1)
  say('a press of 0.1 s shows no bar', !(await bar()).on)
  await press(false)
  await run(wall ? 0.07 : 0.07)
  let s = await state()
  say('a tap throws at once', !!s.move, JSON.stringify(s))
  await run(0.5)
  await shot('0-tap')
  await skip(wall ? 7 : 12) // (every cool-down over)
  const tapped = hp0 - (await state()).foe
  if (!wall) await B(() => { const H = window.__bastions; H.duelHeal(); H.warpFoe(...window.__foe); H.playOut(0.2) })
  await press(true)
  await run(0.25)
  const from = await state()
  if (!phone) await page.keyboard.down('KeyW')
  await run(0.5)
  b = await bar()
  s = await state()
  const half = parseInt(b.n)
  say('held, it charges: the bar is up, nothing is thrown', b.on && b.seen === 'visible' && half > 25 && half < 75 && !s.move, JSON.stringify(b))
  say('the feet are planted', Math.hypot(s.x - from.x, s.z - from.z) < 0.5, JSON.stringify([from, s]))
  say('the bar is clear of everything else', !b.over && b.in, b.over)
  await shot('1-half')
  await run(0.95)
  b = await bar()
  say('full', b.full && b.n === '100%', JSON.stringify(b))
  await shot('2-full')
  if (!phone) await page.keyboard.up('KeyW')
  await press(false)
  await run(0.07)
  s = await state()
  say('let go, it is thrown', !!s.move && (!wall || s.big > 2), JSON.stringify(s))
  for (const n of ['3', '4', '5', '6', '7']) {
    await run(0.17)
    await shot(n)
  }
  say('and the bar is gone', !(await bar()).on)
  await skip(2.5)
  if (!wall) {
    const full = hp0 - (await state()).foe
    say('it hurts more', full > tapped * 1.3, `${tapped?.toFixed(1)} -> ${full?.toFixed(1)}`)
  }
  say('no errors', !errors.length, errors.join(' | '))
  await browser.close()
  server.close()
  console.log(bad ? `${bad} failed` : 'all passed')
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
