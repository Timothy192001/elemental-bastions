// The HUD on phones of every shape (upright too) and a computer: inside the safe area, clear of the thumbs, no pill cut
// short; touches go through all but the badge; floats join, end and leave nothing behind; what happened under a panel is
// shown after it. Needs `npm run dev`. env: PORT (47321), SHOTS=<folder>, ALL=1. Exits 1 when something is wrong.
const { chromium } = require('playwright')
const { SCREENS } = require('../../../../../tools/shots/phone-common.cjs')
const url = `http://127.0.0.1:${process.env.PORT || 47321}/src/bases/city-expansion/base-economy-hud/lab/`
const { SHOTS } = process.env
const none = { top: 0, left: 0, right: 0, bottom: 0 }
const ALL = [...SCREENS, { name: 'upright', w: 390, h: 844, inset: { ...none, top: 47, bottom: 34 } }, { name: 'upright-small', w: 320, h: 568, inset: none }]
let bad = 0
const check = (ok, what) => { if (!ok) bad++; if (!ok || process.env.ALL) console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`) }

;(async () => {
  const browser = await chromium.launch()
  const watch = (page) => page.on('pageerror', (e) => check(false, `page error: ${e.message}`))
  const phone = async () => {
    const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
    const page = await ctx.newPage()
    watch(page)
    await page.goto(`${url}?city=1`)
    await page.waitForFunction(() => window.lab)
    return { ctx, page, cdp: await ctx.newCDPSession(page) }
  }
  const screen = async ({ page, cdp }, s) => {
    await page.setViewportSize({ width: s.w, height: s.h })
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: s.inset })
    // the widest numbers there are
    await page.evaluate(() => window.lab.set({ gold: 99_900, stone: 99_900, timber: 9_999, elementalShards: 88_800 }))
    await page.waitForTimeout(700)
    const m = await page.evaluate(() => {
      const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width } }
      return {
        parts: [...document.querySelectorAll('.ebeh-strip>*')].map((e) => ({ ...box(e), name: e.className, cut: e.scrollWidth > e.clientWidth + 1 })),
        row: box(document.querySelector('.ebct-top button')), texts: [...document.querySelectorAll('.ebeh-value')].map((e) => e.textContent),
      }
    })
    check(m.texts.join() === '99.9K,99.9K,9,999,88.8K', `${s.name}: numbers ${m.texts}`)
    m.parts.forEach((p, i) => {
      check(p.l >= s.inset.left && p.r <= s.w - s.inset.right && p.t >= s.inset.top, `${s.name}: ${p.name} in the safe area ${JSON.stringify(p)}`)
      check(!p.cut, `${s.name}: ${p.name} not cut short`)
      check(p.t >= m.row.b, `${s.name}: ${p.name} under the city's top row`)
      check(p.b <= s.h * 0.3, `${s.name}: ${p.name} in the top of the picture (${p.b} of ${s.h})`)
      check(i === 0 || p.l >= m.parts[i - 1].r, `${s.name}: ${p.name} clear of its neighbour`)
    })
    const c = m.parts[0]
    const before = await page.evaluate(() => window.lab.counts())
    await page.touchscreen.tap((c.l + c.r) / 2, c.b + 4)
    const p = m.parts[2]
    await page.touchscreen.tap((p.l + p.r) / 2, (p.t + p.b) / 2)
    const after = await page.evaluate(() => window.lab.counts())
    check(after.presses === before.presses + 1, `${s.name}: the badge takes a touch, also just under it`)
    check(after.fieldTouches === before.fieldTouches + 1, `${s.name}: a touch on a pill reaches the field`)
    // every float and the line under them stay on the page
    await page.evaluate(() => { window.lab.set(Object.assign(window.lab.held, { gold: 500, stone: 300, timber: 200, elementalShards: 40 })); window.lab.acts.Siege(); window.lab.acts.Upgrade() })
    await page.waitForTimeout(500)
    const out = await page.evaluate(() => [...document.querySelectorAll('.ebeh-float,.ebeh-why')].map((e) => { const r = e.getBoundingClientRect(); return [e.textContent, r.left, r.right, r.bottom] }))
    check(out.length === 7, `${s.name}: six floats and why (${out.length})`)
    for (const [t, l, r, b] of out) check(l >= 0 && r <= s.w && b < s.h * 0.55, `${s.name}: ${t} on the page ${l} ${r} ${b}`)
    if (SHOTS && ['iphone-14', 'upright', 'upright-small'].includes(s.name)) await page.screenshot({ path: `${SHOTS}/${s.name}.png` })
    await page.waitForTimeout(2100)
    check((await page.evaluate(() => document.querySelector('.ebeh-floats').childElementCount)) === 0, `${s.name}: nothing left behind`)
  }
  // (four pages side by side: most of the time is spent waiting for floats to end)
  const queue = [...ALL]
  await Promise.all([0, 1, 2, 3].map(async () => {
    const p = await phone()
    for (let s; (s = queue.shift()); ) await screen(p, s)
    await p.ctx.close()
  }))

  const { ctx, page } = await phone()
  // much at once adds up in one float
  const joined = await page.evaluate(() => { window.lab.held.gold = 0; window.lab.set({ gold: 0 }); for (let i = 0; i < 8; i++) window.lab.acts.Market(); return [...document.querySelectorAll('.ebeh-float')].map((e) => e.textContent) })
  check(joined.join() === '+360', `eight sales are one float: ${joined}`)
  // a panel over the city
  const under = await page.evaluate(() => { const l = window.lab; l.hud.setVisible(false); l.acts.Siege(); l.acts.Upgrade(); l.acts.Level(); return document.querySelectorAll('.ebeh-float').length })
  check(under === 0, 'nothing floats under a panel')
  await page.evaluate(() => window.lab.hud.setVisible(true))
  await page.waitForTimeout(500)
  const first = await page.evaluate(() => document.querySelector('.ebeh-why')?.textContent)
  await page.waitForTimeout(600)
  const second = await page.evaluate(() => document.querySelector('.ebeh-why')?.textContent)
  check(first === 'Siege defended' && second === 'Outer Walls Lv 2', `shown after it, one by one: ${first}, ${second}`)
  check((await page.evaluate(() => window.lab.hud.cityTier)) === 2, 'the city level too')
  // one that is not kept
  await page.evaluate(() => window.lab.set({ stone: null, timber: null }))
  check((await page.locator('.ebeh-pill:visible').count()) === 2, 'a resource that is not kept has no pill')
  await page.evaluate(() => window.lab.hud.destroy())
  check((await page.evaluate(() => document.querySelectorAll('[class^=ebeh]').length)) === 0, 'destroy takes it off the page')
  await ctx.close()

  const desk = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  watch(desk)
  for (const [f, level] of [['stone', 1], ['tide', 5], ['flame', 3], ['gale', 4]]) {
    await desk.goto(`${url}?city=1&faction=${f}&level=${level}`)
    await desk.waitForFunction(() => window.lab)
    await desk.evaluate(() => window.lab.acts.Caravan())
    await desk.waitForTimeout(500)
    if (SHOTS) await desk.screenshot({ path: `${SHOTS}/desk-${f}.png` })
  }
  await desk.goto(`${url}?still=1`)
  await desk.waitForFunction(() => window.lab)
  const calm = await desk.evaluate(async () => {
    const at = () => { const r = document.querySelector('.ebeh-float').getBoundingClientRect(); return r.top }
    window.lab.acts.Market()
    const a = at()
    const n = document.querySelector('.ebeh-value').textContent
    await new Promise((r) => setTimeout(r, 400))
    return { moved: Math.abs(at() - a), n }
  })
  check(calm.moved < 0.5 && calm.n === '685', `Reduce Motion: floats stand, numbers do not run ${JSON.stringify(calm)}`)
  await browser.close()
  console.log(bad ? `${bad} wrong` : 'base economy hud: all right')
  process.exit(bad ? 1 : 0)
})()
