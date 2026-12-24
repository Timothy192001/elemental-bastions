// Plays the whole guide in the lab as a new player would, by touch on a phone and by keys on a computer: the real
// walker, picker and building screens. Needs `npm run dev`. env: PORT (47321), SHOTS=<folder>. Exits 1 on a failure.
const { chromium } = require('playwright')
const url = `http://127.0.0.1:${process.env.PORT || 47321}/src/bases/onboarding/lab/`
const { SHOTS } = process.env
let bad = 0
const PLACES = ['marketplace', 'army', 'blacksmith', 'arena', 'war-gate']
const CLOSE = { army: /^Close$/, blacksmith: /^(Leave|Close|Back)/, arena: /^(Leave|Close|Back)/, 'war-gate': /Attack/ }

async function play(browser, name, opts, touch) {
  const check = (ok, what) => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${what}`) }
  const ctx = await browser.newContext(opts)
  const page = await ctx.newPage()
  page.setDefaultTimeout(8000)
  page.on('pageerror', (e) => check(false, `page error: ${e.message}`))
  const shot = (n) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}-${n}.png` }) : null)
  const press = (loc) => (touch ? loc.tap() : loc.click())
  const step = () => page.evaluate(() => window.guideLab.guide.step)
  const until = (id) => page.waitForFunction((id) => window.guideLab.guide.step === id, id)
  // everything of the guide on the screen, its buttons big enough and not over the prompt
  const fits = async (what) => check(await page.evaluate(() => {
    const seen = (e) => e.checkVisibility()
    const boxes = [...document.querySelectorAll('.ebgd-hint, .ebgd-root button, .ebgd-pin, .ebgd-play button, .ebgd-play canvas, .ebgd-say')].filter(seen)
    const prompt = document.querySelector('.ebwk-prompt')
    const q = prompt && seen(prompt) ? prompt.getBoundingClientRect() : null
    return boxes.length > 0 && boxes.every((e) => {
      const r = e.getBoundingClientRect()
      const on = r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && e.scrollWidth <= e.clientWidth + 1
      const big = e.tagName !== 'BUTTON' || r.height >= 44
      const free = !q || e.closest('.ebgd-play') || r.right < q.left || r.left > q.right || r.bottom < q.top || r.top > q.bottom
      return on && big && free
    })
  }), `${what} fits`)

  // on the computer a squad is ready and Attack is pressed; on the phone there is none, and the gate is left
  await page.goto(url + (touch ? '' : '?squad'))
  await until('faction')
  await page.locator('.ebgd-hint').waitFor()
  await fits('faction')
  await press(page.locator('.ebgd-main', { hasText: 'Choose' }))
  await press(page.locator('.ebfp-root button').filter({ hasText: /Tide/ }).first())
  const confirm = page.locator('.ebfp-root button').filter({ hasText: /^(Choose|Play|Join|Confirm|Begin)/ })
  if (await confirm.count() && await confirm.first().isVisible()) await press(confirm.first())
  await until('walk')
  await page.waitForTimeout(300)
  await fits('walk')
  await shot('walk')

  // real hands: hold the stick or W
  if (touch) {
    const cdp = await ctx.newCDPSession(page)
    const y = opts.viewport.height * 0.7
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 120, y }] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 120, y: y - 58 }] })
    await until('marketplace')
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  } else {
    await page.keyboard.down('w')
    await until('marketplace')
    await page.keyboard.up('w')
  }
  check(true, 'walked')
  await page.waitForTimeout(1500)
  await shot('market')

  for (const zone of PLACES) {
    check((await step()) === zone, `sent to ${zone}`)
    await fits(zone)
    // (set down a step from the place: finding the way there is the player's)
    await page.evaluate((zone) => {
      const { walker, points } = window.guideLab
      const p = points.find((q) => q.zoneId === zone)
      walker.state.x = p.x
      walker.state.z = p.z - (zone === 'war-gate' ? 1.5 : 0)
    }, zone)
    if (zone === 'marketplace') { await until('army'); await page.waitForTimeout(1300); continue }
    await page.locator('.ebwk-prompt').waitFor()
    await page.waitForTimeout(150)
    await fits(`${zone} at its prompt`)
    if (zone === 'army') await shot('prompt')
    if (touch) await press(page.locator('.ebwk-prompt'))
    else await page.keyboard.press('e')
    await page.waitForFunction((z) => window.guideLab.hub.building === z, zone)
    await press(page.locator('[aria-modal="true"]:not([hidden]) button').filter({ hasText: touch && zone === 'war-gate' ? /^(Back|Cancel|Close|Leave)/ : CLOSE[zone] }).last())
    if (zone !== 'war-gate') await page.waitForTimeout(1300)
  }

  await page.locator('.ebgd-play').waitFor()
  check(true, `${touch ? 'leaving the War Gate' : 'Attack'} opens the practice siege`)
  await fits('practice')
  const order = (n) => page.locator('.ebgd-orders button').filter({ hasText: n })
  await press(order('Attack Wall'))
  await page.waitForTimeout(100)
  check(/Shield March first/.test(await page.locator('.ebgd-say').innerText()), 'the wrong order says why')
  for (const n of ['Shield March', 'Focus Turrets', 'Attack Wall', 'Follow Hero']) {
    await page.waitForFunction((n) => [...document.querySelectorAll('.ebgd-orders button')].some((b) => b.textContent === n && b.dataset.look === 'next'), n, { timeout: 20000 })
    await press(order(n))
    await page.waitForTimeout(n === 'Shield March' ? 5200 : 1500)
    await fits(n)
    await shot(n.replace(' ', '-').toLowerCase())
  }
  await page.locator('.ebgd-end').waitFor()
  await fits('the end')
  check(!(await page.locator('.ebgd-orders').isVisible()), 'only the way back is left')
  await shot('won')
  await press(page.locator('.ebgd-end'))
  await page.locator('.ebgd-hint', { hasText: 'You are ready' }).waitFor()
  await fits('last words')
  await shot('ready')
  await press(page.locator('.ebgd-main', { hasText: 'Done' }))
  await page.waitForTimeout(150)
  check(!(await page.locator('.ebgd-hint').isVisible()), 'gone')
  await page.reload()
  await page.waitForFunction(() => window.guideLab)
  await page.waitForTimeout(400)
  check(!(await page.locator('.ebgd-hint').isVisible()) && (await step()) === null, 'and stays gone after a reload')

  // again from Settings: Next, a reload in the middle, then skipped
  await page.evaluate(() => window.guideLab.guide.restart())
  await until('walk')
  await page.locator('.ebgd-hint').waitFor()
  if (touch) await press(page.locator('.ebgd-main', { hasText: 'Next' }))
  else await page.keyboard.press('n')
  await until('marketplace')
  await page.reload()
  await page.locator('.ebgd-hint', { hasText: 'Marketplace' }).waitFor()
  check(true, 'goes on where it was after a reload')
  await press(page.locator('.ebgd-hint button', { hasText: 'Skip guide' }))
  await page.reload()
  await page.waitForFunction(() => window.guideLab)
  await page.waitForTimeout(400)
  check((await step()) === null && !(await page.locator('.ebgd-hint').isVisible()), 'skipped for good')
  await ctx.close()
}

;(async () => {
  const browser = await chromium.launch()
  const scale = { deviceScaleFactor: SHOTS ? 2 : 1 }
  const run = (...a) => play(browser, ...a).catch((e) => { bad++; console.log(`FAIL ${a[0]}: ${e.message.split('\n').slice(0, 4).join(' | ')}`) })
  await Promise.all([
    run('phone', { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, ...scale }, true),
    run('desktop', { viewport: { width: 1280, height: 800 }, ...scale }, false),
  ])
  await browser.close()
  process.exit(bad ? 1 : 0)
})()
