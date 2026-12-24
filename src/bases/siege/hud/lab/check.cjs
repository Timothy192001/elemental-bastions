// Opens the lab in a phone-sized page and checks the siege HUD over the game's real controls, on phones of every shape:
//   - all of it inside the safe area, nothing over another button or bar; every button at least 44 px (46 x 44) and
//     hit by a touch in its middle; every button and every order of the wheel within reach of a thumb (rules.ts THUMB);
//   - real touches: an order by drag, by taps, and while another finger holds the stick; deploy, trap, stance; no touch
//     also punches or turns the view. Then the keys on a computer.
// Needs `npm run dev`. env: PORT (47321), SHOTS=<folder>. Exits 1 when something is wrong.
const { chromium } = require('playwright')
const { SCREENS } = require('../../../../../tools/shots/phone-common.cjs')
const url = `http://127.0.0.1:${process.env.PORT || 47321}/src/bases/siege/hud/lab/`
const SHOTS = process.env.SHOTS
let bad = 0
const check = (ok, what) => { if (!ok) bad++; if (!ok || process.env.ALL) console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`) }

const measure = () => {
  const out = []
  const add = (name, el, mine, touch) => {
    const r = el.getBoundingClientRect()
    if (r.width < 3 || !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return
    const t = touch && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    out.push({ name, mine, touch, x: r.left, y: r.top, w: r.width, h: r.height, hit: !touch || t === el || el.contains(t), wide: el.scrollWidth > el.clientWidth + 1 })
  }
  const wheel = !!document.querySelector('.ebsg-wheel:not([hidden])')
  for (const b of document.querySelectorAll('button')) {
    const mine = !!b.closest('.ebsg-root')
    if (wheel && !b.closest('.ebsg-ring')) continue
    // a card scrolled out of its row is not on the screen
    const row = b.closest('.ebsg-squads')
    if (row && b.getBoundingClientRect().right > row.getBoundingClientRect().right + 1) continue
    add(b.getAttribute('aria-label') || b.id || b.textContent.trim(), b, mine, true)
  }
  if (!wheel) {
    for (const q of ['.ebsg-map', '.ebsg-status']) add(q, document.querySelector(q), true, false)
    for (const q of ['#vitals', '.ebe-stam', '#clock']) { const e = document.querySelector(q); if (e) add(q, e, false, false) }
  }
  return out
}

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
  const page = await ctx.newPage()
  const cdp = await ctx.newCDPSession(page)
  page.on('pageerror', (e) => check(false, `page error: ${e.message}`))
  await page.goto(url)
  await page.waitForFunction(() => window.siegeLab && window.lab, null, { timeout: 60000 })
  await page.evaluate(() => window.lab.play(true))
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p) => ({ id: p.id ?? 1, x: p.x, y: p.y })) })
  const mid = (q) => page.evaluate((q) => { const r = [...document.querySelectorAll(q)].find((e) => e.checkVisibility()).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } }, q)
  const tap = async (q) => { const p = await mid(q); await touch('touchStart', [p]); await touch('touchEnd', []); await page.waitForTimeout(60) }
  const last = () => page.evaluate(() => JSON.stringify(window.siegeLab.actions.at(-1) ?? null))
  const reach = (list, w, h) => page.evaluate(async ([list, w, h]) => {
    const { inReach } = await import('/src/bases/siege/hud/rules.ts')
    return list.filter((o) => !inReach(o.x + o.w / 2, o.y + o.h / 2, w, h)).map((o) => o.name)
  }, [list, w, h])

  for (const s of SCREENS) {
    await page.setViewportSize({ width: s.w, height: s.h })
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: s.inset })
    for (const mode of ['attack', 'wheel', 'defend']) {
      await page.evaluate((m) => window.siegeLab.side(m === 'defend' ? 'defend' : 'attack'), mode)
      if (mode === 'wheel') await tap('.ebsg-order')
      await page.waitForTimeout(250)
      const all = await page.evaluate(measure)
      const at = `${s.name} ${mode}`
      const box = (o) => `${o.name} [${[o.x, o.y, o.w, o.h].map(Math.round)}]`
      for (const o of all.filter((o) => o.mine)) {
        check(o.x >= s.inset.left - 0.6 && o.x + o.w <= s.w - s.inset.right + 0.6 && o.y >= s.inset.top - 0.6 && o.y + o.h <= s.h - s.inset.bottom + 0.6, `${at}: inside the safe area: ${box(o)}`)
        if (!o.touch) continue
        check(o.w >= 46 && o.h >= 44, `${at}: big enough: ${box(o)}`)
        check(o.hit, `${at}: a touch gets to ${box(o)}`)
        for (const q of all) if (q !== o) check(o.x + o.w <= q.x + 0.5 || q.x + q.w <= o.x + 0.5 || o.y + o.h <= q.y + 0.5 || q.y + q.h <= o.y + 0.5, `${at}: ${box(o)} clear of ${box(q)}`)
      }
      for (const o of all.filter((o) => o.mine && !o.touch)) for (const q of all) if (q !== o) check(o.x + o.w <= q.x + 0.5 || q.x + q.w <= o.x + 0.5 || o.y + o.h <= q.y + 0.5 || q.y + q.h <= o.y + 0.5, `${at}: ${box(o)} clear of ${box(q)}`)
      // (a tablet is not held like a phone)
      if (s.name !== 'ipad') { const far = await reach(all.filter((o) => o.mine && o.touch), s.w, s.h); check(!far.length, `${at}: within reach of a thumb: ${far}`) }
      if (SHOTS && (s.name === 'iphone-14' || s.name === 'iphone-se-bars')) await page.screenshot({ path: `${SHOTS}/${s.name}-${mode}.png` })
      if (mode === 'wheel') { await touch('touchStart', [{ x: s.w - 60, y: s.h - 60 }]); await touch('touchEnd', []); check(!(await page.evaluate(() => window.siegeLab.hud.wheelOpen)), `${at}: a tap beside the ring closes it`) }
    }
  }

  // presses, at 844 x 390
  await page.setViewportSize({ width: 844, height: 390 })
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: 47, right: 47, bottom: 21 } })
  await page.evaluate(() => window.siegeLab.side('attack'))
  await page.waitForTimeout(150)
  const before = await page.evaluate(() => { const l = window.lab.log; return JSON.stringify([l.punches, l.jumps, l.look, l.moves.length]) })
  await tap('.ebsg-card')
  await tap('.ebsg-lane')
  const o = await mid('.ebsg-order')
  await touch('touchStart', [o]); await touch('touchMove', [{ x: o.x + 24, y: o.y - 60 }]); await touch('touchEnd', [])
  check((await last()) === '{"type":"order","request":{"command":"attack-wall","squads":["a"],"target":"weak-left"}}', `an order by drag: ${await last()}`)
  await tap('.ebsg-order'); await tap('.ebsg-ring button[aria-label="Scatter"]')
  check((await last()) === '{"type":"order","request":{"command":"scatter","squads":["a"]}}', `an order by taps: ${await last()}`)
  // the other thumb is on the stick
  const stick = { id: 9, x: 130, y: 320 }
  await touch('touchStart', [stick]); await touch('touchMove', [{ ...stick, y: 270 }])
  const p = await mid('.ebsg-card')
  await touch('touchStart', [{ ...stick, y: 270 }, p]); await page.waitForTimeout(80)
  const run = await page.evaluate(() => window.lab.log.forward)
  check(run > 0.5, `the stick still runs: ${run}`)
  await touch('touchEnd', []); await page.waitForTimeout(80)
  check((await page.getAttribute('.ebsg-card', 'aria-pressed')) === 'false', 'a card answers while the stick is held')
  const n = await page.evaluate(() => window.siegeLab.actions.length)
  await tap('.ebsg-order'); await tap('.ebsg-ring button[aria-label="Shield March"]')
  check((await page.evaluate(() => window.siegeLab.actions.length)) === n && await page.evaluate(() => window.siegeLab.hud.wheelOpen), 'an order still cooling down is not given')
  await page.evaluate(() => window.siegeLab.side('defend')); await page.waitForTimeout(150)
  await tap('.ebsg-lane'); check((await last()) === '{"type":"deploy","squad":"c","lane":"right"}', `deploy: ${await last()}`)
  await tap('.ebsg-trap'); if (SHOTS) await page.screenshot({ path: `${SHOTS}/iphone-14-trap.png` })
  const lanes = await page.$$('.ebsg-lane'); const b = await lanes[1].boundingBox()
  await touch('touchStart', [{ x: b.x + 20, y: b.y + 20 }]); await touch('touchEnd', []); await page.waitForTimeout(60)
  check((await last()) === '{"type":"trap","trap":"sinkpit","lane":"center"}', `trap: ${await last()}`)
  await tap('.ebsg-stance'); check((await last()) === '{"type":"stance","stance":"sally"}', `stance: ${await last()}`)
  const after = await page.evaluate(() => { const l = window.lab.log; return JSON.stringify([l.punches, l.jumps, l.look, l.moves.length]) })
  check(before === after, `no press was also a blow or a look: ${before} ${after}`)
  await ctx.close()

  // a computer
  const pc = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
  pc.on('pageerror', (e) => check(false, `page error: ${e.message}`))
  await pc.goto(url)
  await pc.waitForFunction(() => window.siegeLab && window.lab, null, { timeout: 60000 })
  await pc.evaluate(() => window.lab.play(true))
  await pc.waitForTimeout(300)
  if (SHOTS) await pc.screenshot({ path: `${SHOTS}/desktop-attack.png` })
  const all = await pc.evaluate(measure)
  for (const o of all.filter((o) => o.mine)) for (const q of all) if (q !== o) check(o.x + o.w <= q.x + 0.5 || q.x + q.w <= o.x + 0.5 || o.y + o.h <= q.y + 0.5 || q.y + q.h <= o.y + 0.5, `computer: ${o.name} clear of ${q.name}`)
  for (const k of ['KeyI', 'BracketRight', 'KeyO', 'KeyO', 'KeyO', 'Enter']) await pc.keyboard.press(k)
  const key = await pc.evaluate(() => JSON.stringify(window.siegeLab.actions.at(-1)))
  check(key === '{"type":"order","request":{"command":"attack-wall","squads":["a"],"target":"gate"}}', `an order by keys: ${key}`)
  await browser.close()
  console.log(bad ? `${bad} wrong` : 'all good')
  process.exit(bad ? 1 : 0)
})()
