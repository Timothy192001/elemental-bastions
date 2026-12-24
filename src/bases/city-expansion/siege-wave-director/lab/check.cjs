// The wave banner over the game's real phone controls and the siege HUD, on phones of every shape: inside the safe area,
// clear of everything else, a big enough button that a touch gets to; then real touches and keys.
// Needs `npm run dev`. env: PORT (47321), SHOTS=<folder>, ALL=1. Exits 1 when something is wrong. About 20 s.
const { chromium } = require('playwright')
const { SCREENS } = require('../../../../../tools/shots/phone-common.cjs')
const url = `http://127.0.0.1:${process.env.PORT || 47321}/src/bases/city-expansion/siege-wave-director/lab/?side=defend&still`
const SHOTS = process.env.SHOTS
let bad = 0
const check = (ok, what) => { if (!ok) bad++; if (!ok || process.env.ALL) console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`) }

const measure = () => {
  const out = []
  const add = (name, el, mine) => {
    const r = el.getBoundingClientRect()
    if (r.width < 3 || !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return
    out.push({ name, mine, x: r.left, y: r.top, w: r.width, h: r.height })
  }
  for (const b of document.querySelectorAll('button')) {
    if (b.closest('.ebwv-root')) continue
    const row = b.closest('.ebsg-squads')
    if (row && b.getBoundingClientRect().right > row.getBoundingClientRect().right + 1) continue
    add(b.getAttribute('aria-label') || b.id || b.textContent.trim(), b, false)
  }
  for (const q of ['.ebsg-map', '.ebsg-status', '#vitals', '.ebe-stam']) { const e = document.querySelector(q); if (e) add(q, e, false) }
  for (const q of ['.ebwv-next', '.ebwv-now', '.ebwv-flash']) { const e = document.querySelector(q); if (e) add(q, e, true) }
  const b = document.querySelector('.ebwv-next button')
  const r = b.getBoundingClientRect()
  const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
  const next = document.querySelector('.ebwv-next')
  return { out, button: { w: r.width, h: r.height, hit: at === b || b.contains(at) }, wide: next.scrollWidth > next.clientWidth + 1 }
}
const clear = (o, q) => o.x + o.w <= q.x + 0.5 || q.x + q.w <= o.x + 0.5 || o.y + o.h <= q.y + 0.5 || q.y + q.h <= o.y + 0.5
const box = (o) => `${o.name} [${[o.x, o.y, o.w, o.h].map(Math.round)}]`
// the waves with the most to say, and the fight itself
const VIEWS = [['first', 1, 'breather', 1], ['host', 5, 'breather', 1], ['champion', 6, 'breather', 1], ['boss', 6, 'boss', 0.2], ['wave', 3, 'assault', 0.5], ['fight', 3, 'assault', 4]]

function look(all, at, s) {
  const mine = all.out.filter((o) => o.mine)
  check(mine.length > 0, `${at}: something is shown`)
  for (const o of mine) {
    check(o.x >= s.inset.left - 0.6 && o.x + o.w <= s.w - s.inset.right + 0.6 && o.y >= 0 && o.y + o.h <= s.h - s.inset.bottom + 0.6, `${at}: inside the safe area: ${box(o)}`)
    for (const q of all.out) if (!q.mine) check(clear(o, q), `${at}: ${box(o)} clear of ${box(q)}`)
  }
}

;(async () => {
  const browser = await chromium.launch()
  const phone = async () => {
    const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
    const page = await ctx.newPage()
    page.on('pageerror', (e) => check(false, `page error: ${e.message}`))
    const cdp = await ctx.newCDPSession(page)
    await page.goto(url)
    await page.waitForFunction(() => window.waveLab && window.siegeLab && window.lab, null, { timeout: 60000 })
    await page.evaluate(() => window.lab.play(true))
    return { page, cdp }
  }
  // three pages share the screens
  const screens = [...SCREENS]
  await Promise.all([0, 1, 2].map(async () => {
    const { page, cdp } = await phone()
    for (let s; (s = screens.shift());) {
      await page.setViewportSize({ width: s.w, height: s.h })
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: s.inset })
      for (const [name, n, phase, after] of VIEWS) {
        await page.evaluate(([n, phase, after]) => { waveLab.reset(8); waveLab.to(n, phase); waveLab.run(after) }, [n, phase, after])
        await page.waitForTimeout(350)
        const all = await page.evaluate(measure)
        look(all, `${s.name} ${name}`, s)
        if (phase === 'breather') check(all.button.w >= 46 && all.button.h >= 44 && all.button.hit && !all.wide, `${s.name} ${name}: the button ${JSON.stringify(all.button)}, nothing cut off`)
        if (SHOTS && ['iphone-14', 'iphone-se-bars', 'small-android'].includes(s.name)) await page.screenshot({ path: `${SHOTS}/${s.name}-${name}.png` })
      }
    }
  }))

  // presses, with the other thumb on the stick
  const { page, cdp } = await phone()
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: 47, right: 47, bottom: 21 } })
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p) => ({ id: p.id ?? 1, x: p.x, y: p.y })) })
  const mid = () => page.evaluate(() => { const r = document.querySelector('.ebwv-next button').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })
  const state = () => page.evaluate(() => { const l = window.lab.log; return JSON.stringify([l.punches, l.jumps, l.look, l.moves.length]) })
  const called = () => page.evaluate(() => waveLab.called)
  await page.evaluate(() => { waveLab.reset(5); waveLab.run(1) })
  await page.waitForTimeout(350)
  const before = await state()
  const p = await mid()
  await touch('touchStart', [p]); await touch('touchMove', [{ x: p.x + 40, y: p.y }]); await touch('touchEnd', [])
  check((await called()) === 0, 'a finger that slides away presses nothing')
  const stick = { id: 9, x: 130, y: 300 }
  await touch('touchStart', [stick]); await touch('touchMove', [{ ...stick, y: 260 }])
  await touch('touchStart', [{ ...stick, y: 260 }, p]); await touch('touchEnd', [{ ...stick, y: 260 }]); await touch('touchEnd', [])
  check((await called()) === 1, `one press while the stick is held: ${await called()}`)
  check(before === (await state()), 'no press was also a blow or a look')
  await page.evaluate(() => waveLab.run(0.1))
  check(await page.evaluate(() => waveLab.director.phase === 'assault' && document.querySelector('.ebwv-next').hidden), 'the wave comes and the warning goes')

  const pc = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
  pc.on('pageerror', (e) => check(false, `page error: ${e.message}`))
  await pc.goto(url)
  await pc.waitForFunction(() => window.waveLab && window.siegeLab && window.lab, null, { timeout: 60000 })
  await pc.evaluate(() => window.lab.play(true))
  for (const [name, n, phase, after] of VIEWS) {
    await pc.evaluate(([n, phase, after]) => { waveLab.reset(8); waveLab.to(n, phase); waveLab.run(after) }, [n, phase, after])
    await pc.waitForTimeout(350)
    look(await pc.evaluate(measure), `computer ${name}`, { w: 1280, h: 800, inset: { left: 0, right: 0, bottom: 0 } })
    if (SHOTS) await pc.screenshot({ path: `${SHOTS}/computer-${name}.png` })
  }
  await pc.evaluate(() => { waveLab.reset(5); waveLab.run(1) })
  await pc.keyboard.press('Enter')
  check((await pc.evaluate(() => waveLab.called)) === 1, 'Enter calls the wave')
  await pc.evaluate(() => { waveLab.reset(5); waveLab.run(1); document.querySelector('.ebwv-next button').focus() })
  await pc.keyboard.press('Enter')
  check((await pc.evaluate(() => waveLab.called)) === 2, 'Enter on the button calls it once')
  await pc.evaluate(() => { waveLab.run(1); document.activeElement.blur() })
  await pc.keyboard.press('Enter')
  check((await pc.evaluate(() => waveLab.called)) === 2, 'Enter does nothing during a wave')
  await browser.close()
  console.log(bad ? `${bad} wrong` : 'all good')
  process.exit(bad ? 1 : 0)
})()
