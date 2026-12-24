// The decorations in the running game (`npm run dev` first, freshly started): placed with the panel, seen and solid in the
// outpost, the Giant City and Defend, kept over a reload, another base bare. PASS / FAIL.
// env: PORT (47321), FACTION (stone), PHONE=1 (844x390 touch) or PHONE=up (390x844), QUALITY (low), OUT=<folder> (pictures)
const { chromium } = require('playwright')
const fs = require('fs')
const env = process.env
const faction = env.FACTION || 'stone'
const ID = 'base-customization-props'
let bad = 0
const seen = []
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${faction}: ${what}`, ok ? '' : more) }
const WANT = { 'gate-west': ['banner', 'tide'], 'gate-east': ['brazier', 'flame'], 'plaza-west': ['statue', 'gale'], 'plaza-east': ['brazier', 'stone'], 'wall-west': ['shield', 'flame'], 'wall-east': ['shield', 'tide'] }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const phone = env.PHONE ? { isMobile: true, hasTouch: true } : {}
  const viewport = env.PHONE === 'up' ? { width: 390, height: 844 } : env.PHONE ? { width: 844, height: 390 } : { width: 960, height: 600 }
  const page = await (await browser.newContext({ viewport, serviceWorkers: 'block', ...phone })).newPage()
  page.setDefaultTimeout(120000)
  const errors = seen
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /THREE\.WebGLProgram|decor|prop for/i.test(m.text())) errors.push(m.text().slice(0, 500)) })
  await page.addInitScript(([f, q]) => {
    // (the city closes itself then: a software renderer that ran out of memory, not a fault of the page)
    addEventListener('webglcontextlost', () => console.error('decor check: the graphics context was lost'), true)
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q, reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [faction, env.QUALITY || 'low'])

  const enter = async () => {
    await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
    await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
    await page.evaluate(async ([f, id]) => {
      window.decor = (await import(`/src/features/${id}/register.ts`)).decorInfo
      window.__bastions.openCity(f)
    }, [faction, ID])
    await page.waitForFunction(() => window.__bastions.cityInfo()?.ready && window.decor(), null, { polling: 200 })
    await page.evaluate(() => window.__bastions.cityHold(true))
  }
  const run = (s, draw = false) => page.evaluate(([s, d]) => window.__bastions.cityRun(s, d), [s, draw])
  const pads = (n) => page.waitForFunction((n) => window.decor()?.pads.length === n, n, { polling: 100 }).then(() => true, () => false)
  const press = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel)
  const shot = async (n, from, to) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    if (from) await page.evaluate(([a, b]) => window.__bastions.cityView(a, b), [from, to])
    await run(0.05, true)
    await page.screenshot({ path: `${env.OUT}/${faction}-${n}.jpg`, type: 'jpeg', quality: 86 })
    if (from) await page.evaluate(() => window.__bastions.cityView(null))
  }
  const GATE = [[0, 4.2, 5], [0, 3, 34]]
  /** Walks from the avenue into the statue's pad; true when stopped by it. */
  const solid = async () => page.evaluate(async () => {
    const b = window.__bastions
    b.cityWarp(7, 13, 0)
    b.cityRun(0.3, false)
    const i = b.cityInfo()
    const at = i.defense ? i.defense.on : i.at
    return Math.hypot(at.x - 7, at.z - 13)
  })

  await enter()
  say('a new base is bare', (await page.evaluate(() => window.decor().pads.length)) === 0)
  say('nothing in the way of an empty pad', (await solid()) < 0.05, await solid())
  await run(0.1, true)
  const box = await page.locator('.ebcu-open').boundingBox()
  const over = await page.evaluate(() => {
    const b = document.querySelector('.ebcu-open').getBoundingClientRect()
    return document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.className
  })
  say('the button can be pressed', box && box.height >= 44 && over === 'ebcu-open', JSON.stringify([box, over]))
  await shot('button')
  await page.locator('.ebcu-open').click()
  for (const [pad, [kind, style]] of Object.entries(WANT)) {
    await press(`[data-pad="${pad}"]`)
    if (await page.locator('.ebcu-kinds').isVisible()) await press(`[data-pick="${kind}"]`)
    await press(`.ebcu-styles [data-pick="${style}"]`)
  }
  say('six pads dressed', await pads(6), JSON.stringify(await page.evaluate(() => window.decor())))
  const fits = await page.evaluate(() => {
    const p = document.querySelector('.ebcu-panel')
    const r = p.getBoundingClientRect()
    const low = [...p.querySelectorAll('button')].filter((b) => b.offsetParent && (b.offsetHeight < 44 || b.scrollWidth > b.clientWidth + 1)).map((b) => b.textContent)
    return { in: r.top >= 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, scroll: p.scrollHeight - p.clientHeight, low }
  })
  say('the panel fits', fits.in && fits.scroll <= 1 && !fits.low.length, JSON.stringify(fits))
  for (const pad of env.OUT ? ['gate-east', 'plaza-west', 'wall-west'] : []) {
    await press(`[data-pad="${pad}"]`)
    await shot(`panel-${pad}`)
  }
  await page.keyboard.press('Escape')
  say('Escape closes the panel, not the city', await page.evaluate(() => window.decor()?.open === false && !!window.__bastions.cityInfo()))
  say('the statue is solid', (await solid()) > 0.5, await solid())
  await shot('outpost', ...GATE)

  for (const view of ['city', 'defend']) {
    if (view === 'city') await press('.ebct-views [data-do="city"]')
    else await page.evaluate(() => window.__bastions.cityDefend(true))
    await page.waitForFunction((v) => window.__bastions.cityInfo().view === v && !document.querySelector('.ebct-manning'), view, { polling: 200 })
    await run(0.1, true)
    await page.waitForTimeout(150)
    say(`all there in ${view}`, await pads(6))
    say(`solid in ${view}`, (await solid()) > 0.5, await solid())
    await shot(view, ...GATE)
    if (view === 'defend') say('no button while the raid is on', !(await page.locator('.ebcu-open').isVisible()))
  }
  await page.evaluate(() => window.__bastions.cityDefend(false))

  await enter()
  say('kept over a reload', await pads(6))
  // another base in use: seen as the city moves on after its screen
  const swap = (which) => page.evaluate(async (w) => {
    const m = await import('/src/bases/city-expansion/base-save-slots/index.ts')
    m.changeBaseSlots((s) => (w ? m.useBase(s, s.bases[0].id) : { ok: true, slots: s }))
    if (!w) {
      m.changeBaseSlots((s) => m.createBase(s, 'gale'))
      m.changeBaseSlots((s) => m.useBase(s, s.bases[1].id))
    }
  }, which)
  await swap(false)
  await page.waitForTimeout(600)
  await run(0.05, true)
  say('another base is bare', await pads(0))
  await swap(true)
  await page.waitForTimeout(600)
  await run(0.05, true)
  say('and the first one dressed again', await pads(6))
  await page.evaluate(() => window.__bastions.closeCity())
  await page.waitForFunction(() => window.decor() === null)
  say('gone with the city', true)
  say('no errors', !errors.length, errors.join('\n'))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e, seen); process.exit(1) })
