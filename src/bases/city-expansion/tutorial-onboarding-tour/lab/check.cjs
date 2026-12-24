// Plays the tour in the game's own walkable city: on a computer the whole way on foot with the keys held, on a phone by
// touch. Needs `npm run dev`. env: PORT (47321), SHOTS=<folder>. Exits 1 on a failure.
const { chromium } = require('playwright')
const { PORT = 47321, SHOTS } = process.env
const url = (f) => `http://127.0.0.1:${PORT}/src/bases/city-expansion/tutorial-onboarding-tour/lab/?faction=${f}`
let bad = 0

async function open(browser, name, faction, opts) {
  const check = (ok, what) => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${what}`) }
  const ctx = await browser.newContext({ deviceScaleFactor: SHOTS ? 2 : 1, ...opts })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => check(false, `page error: ${e.message}`))
  const ready = async () => {
    await page.waitForFunction(() => window.lab?.city.info()?.ready, null, { timeout: 120000 })
    await page.evaluate(() => { lab.city.hold(true); lab.city.run(0.1) })
  }
  await page.goto(url(faction))
  await ready()
  const run = (s, draw = false) => page.evaluate(([s, draw]) => lab.city.run(s, draw), [s, draw])
  const step = () => page.evaluate(() => lab.tour.step)
  const seen = () => page.locator('.ebtt-card').isVisible()
  const shot = async (n) => {
    if (!SHOTS) return
    await run(0.05, true)
    await page.waitForTimeout(700)
    await page.screenshot({ path: `${SHOTS}/${name}-${n}.png` })
  }
  // inside the page, its button big enough, over none of the city's buttons nor the prompt nor another line of the page
  const fits = async (what) => check(await page.evaluate(() => {
    const box = (e) => e.getBoundingClientRect()
    const c = document.querySelector('.ebtt-card')
    const r = box(c)
    const skip = c.querySelector('button')
    const free = [...document.querySelectorAll('.ebct-top button, .ebwk-prompt')].filter((e) => e.checkVisibility()).every((e) => {
      const q = box(e)
      return q.right <= r.left || q.left >= r.right || q.bottom <= r.top || q.top >= r.bottom
    })
    const tall = !skip.checkVisibility() || (box(skip).height >= 44 && box(skip).width >= 44)
    return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && c.scrollWidth <= c.clientWidth && free && tall
  }), `${what} fits`)
  return { check, ctx, page, ready, run, step, seen, shot, fits }
}

/** Walks to within `near` m of a place, round whatever stands in the way. Seconds taken, or null if it was not reached. */
const goTo = (page, x, z, near) => page.evaluate(([x, z, near]) => {
  lab.city.warp(lab.at.x, lab.at.z) // (tells the lab what stands where)
  const way = lab.route(x, z, near)
  let t = 0
  for (let i = 0; way && i < way.length; ) {
    const [wx, wz] = way[i]
    const { x: ax, z: az } = lab.at
    if (Math.hypot(wx - ax, wz - az) < 0.6) { i++; continue }
    if (t > 40) return null
    lab.city.warp(ax, az, Math.atan2(wx - ax, wz - az))
    lab.city.run(1 / 30)
    t += 1 / 30
  }
  return way && t
}, [x, z, near])

async function desktop(browser) {
  const t = await open(browser, 'desktop', 'stone', { viewport: { width: 1280, height: 800 } })
  const { check, page, step } = t
  check((await step()) === 'blacksmith' && (await t.seen()), 'a new player is shown the Blacksmith first')
  await t.fits('the start')
  await t.shot('start')
  await page.keyboard.down('Shift')
  await page.keyboard.down('w')
  let time = 0
  const spots = await page.evaluate(() => lab.spots)
  const to = (id) => page.evaluate((id) => lab.spots[id].to.reduce((a, b) => (Math.hypot(a.x - lab.at.x, a.z - lab.at.z) <= Math.hypot(b.x - lab.at.x, b.z - lab.at.z) ? a : b)), id)
  for (const [id, next] of [['blacksmith', 'marketplace'], ['marketplace', 'training'], ['training', 'gate'], ['gate', null]]) {
    const p = await to(id)
    const s = await goTo(page, p.x, p.z, 2.4)
    time += s ?? 100
    await t.run(0.3)
    check(s !== null && (await step()) === next, `walked to the ${id}: ticked`)
    if (next) await t.fits(`at the ${id}`)
    if (id === 'marketplace') await t.shot('two')
  }
  await page.keyboard.up('w')
  await page.keyboard.up('Shift')
  check(time < 60, `the whole round took ${time.toFixed(1)} s at a run`)
  check(await page.locator('.ebtt-card', { hasText: 'You know your base' }).isVisible(), 'the last words')
  await t.fits('the last words')
  await t.shot('done')
  await t.run(5.2)
  check(!(await t.seen()), 'and gone by itself')
  check((await page.evaluate(() => lab.ends.join())) === 'done', 'the host is told once')
  await page.reload()
  await t.ready()
  check(!(await t.seen()), 'stays gone after a reload')
  // the stairs count for the War Gate; so does a prompt
  for (const i of [0, 1]) {
    await page.evaluate((i) => { lab.tour.restart(); const p = lab.spots.gate.also[i]; lab.city.warp(p.x, p.z - 12, 0) }, i)
    await page.keyboard.down('w')
    const s = await goTo(page, spots.gate.also[i].x, spots.gate.also[i].z, 2.8)
    await t.run(0.4)
    await page.keyboard.up('w')
    check(s !== null && /War Gate/.test(await page.locator('.ebtt-done').allInnerTexts().then((a) => a.join())), `rampart stairs ${i + 1} count`)
    if (s === null) console.log('  stuck', await page.evaluate(() => lab.at))
  }
  await page.evaluate(() => { lab.tour.restart(); lab.city.warp(0, 2, 0); lab.tour.used('army'); lab.city.run(0.1) })
  check((await page.locator('.ebtt-done').innerText()).includes('Training Yard') && (await step()) === 'blacksmith', 'out of order is fine')
  await t.ctx.close()
}

async function phone(browser) {
  const t = await open(browser, 'phone', 'tide', { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true })
  const { check, page, step } = t
  await t.fits('the start')
  await t.shot('start')
  // a thumb that comes down on the card still looks round; on the left it walks
  const cdp = await t.ctx.newCDPSession(page)
  const touch = (type, ...p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p.map(([x, y]) => ({ x, y })) })
  const arrow = () => page.locator('.ebtt-way svg').getAttribute('style')
  const was = await arrow()
  const box = await page.locator('.ebtt-card li').first().boundingBox()
  await touch('touchStart', [box.x + 60, box.y + 12])
  await touch('touchMove', [box.x - 60, box.y + 12])
  await t.run(0.3)
  await touch('touchEnd')
  check((await arrow()) !== was, 'a drag over the card looks round, and the arrow turns with it')
  const from = await page.evaluate(() => lab.at)
  await touch('touchStart', [120, 280])
  await touch('touchMove', [120, 215])
  await t.run(1)
  await touch('touchEnd')
  const to = await page.evaluate(() => lab.at)
  check(Math.hypot(to.x - from.x, to.z - from.z) > 2, 'the left thumb walks')
  await page.evaluate(() => { const p = lab.spots.blacksmith.to[1]; lab.city.warp(p.x, p.z, 0); lab.city.run(0.5) })
  check((await step()) === 'marketplace' && (await page.locator('.ebwk-prompt').isVisible()), 'ticked with the prompt up')
  await t.fits('beside the prompt')
  await t.shot('smith')
  for (const [w, h] of [[568, 320], [667, 375], [932, 430], [320, 568], [390, 844]]) {
    await page.setViewportSize({ width: w, height: h })
    await t.fits(`${w}x${h}`)
    if (w === 390) await t.shot('upright')
  }
  await page.reload()
  await t.ready()
  check((await step()) === 'marketplace', 'goes on where it was after a reload')
  await page.locator('.ebtt-card button', { hasText: 'Skip Tour' }).tap()
  check(!(await t.seen()) && (await step()) === null, 'Skip Tour: one tap')
  await page.reload()
  await t.ready()
  check(!(await t.seen()), 'skipped for good')
  await t.ctx.close()
}

;(async () => {
  const browser = await chromium.launch()
  await Promise.all([desktop, phone].map((f) => f(browser).catch((e) => { bad++; console.log(`FAIL ${f.name}: ${e.message.split('\n').slice(0, 4).join(' | ')}`) })))
  await browser.close()
  process.exit(bad ? 1 : 0)
})()
