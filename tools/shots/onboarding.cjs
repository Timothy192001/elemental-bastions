// The controls guide (src/onboarding/) in the built game: offered on a first visit, ticked off by real keys and touches in
// a match, clear of the rest of the HUD, skipped for good, opened again from Settings. PASS / FAIL.
// env: ROOT (dist), VIEW=desk | land | port, SHOTS=<folder>, AGAIN=1 (only: a later visit is left alone), MENU=1 (only: every step on the menu)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const root = path.resolve(__dirname, '../..', process.env.ROOT || 'dist')
const view = process.env.VIEW || 'desk'
const touch = view !== 'desk'
const size = { desk: [1280, 800], land: [844, 390], port: [390, 844] }[view]
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end() }
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const say = (ok, what, more = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} ${view}: ${what} ${JSON.stringify(more)}`) }

server.listen(0, '127.0.0.1', async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width: size[0], height: size[1] }, isMobile: touch, hasTouch: touch })).newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    // once `calm` is set the game draws only twice a second: the software renderer else leaves the page no time
    const raf = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (f) => (window.calm ? setTimeout(() => raf(f), 500) : raf(f))
  })
  if (process.env.SHOTS) fs.mkdirSync(process.env.SHOTS, { recursive: true })
  const shot = (n) => process.env.SHOTS && page.screenshot({ path: path.join(process.env.SHOTS, `${view}-${n}.jpg`), quality: 85, timeout: 120000 })
  const B = (f, a) => page.evaluate(f, a)
  const info = () => B(() => {
    const el = document.querySelector('#ebon:not(.bye)')
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { up: !el.hidden, title: el.querySelector('b').textContent, text: el.innerText, ok: [...el.querySelectorAll('li.ok')].map((l) => l.dataset.tip), box: [r.left, r.top, r.right, r.bottom].map(Math.round), done: localStorage.getItem('eb_onboarding_done_v1') }
  })
  // (events straight to the page: the software renderer is too slow for real gestures' timing)
  const key = (code, times = 1) => B(([code, times]) => { const e = (t) => window.dispatchEvent(new KeyboardEvent(t, { code, key: code, bubbles: true, cancelable: true })); for (let n = 0; n < times; n++) { e('keydown'); e('keyup') } }, [code, times])
  const finger = (sel, dx = 0, dy = 0, times = 1) => B(([sel, dx, dy, times]) => {
    const el = [...document.querySelectorAll(sel)].find((e) => e.getClientRects().length)
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2
    const e = (t, x, y) => el.dispatchEvent(new PointerEvent(t, { pointerId: 7, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true, clientX: x, clientY: y }))
    for (let n = 0; n < times; n++) {
      e('pointerdown', x, y)
      if (dx || dy) e('pointermove', x + dx, y + dy)
      e('pointerup', x + dx, y + dy)
    }
  }, [sel, dx, dy, times])
  const press = async (sel) => (touch ? page.touchscreen.tap(...(await B((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] }, sel))) : page.click(sel, { timeout: 60000 }))
  const over = (only) => B((only) => {
    const a = document.querySelector('#ebon').getBoundingClientRect()
    const out = []
    for (const s of only || ['#ebe-touch button', '#btn-attack', '#btn-jump', '#vitals', '.ebm-minimap', '#btn-pause', '#ebt-help', '.ebs-settings-button', '#mute', '.ebe-strip', '.ebe-stam', '#corestrip', '#clock', '#lookmsg', '#hint', '#btn-stats', '#choices button', '.ebhub button', '.ebhub-wallet', '#eba-card', '.ebf-sheet button', '#ebx-brief']) for (const el of document.querySelectorAll(s)) {
      const b = el.getBoundingClientRect(), c = getComputedStyle(el)
      if (!b.width || c.visibility === 'hidden' || c.opacity === '0' || !el.textContent.trim() && s === '#hint') continue
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
      if (w > 1 && h > 1) out.push(`${s} ${Math.round(w)}x${Math.round(h)}`)
    }
    return out
  }, only)
  const gone = () => page.waitForFunction(() => !document.querySelector('#ebon'), null, { timeout: 15000, polling: 50 }).catch(() => {})
  const tidy = () => B(() => [...document.querySelectorAll('#ebon li')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.innerText))

  await page.route(/\.(mp4|mp3)$/, (r) => r.abort())
  if (process.env.AGAIN) await page.addInitScript(() => localStorage.setItem('eb_onboarding_done_v1', '1'))
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  if (process.env.AGAIN) {
    await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { timeout: 200000, polling: 200 })
    await page.waitForTimeout(1500)
    say(await B(() => !document.querySelector('#ebon')), 'not offered on a later visit')
    await browser.close()
    process.exit(bad ? 1 : 0)
  }
  // a first launch asks for a faction before anything else (src/bases)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up && document.querySelector('#ebon') && document.querySelector('.ebfp-root:not([hidden])'), null, { timeout: 200000, polling: 200 })
  say(!(await info()).up, 'waits under the Faction Picker')
  await B(() => { const p = document.querySelector('.ebfp-root'); p.querySelector('[role="radio"]').click(); [...p.querySelectorAll('button')].filter((b) => b.getAttribute('role') !== 'radio' && b.getClientRects().length).pop().click() })
  await page.waitForFunction(() => document.querySelector('#ebon:not([hidden])'), null, { timeout: 200000, polling: 200 })
  let i = await info()
  say(i.up && /1\/3/.test(i.title), 'offered on the menu of a first visit', i.box)
  say(touch ? !/Space|WASD/.test(i.text) && /thumb/.test(i.text) : /Space/.test(i.text), 'names the controls in hand')
  say((await over()).length === 0, 'clear of the menu', await over())
  say((await tidy()).length === 0, 'nothing cut off', await tidy())
  await shot('menu')
  if (process.env.MENU) {
    for (const n of [2, 3]) {
      await B(() => document.querySelector('.ebon-next').click())
      say((await over()).length === 0 && (await tidy()).length === 0, `step ${n} fits the menu`, [await over(), await tidy(), (await info()).box])
      await shot(`menu${n}`)
    }
    await browser.close()
    process.exit(bad ? 1 : 0)
  }
  await B(() => document.querySelector('.ebhub [data-do="all"]').click()); await page.waitForFunction(() => !document.querySelector('#ebon.hub'), null, { timeout: 9000, polling: 50 }).catch(() => {})
  say((await over()).length === 0, 'clear of the list of all modes', await over())
  await shot('modes')
  await B(() => document.querySelector('#menu').classList.add('ebq-open')); await page.waitForFunction(() => document.querySelector('#ebon').hidden, null, { timeout: 9000, polling: 50 }).catch(() => {})
  say(!(await info()).up, 'makes way for the match setup')

  await B(() => { document.querySelector('#menu').classList.remove('ebq-open'); window.__bastions.startMode('water', { mode: 'siege', map: 'bastions', teams: 'duo', difficulty: 'recruit' }) })
  await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { timeout: 200000, polling: 200 })
  await B(() => { window.__bastions.skipIntro(); window.__bastions.freezeSim(true); window.calm = true })
  await page.waitForFunction(() => document.querySelector('#ebon.play:not([hidden])'), null, { timeout: 60000, polling: 50 })
  say((await over()).length === 0, 'clear of the HUD in a match', await over())
  if (touch) { await finger('#stick', 30, 0); await finger('#btn-jump', 0, 0, 3) } else { await key('KeyW'); await key('Space', 3) }
  i = await info()
  say(i.ok.includes('run') && i.ok.includes('jump'), 'run and the three jumps are ticked', i.ok)
  await shot('play1')
  await press('.ebon-next'); await page.waitForTimeout(200)
  i = await info()
  say(/2\/3/.test(i.title), 'Next goes on one step', i.title)
  if (touch) { await finger('#btn-attack', 0, 0, 5); await finger('#btn-attack', 0, -40); await finger('.ebe-block'); await finger('.ebe-mv.ebe-ice') } else { await key('KeyJ', 5); await key('KeyL'); await key('KeyK'); await key('Digit4') }
  i = await info()
  say(/3\/3/.test(i.title) || i.ok.length === 4, 'combo, heavy, block and stance are ticked', i.ok)
  say((await tidy()).length === 0 && (await over()).length === 0, 'step 2 fits', [await tidy(), await over()])
  await shot('play2')
  await page.waitForFunction(() => /3\/3/.test(document.querySelector('#ebon b')?.textContent), null, { timeout: 20000, polling: 50 })
  say(true, 'all tried: it moves on by itself')
  say((await tidy()).length === 0 && (await over()).length === 0, 'step 3 fits', [await tidy(), await over()])
  await shot('play3')
  if (touch) await press('.ebon-skip'); else await key('Backspace')
  await gone()
  say((await B(() => !document.querySelector('#ebon') && localStorage.getItem('eb_onboarding_done_v1'))) === '1', 'Skip: one tap, gone for good')

  await B(() => { window.__bastions.pause(true); document.querySelector('[data-pause="settings"]').click() }); await page.waitForTimeout(300)
  const s = await B(() => { const p = document.querySelector('#ebs-settings-panel'), b = document.querySelector('.ebs-tips').getBoundingClientRect(); return { tips: Math.round(b.height), scroll: p.scrollHeight - p.clientHeight, wide: p.scrollWidth - p.clientWidth } })
  say(s.tips > 30 && s.wide <= 0 && s.scroll <= 0, 'Settings has the button, without scrolling', s)
  await shot('settings')
  await press('.ebs-tips'); await page.waitForTimeout(400)
  i = await info()
  say(i && i.up && /1\/3/.test(i.title), 'Settings opens it again, over the pause menu', i && i.box)
  say((await over(['.ebf-sheet button'])).length === 0, 'clear of the pause menu buttons', await over(['.ebf-sheet button']))
  await shot('pause')
  await press('.ebon-skip'); await gone()
  say(await B(() => !document.querySelector('#ebon') && document.body.classList.contains('ebf-paused')), 'and is skipped again, the match still paused')
  say(errors.length === 0, 'no page errors', errors)
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})
