// The strip and the map in the running game (`npm run dev` first, freshly started: an edit
// while it runs leaves the page with two copies of the plugin): on each page size, in each state of the city, nothing
// of the page lies on anything else of it, and one tap sets the waypoint. PASS / FAIL for each.
// env: PORT (47321), FACTION (tide), OUT=<folder> (pictures), ONLY=844x390 (one size), PART=guide / tap / turn (all): one
// size and one part take about a minute, and a few can run side by side
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const env = process.env
const sizes = [[844, 390], [390, 844], [667, 375], [1280, 800]].filter(([w, h]) => !env.ONLY || env.ONLY === `${w}x${h}`)
const part = (p) => !env.PART || env.PART === p
let bad = 0
const OVER = '{"over":true,"done":[]}'
const PARTS = '.ebct-top button,.ebcs-open,.ebcs-near,.ebcx-strip,.ebcx-whole,.ebcx-disc,.ebnv-goal,.ebgd-hint,.ebwk-prompt,.ebct-hint:not(.gone),.ebtt-card,.ebcs-say'

async function run(browser, [width, height]) {
  const phone = Math.min(width, height) < 500
  const name = `${width}x${height}`
  const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', name, what, more) }
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', reducedMotion: 'reduce', ...(phone ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(60000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /switched off|did not come/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(([f, guide]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 900, essence: 200 } }))
    if (!localStorage.getItem('elemental-bases-onboarding-v1')) localStorage.setItem('elemental-bases-onboarding-v1', guide)
  }, [env.FACTION || 'tide', part('guide') ? '{"over":false,"done":["walk"]}' : OVER])
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async () => { window.cx = (await import('/src/features/city-minimap-compass/register.ts')).default })
  const info = () => page.evaluate(() => window.cx.hud?.info())
  const open = async () => {
    await page.evaluate(() => window.__bastions.openCity(undefined, { quality: 'low' }))
    await page.waitForFunction(() => window.__bastions.cityInfo()?.ready && window.cx.hud?.info().signs.length && document.querySelector('.ebcs-open')?.offsetParent, null, { polling: 200 })
    await page.waitForTimeout(900)
  }
  const clean = async (state) => {
    await page.waitForTimeout(350)
    const hits = await page.evaluate((q) => {
      const all = [...document.querySelectorAll(q)].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && !e.closest('.ebct-veil'))
      const box = (e) => e.getBoundingClientRect()
      const label = (e) => `${e.className || e.dataset.do || e.tagName} ${['x', 'y', 'right', 'bottom'].map((k) => Math.round(box(e)[k]))}`
      const out = all.filter((e) => box(e).x < 0 || box(e).y < 0 || box(e).right > innerWidth + 0.5 || box(e).bottom > innerHeight + 0.5).map((e) => `off the page: ${label(e)}`)
      all.forEach((a, i) => all.slice(i + 1).forEach((b) => {
        const [p, r] = [box(a), box(b)]
        if (p.x < r.right - 0.5 && r.x < p.right - 0.5 && p.y < r.bottom - 0.5 && r.y < p.bottom - 0.5) out.push(`${label(a)} x ${label(b)}`)
      }))
      // the strip's own: at least 44 px, none on another, and a finger reaches each
      const own = [...document.querySelectorAll('.ebcx-strip button,.ebcx-map button')].filter((e) => e.getClientRects().length)
      own.forEach((a, i) => {
        const p = box(a)
        if (p.width < 43.5 || p.height < 43.5) out.push(`small: ${label(a)}`)
        if (!a.contains(document.elementFromPoint(p.x + p.width / 2, p.y + p.height / 2))) out.push(`covered: ${label(a)}`)
        for (const b of own.slice(i + 1)) if (p.x < box(b).right - 0.5 && box(b).x < p.right - 0.5 && p.y < box(b).bottom - 0.5 && box(b).y < p.bottom - 0.5) out.push(`${label(a)} x ${label(b)}`)
      })
      return { out, own: own.length }
    }, PARTS)
    say(`${state}: no overlap`, !hits.out.length && hits.own === 7, hits.out.join('; ') || `${hits.own} buttons`)
    if (env.OUT) {
      fs.mkdirSync(env.OUT, { recursive: true })
      await page.screenshot({ path: path.join(env.OUT, `${name}-${state.replace(/\W+/g, '-')}.jpg`), type: 'jpeg', quality: 82 })
    }
  }
  const press = (sel) => (phone ? page.tap(sel) : page.click(sel))

  if (part('guide')) {
    await open()
    const first = await info()
    say('the guide\'s place is the objective', first.objective?.mark === 'marketplace' && !first.waypoint, JSON.stringify(first.objective))
    await clean('guide')
    await press('.ebcx-strip [data-mark="blacksmith"]')
    say('one tap on the strip', (await info()).waypoint?.placeId === 'workshop')
    await clean('guide and waypoint')
    await page.evaluate(() => { window.__bastions.closeCity(); localStorage.setItem('elemental-bases-onboarding-v1', '{"over":true,"done":[]}') })
    await page.waitForTimeout(200)
    say('it goes with the city', await page.evaluate(() => !window.cx.hud && !document.querySelector('[class*="ebcx-"],#ebcx-css')))
  }
  if (part('guide') && (part('tap') || part('turn'))) {
    await page.reload()
    await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
    await page.evaluate(async () => { window.cx = (await import('/src/features/city-minimap-compass/register.ts')).default })
  }
  if (part('tap') || part('turn')) await open()
  if (part('tap')) {
    await clean('walk')
    for (const id of ['war-gate', 'blacksmith', 'marketplace', 'training', 'wardrobe']) {
      await press(`.ebcx-strip [data-mark="${id}"]`)
      const i = await info()
      say(`ping ${id}`, i.objective?.mark === id && !!i.waypoint, i.waypoint?.name)
    }
    await clean('waypoint')
    await press('.ebcx-strip [data-mark="wardrobe"]')
    say('a second tap takes it away', !(await info()).waypoint)
    await page.evaluate(async () => (await import('/src/features/city-stations/register.ts')).default.live.open('tour'))
    await page.waitForSelector('.ebtt-card:visible')
    await press('.ebcx-strip [data-mark="training"]')
    await clean('tour')
    // the map: a sign
    const box = await page.locator('.ebcx-disc').boundingBox()
    const at = (x, y) => (phone ? page.touchscreen.tap(x, y) : page.mouse.click(x, y))
    const { signs, marks } = await info()
    const gate = signs[marks.findIndex((m) => m.id === 'war-gate')]
    await at(box.x + box.width / 2 + gate.x, box.y + box.height / 2 + gate.y)
    say('one tap on a sign of the map', (await info()).objective?.mark === 'war-gate')
  }
  if (part('turn')) {
    // where the pinged Wardrobe is, it can be opened
    await page.evaluate(() => { const m = window.cx.hud.info().marks.find((q) => q.id === 'wardrobe'); window.__bastions.cityWarp(m.x, m.z, 0) })
    say('the Wardrobe opens at its mark', await page.waitForSelector('.ebcs-near button:has-text("Wardrobe")', { timeout: 8000 }).then(() => true, () => false))
    await clean('at the wardrobe')
    // turned right round
    for (const yaw of [1.6, 3.1]) {
      await page.evaluate((y) => window.__bastions.cityWarp(0, 14, y), yaw)
      await clean(`facing ${yaw}`)
    }
    await press('.ebcx-whole')
    say('the whole map opens', await page.evaluate(() => window.__bastions.cityInfo().map.open))
    await page.keyboard.press('Escape')
    await page.click('[data-do="city"]:visible')
    await page.waitForTimeout(800)
    await clean('giant city')
    await page.click('[data-do="defend"]:visible')
    await page.waitForFunction(() => window.__bastions.cityInfo().defense, null, { polling: 200 })
    say('not in the way of the raid', await page.evaluate(() => !document.querySelector('.ebcx-strip').getClientRects().length))
  }
  say('no errors', !errors.length, [...new Set(errors)].join('\n'))
  await ctx.close()
}

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  for (const s of sizes) await run(browser, s).catch((e) => { bad++; console.log('FAIL', s.join('x'), e.message.slice(0, 400)) })
  await browser.close()
  process.exit(bad ? 1 : 0)
})()
