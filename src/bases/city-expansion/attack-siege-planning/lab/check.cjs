// The planning map on real screens: everything inside the safe area, nothing cut off or over something else, every button
// at least 44 px and hit in its middle; then a plan by taps, by a dragging finger, on the map and by keys.
// Needs `npm run dev`. env: PORT (47321), SHOTS=<folder>. Exits 1 when something is wrong.
const { chromium } = require('playwright')
const { SCREENS } = require('../../../../../tools/shots/phone-common.cjs')
const url = `http://127.0.0.1:${process.env.PORT || 47321}/src/bases/city-expansion/attack-siege-planning/lab/`
const SHOTS = process.env.SHOTS
let bad = 0
const check = (ok, what) => { if (!ok) bad++; if (!ok || process.env.ALL) console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`) }

const measure = () => [...document.querySelectorAll('.ebap-root button, .ebap-foot p, .ebap-head h2, .ebap-map')].map((el) => {
  const r = el.getBoundingClientRect()
  const box = el.closest('.ebap-chips')?.getBoundingClientRect()
  // a chip scrolled out of its row is not on the screen
  if (box && (r.right > box.right + 1 || r.bottom > box.bottom + 1)) return null
  const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
  return { name: el.getAttribute('aria-label') || el.textContent.trim() || el.className, button: el.tagName === 'BUTTON', x: r.left, y: r.top, w: r.width, h: r.height, hit: t === el || el.contains(t), cut: el.scrollWidth > el.clientWidth + 1 || [...el.querySelectorAll('b')].some((b) => b.scrollWidth > b.clientWidth + 1) }
}).filter(Boolean)

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
  const page = await ctx.newPage()
  const cdp = await ctx.newCDPSession(page)
  page.on('pageerror', (e) => check(false, `page error: ${e.message}`))
  await page.goto(url)
  await page.waitForFunction(() => window.planLab)
  for (const s of SCREENS) {
    await page.setViewportSize({ width: s.w, height: s.h })
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: s.inset })
    await page.waitForTimeout(120)
    const all = await page.evaluate(measure)
    for (const o of all) {
      const box = `${s.name}: ${o.name} [${[o.x, o.y, o.w, o.h].map(Math.round)}]`
      check(o.x >= s.inset.left - 0.6 && o.x + o.w <= s.w - s.inset.right + 0.6 && o.y >= s.inset.top - 0.6 && o.y + o.h <= s.h - s.inset.bottom + 0.6, `${box} inside the safe area`)
      if (!o.button) continue
      check(o.w >= 43.9 && o.h >= 43.9, `${box} big enough`)
      check(o.hit, `${box} can be pressed`)
      check(!o.cut, `${box} not cut off`)
      for (const q of all) if (q !== o) check(o.x + o.w <= q.x + 0.5 || q.x + q.w <= o.x + 0.5 || o.y + o.h <= q.y + 0.5 || q.y + q.h <= o.y + 0.5, `${box} clear of ${q.name}`)
    }
    if (SHOTS && ['iphone-14', 'iphone-se-bars'].includes(s.name)) await page.screenshot({ path: `${SHOTS}/${s.name}.png` })
  }

  // by touch, at 844 x 390
  await page.setViewportSize({ width: 844, height: 390 })
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: 47, right: 47, bottom: 21 } })
  const plan = () => page.evaluate(() => window.planLab.map.plan)
  const says = () => page.textContent('.ebap-foot p')
  const mid = (q) => page.evaluate((q) => { const r = document.querySelector(q).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } }, q)
  const tap = async (q) => { const p = await mid(q); await page.touchscreen.tap(p.x, p.y); await page.waitForTimeout(30) }
  await tap('[data-key=clear]')
  check(Object.keys((await plan()).posts).length === 0, 'Clear empties the roads')
  await tap('[data-key=go]')
  check(/at least one squad/.test(await says()) && await page.isVisible('.ebap-root'), `Attack says why not: ${await says()}`)
  await tap('[data-key=squad-1]'); await tap('[data-key=lane-left]')
  check((await plan()).posts['squad-1'] === 'left', 'a squad by taps')
  await tap('[data-key=squad-2]'); await tap('.ebap-live rect[data-lane=center]')
  check((await plan()).posts['squad-2'] === 'center', 'a squad by a tap on the map')
  const drag = async (from, to) => {
    const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [p] : [] })
    await touch('touchStart', from)
    for (let i = 1; i <= 8; i++) await touch('touchMove', { x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 })
    await touch('touchEnd'); await page.waitForTimeout(60)
  }
  await drag(await mid('[data-key=squad-3]'), await mid('[data-drop=right] .ebap-chips'))
  check((await plan()).posts['squad-3'] === 'right', `a squad by dragging it up: ${JSON.stringify(await plan())}`)
  await drag(await mid('[data-key=squad-3]'), await mid('.ebap-camp .ebap-chips'))
  check(!(await plan()).posts['squad-3'], 'and back to camp')
  check(!(await page.$('.ebap-ghost')), 'nothing is left in the air')
  await page.setViewportSize({ width: 640, height: 360 }); await page.waitForTimeout(100)
  const row = await mid('[data-key=squad-4]')
  await drag(row, { x: row.x - 90, y: row.y - 4 })
  check(await page.evaluate(() => document.querySelector('.ebap-camp .ebap-chips').scrollLeft > 40) && !(await plan()).posts['squad-4'], 'a full camp row is pushed along')
  // (the browser takes a tap right after a swipe for the end of its fling)
  await page.setViewportSize({ width: 844, height: 390 }); await page.waitForTimeout(700)
  await tap('[data-key=ram-1]'); await tap('[data-key=lane-left]')
  check(/ram is for the War Gate/.test(await says()), `a refusal in words: ${await says()}`)
  await tap('[data-key=lane-center]')
  check((await plan()).posts['ram-1'] === 'center', 'the ram to the Gate Road')
  await tap('[data-section=weak-right]')
  check((await plan()).lanes.center.target === 'weak-right' && !(await plan()).posts['ram-1'], `a target on the map; the ram goes home: ${await says()}`)
  await tap('[data-key=target-center]'); await tap('[data-key=march-left]'); await tap('[data-goal=forge]')
  const p = await plan()
  check(p.lanes.center.target === 'weak-left' && p.lanes.left.march === 'rush' && p.inner === 'forge', `target, march and goal: ${JSON.stringify(p)}`)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/phone-plan.png` })
  await tap('[data-key=go]')
  const end = await page.evaluate(() => window.planLab.ended.at(-1))
  check(end?.deployment?.lanes.length === 2 && await page.isHidden('.ebap-root'), 'Attack hands over the plan')
  await page.evaluate((p) => window.planLab.open(p), end.plan)
  check(JSON.stringify(await plan()) === JSON.stringify(end.plan), 'a saved plan opens as it was')
  // upright: it scrolls, but never sideways
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(100)
  check(await page.evaluate(() => { const r = document.querySelector('.ebap-root'); return r.scrollWidth <= r.clientWidth }), 'upright: nothing sticks out')
  check(await page.evaluate(() => { const b = document.querySelector('.ebap-go'), r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) && document.querySelector('.ebap-camp').getBoundingClientRect().bottom <= document.querySelector('.ebap-foot').getBoundingClientRect().top }), 'upright: the camp and Attack are in sight')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/upright.png` })
  await ctx.close()

  // a computer
  const pc = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
  pc.on('pageerror', (e) => check(false, `page error: ${e.message}`))
  await pc.goto(`${url}?own=tide&foe=flame&level=8`)
  await pc.waitForFunction(() => window.planLab)
  if (SHOTS) await pc.screenshot({ path: `${SHOTS}/desktop.png` })
  await pc.evaluate(() => { window.leaked = 0; window.addEventListener('keydown', () => window.leaked++) })
  await pc.click('[data-key=clear]')
  await pc.focus('[data-key=squad-4]')
  for (const k of ['Enter', '3']) await pc.keyboard.press(k)
  const post = () => pc.evaluate(() => window.planLab.map.plan?.posts['squad-4'])
  check((await post()) === 'right', 'a squad by keys')
  check((await pc.evaluate(() => document.activeElement.dataset.key)) === 'squad-4', 'the focus stays on it')
  await pc.keyboard.press('Enter'); await pc.keyboard.press('Escape')
  check(await pc.isVisible('.ebap-root'), 'Escape lets go first')
  await pc.keyboard.press('Enter'); await pc.keyboard.press('0')
  check((await post()) === undefined, 'and 0 is the camp')
  for (let i = 0; i < 40; i++) await pc.keyboard.press('Tab')
  check(await pc.evaluate(() => !!document.activeElement.closest('.ebap-root')), 'Tab stays inside')
  check((await pc.evaluate(() => window.leaked)) === 0, 'no key gets through to the game')
  await pc.keyboard.press('Escape')
  check(await pc.isHidden('.ebap-root'), 'then leaves')
  await browser.close()
  console.log(bad ? `${bad} wrong` : 'all good')
  process.exit(bad ? 1 : 0)
})()
