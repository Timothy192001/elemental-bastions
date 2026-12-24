// Opens the lab and checks, on phones of every shape, upright too, and a computer: map and strip inside the safe area and
// clear of each other, the toggle at least 44 px and hit by a real touch that does not also turn the view; then the
// markers' fade, the siege, the strip's modes and that a grown city compiles nothing new. About 20 s.
// Needs `npm run dev`. env: PORT (47321), SHOTS=<folder>. Exits 1 when something is wrong.
const { chromium } = require('playwright')
const { SCREENS } = require('../../../../../tools/shots/phone-common.cjs')
const url = `http://127.0.0.1:${process.env.PORT || 47321}/src/bases/city-expansion/city-minimap-waypoints/lab/`
const SHOTS = process.env.SHOTS
let bad = 0
const check = (ok, what) => { if (!ok) bad++; if (!ok || process.env.ALL) console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`) }
const ALL = [...SCREENS, { name: 'upright', w: 390, h: 844, inset: { top: 47, left: 0, right: 0, bottom: 34 } }, { name: 'upright-small', w: 320, h: 568, inset: { top: 0, left: 0, right: 0, bottom: 0 } }]

;(async () => {
  const browser = await chromium.launch()
  const watch = (page) => page.on('pageerror', (e) => check(false, `page error: ${e.message}`)).on('console', (m) => m.type() === 'error' && !/favicon|404/.test(m.text()) && check(false, m.text()))
  const phone = async () => {
    const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
    const page = await ctx.newPage()
    const cdp = await ctx.newCDPSession(page)
    watch(page)
    await page.goto(`${url}?auto=0`)
    await page.waitForFunction(() => window.lab, null, { timeout: 60000 })
    for (const s of ALL) {
      await page.setViewportSize({ width: s.w, height: s.h })
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: s.inset })
      await page.waitForFunction((w) => innerWidth === w, s.w)
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
      for (const open of [true, false]) {
        const m = await page.evaluate((o) => {
          window.lab.nav.toggle(o)
          const box = (q) => { const r = document.querySelector(q).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height } }
          return { map: box('.ebwm-map'), bar: box('.ebwm-bar') }
        }, open)
        const at = `${s.name} ${open ? 'open' : 'closed'}`
        for (const [k, b] of Object.entries(m)) check(b.l >= s.inset.left && b.t >= s.inset.top && b.r <= s.w - s.inset.right && b.b <= s.h - s.inset.bottom, `${at}: ${k} inside the safe area ${JSON.stringify(b)}`)
        check(m.map.l >= m.bar.r || m.map.t >= m.bar.b, `${at}: map clear of the strip`)
        check(m.map.w >= 44 && m.map.h >= 44, `${at}: toggle ${m.map.w} px`)
        const before = await page.evaluate(() => [window.lab.nav.isOpen, window.lab.drags()])
        await page.touchscreen.tap(m.map.l + m.map.w / 2, m.map.t + m.map.h / 2)
        const after = await page.evaluate(() => [window.lab.nav.isOpen, window.lab.drags()])
        check(before[0] !== after[0], `${at}: a touch toggles it`)
        check(before[1] === after[1], `${at}: and does not turn the view`)
      }
    }
    if (SHOTS) {
      await page.setViewportSize({ width: 844, height: 390 })
      await page.evaluate(() => { window.lab.nav.toggle(true); window.lab.setSiege(true, true) })
      await page.waitForTimeout(100)
      await page.evaluate(() => window.lab.run(1))
      await page.screenshot({ path: `${SHOTS}/phone-siege.png` })
    }
    await ctx.close()
  }
  const computer = async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
    watch(page)
    await page.goto(`${url}?auto=0&faction=flame`)
    await page.waitForFunction(() => window.lab, null, { timeout: 60000 })
    const shot = async (n) => SHOTS && page.screenshot({ path: `${SHOTS}/${n}.png` })
    const run = (s, at) => page.evaluate(([s, at]) => { Object.assign(window.lab.me, at); return window.lab.run(s) }, [s, at ?? {}])
    const first = await run(1, { x: 0, z: 2, camYaw: 0, yaw: 0 })
    await shot('starter')
    check(first.shows.workshop > 0.9, `a far marker shows (${first.shows.workshop})`)
    const spot = await page.evaluate(async () => {
      const { planFromLayout } = await import('/src/bases/city-expansion/city-minimap-waypoints/index.ts')
      const { starterBaseLayout } = await import('/src/bases/layout/index.ts')
      const { x, z } = planFromLayout(starterBaseLayout('flame', 1)).stations.find((s) => s.kind === 'blacksmith')
      return { x, z: z - 3 }
    })
    const close = await run(1.5, spot)
    check(close.shows.workshop < 0.01, `it is gone close by (${close.shows.workshop})`)
    await page.evaluate(() => window.lab.setSiege(true, true))
    const war = await run(1.5, { x: 0, z: 2 })
    check(war.shows.workshop < 0.01 && war.shows['war-gate'] > 0.9, 'in a siege only the ways to the fight are marked')
    check(await page.locator('.ebwm-bar').getAttribute('aria-label') === 'Breach', 'the strip points at the breach')
    await shot('starter-siege')
    const strip = () => page.locator('.ebwm-bar').isVisible()
    await page.evaluate(() => { window.lab.nav.setCompass('siege'); window.lab.setSiege(false); window.lab.run(0.1) })
    check(!(await strip()), 'compass "siege" is away in peace')
    await page.evaluate(() => { window.lab.setSiege(true); window.lab.run(0.1) })
    check(await strip(), 'and there in a siege')
    await page.evaluate(() => { window.lab.nav.setCompass('always'); window.lab.setSiege(false); window.lab.city('giant') })
    const giant = await run(1, { x: 0, z: -10, camYaw: 0.5, yaw: 0.2 })
    check(giant.programs === first.programs, `a grown city compiles nothing new (${first.programs}, ${giant.programs})`)
    await shot('giant')
    const calls = await page.evaluate(() => { const a = window.lab.run(0.02).calls; window.lab.nav.setVisible(false); return a - window.lab.run(0.02).calls })
    check(calls === 4, `the markers take ${calls} draw calls`)
    const cost = await page.evaluate(() => {
      const { nav, me } = window.lab
      nav.setVisible(true)
      const t = performance.now()
      for (let i = 0; i < 600; i++) nav.update(1 / 60, { ...me, camYaw: i * 0.01, siege: null })
      return (performance.now() - t) / 600
    })
    console.log(`update: ${cost.toFixed(3)} ms a frame here`)
    await page.evaluate(() => window.lab.nav.dispose())
    check(await page.locator('.ebwm-root, #ebwm-css').count() === 0, 'dispose leaves nothing on the page')
    await page.close()
  }
  await Promise.all([phone(), computer()])
  await browser.close()
  console.log(bad ? `${bad} failed` : 'city minimap lab: all fine')
  process.exit(bad ? 1 : 0)
})()
