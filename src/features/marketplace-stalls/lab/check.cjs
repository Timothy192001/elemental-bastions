// The Daily Stall in the running game (`npm run dev` first, freshly started): found on foot, its sheet, a purchase, the
// pouch, both yards and Defend. PASS / FAIL.
// env: PORT (47321), FACTION (stone), PHONE=1 (844x390 touch) or PHONE=up (390x844), QUALITY (low), OUT=<folder> (pictures)
const { chromium } = require('playwright')
const fs = require('fs')
const env = process.env
const faction = env.FACTION || 'stone'
let bad = 0
const errors = []
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${faction}: ${what}`, ok ? '' : JSON.stringify(more)) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const touch = !!env.PHONE
  const viewport = env.PHONE === 'up' ? { width: 390, height: 844 } : touch ? { width: 844, height: 390 } : { width: 960, height: 600 }
  const page = await (await browser.newContext({ viewport, serviceWorkers: 'block', ...(touch ? { isMobile: true, hasTouch: true } : {}) })).newPage()
  page.setDefaultTimeout(120000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /THREE\.WebGLProgram|marketplace-stalls/i.test(m.text())) errors.push(m.text().slice(0, 500)) })
  await page.addInitScript(([f, q]) => {
    performance.setResourceTimingBufferSize(5000)
    if (localStorage.getItem('eb_tutorial_seen')) return
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q, reduceMotion: false }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_progression_v1', JSON.stringify({ v: 1, coins: 400 }))
  }, [faction, env.QUALITY || 'low'])
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async (f) => {
    // (the very module the game runs: the dev server gives an edited one another address)
    const url = performance.getEntriesByType('resource').map((r) => r.name).find((n) => n.includes('/marketplace-stalls/register.ts'))
    window.stalls = (await import(url ?? '/src/features/marketplace-stalls/register.ts')).default
    window.__bastions.openCity(f)
  }, faction)
  await page.waitForFunction(() => window.__bastions.cityInfo()?.ready && window.stalls.running?.market.stall, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.cityHold(true))

  const run = (s, draw = false) => page.evaluate(([s, d]) => window.__bastions.cityRun(s, d), [s, draw])
  const shot = async (n, from, to) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    if (from) await page.evaluate(([a, b]) => window.__bastions.cityView(a, b), [from, to])
    await run(0.05, true)
    await page.waitForTimeout(250)
    await page.screenshot({ path: `${env.OUT}/${faction}${env.PHONE || ''}-${n}.jpg`, type: 'jpeg', quality: 86 })
    if (from) await page.evaluate(() => window.__bastions.cityView(null))
  }
  const press = (sel) => page.locator(sel).first().click()
  const open = () => page.evaluate(() => !!window.stalls.running.sheet)
  /** How near the stall's middle one gets by running at it from the plaza. */
  const near = () => page.evaluate(() => {
    const b = window.__bastions
    b.cityWarp(-14, 0, 0)
    b.cityRun(0.4, false)
    const { at } = b.cityInfo()
    return Math.hypot(at.x + 14, at.z)
  })
  const LOOK = [[-6.2, 2.7, 3.2], [-14, 1.4, 0]]

  say('the stall is solid', (await near()) > 1, await near())
  await page.evaluate(() => window.__bastions.cityWarp(-11.4, 0, -Math.PI / 2))
  await run(0.3, true)
  const prompt = await page.locator('.ebwk-prompt').innerText()
  say('its prompt shows at the counter', /Daily Stall/.test(prompt), prompt)
  await shot('walk')
  await shot('stall', ...LOOK)
  await shot('plaza', [6, 5.5, 9], [-8, 1.5, -1])
  if (touch) await press('.ebwk-prompt')
  else {
    await page.keyboard.down('e')
    await run(0.1)
    await page.keyboard.up('e')
  }
  say('it opens the sheet', await open())

  const fits = () => page.evaluate(() => {
    const sheet = document.querySelector('.ebdm-sheet')
    const r = sheet.getBoundingClientRect()
    const box = (e) => e.getBoundingClientRect()
    const all = [...sheet.querySelectorAll('button')].filter((b) => b.offsetParent)
    const wrong = []
    if (r.top < 0 || r.left < 0 || r.right > innerWidth || r.bottom > innerHeight) wrong.push('the sheet leaves the page')
    for (const b of all) {
      const a = box(b)
      if (a.height < 43.5 || a.width < 44) wrong.push(`small: ${b.textContent} ${a.width}x${a.height}`)
      if (b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1) wrong.push(`cut: ${b.textContent}`)
      if (a.left < r.left || a.right > r.right) wrong.push(`outside: ${b.textContent}`)
      for (const c of all) if (c !== b) {
        const o = box(c)
        if (!b.closest('.ebdm-list') !== !c.closest('.ebdm-list')) continue // (the list may scroll under the rest)
        if (a.left < o.right - 1 && o.left < a.right - 1 && a.top < o.bottom - 1 && o.top < a.bottom - 1) wrong.push(`${b.textContent} over ${c.textContent}`)
      }
    }
    // nothing else of the page shows, or can be pressed, over the city
    for (const e of document.querySelectorAll('.ebct-root > *:not(canvas):not(.ebdm-layer)')) if (getComputedStyle(e).visibility !== 'hidden') wrong.push(`shows: ${e.className}`)
    const list = sheet.querySelector('.ebdm-list')
    return { wrong, scroll: list.scrollHeight - list.clientHeight }
  })
  await page.waitForTimeout(300) // (it comes in with a short move)
  const first = await fits()
  say('the sheet fits, and nothing else is on the page', !first.wrong.length, first.wrong)
  say('all six wares without scrolling', first.scroll <= 1, first)
  await run(1)
  await shot('sheet')

  const coins = () => page.evaluate(() => JSON.parse(localStorage.getItem('eb_progression_v1')).coins)
  const before = await coins()
  const card = (n) => `.ebdm-ware:nth-child(${n})`
  await press(card(1))
  await run(1)
  await shot('look')
  say('a chosen ware fits too', !(await fits()).wrong.length, await fits())
  say('looking costs nothing', (await coins()) === before)
  await press(card(6))
  const cost = Number(/\d+/.exec(await page.locator('.ebdm-main').innerText())[0])
  await press('.ebdm-main')
  say('a feast ware costs what it said', (await coins()) === before - cost, [before, cost, await coins()])
  await press(card(4))
  await press('.ebdm-main')
  const said = await page.locator('.ebdm-foot p').innerText()
  say('a supply is delivered', /delivered/.test(said), said)
  await press(card(2))
  await press('.ebdm-main')
  const worn = await page.locator(card(2)).innerText()
  say('a look is bought and worn', /Worn/.test(worn), worn)
  await run(0.5)
  await shot('bought')
  say('it still fits', !(await fits()).wrong.length, await fits())
  await press('.ebdm-tabs button:nth-child(2)')
  await press('.ebdm-ware')
  await shot('pouch')
  await press('.ebdm-main')
  say('using one closes the sheet', !(await open()))
  say('and it goes up', (await page.evaluate(() => window.stalls.running.market.stall.festoon.flying().rockets + window.stalls.running.market.stall.festoon.flying().lanterns)) > 0)
  await run(1.6)
  await shot('feast-1')
  for (const id of ['flower-rocket', 'gold-rain', 'sky-lantern']) await page.evaluate((i) => {
    const { stall, player } = window.stalls.running.market
    stall.festoon.use(i, player.x, player.z, player.yaw)
  }, id)
  await run(1.6)
  await shot('feast-2')

  await page.evaluate(() => window.__bastions.cityWarp(-11.4, 0, -Math.PI / 2))
  await run(0.3)
  if (touch) await press('.ebwk-prompt')
  else {
    await page.keyboard.down('e')
    await run(0.1)
    await page.keyboard.up('e')
  }
  await page.keyboard.press('Escape')
  say('Escape closes the sheet, not the city', !(await open()) && (await page.evaluate(() => !!window.__bastions.cityInfo())))

  await press('.ebct-views [data-do="city"]')
  await page.waitForFunction(() => window.__bastions.cityInfo().view === 'city', null, { polling: 200 })
  await run(0.3, true)
  say('solid in the Giant City', (await near()) > 1, await near())
  await shot('city', ...LOOK)
  await shot('city-plaza', [6, 5.5, 9], [-8, 1.5, -1])
  console.log(`     ${faction}: the stall`, JSON.stringify(await page.evaluate(() => {
    const out = { meshes: 0, triangles: 0, lights: 0 }
    window.stalls.running.market.stall.group.traverseVisible((o) => {
      if (o.isLight) out.lights++
      if (!o.isMesh) return
      out.meshes++
      out.triangles += ((o.geometry.index ?? o.geometry.attributes.position).count / 3) * (o.isInstancedMesh ? o.count : 1)
    })
    const { market } = window.stalls.running
    const t = performance.now()
    for (let i = 0; i < 300; i++) market.stall.update(1 / 60, 'outpost', { x: 0, z: 0 })
    return { ...out, msPerFrame: +((performance.now() - t) / 300).toFixed(3) }
  })))
  await page.evaluate(() => window.__bastions.cityDefend(true))
  await page.waitForFunction(() => window.__bastions.cityInfo().view === 'defend', null, { polling: 200 })
  await run(0.1, true)
  say('away while the walls are held', await page.evaluate(() => !window.stalls.running.market.stall.group.visible))
  await page.evaluate(() => { window.__bastions.cityDefend(false); window.__bastions.closeCity() })
  await page.waitForFunction(() => !window.stalls.running.market.stall, null, { polling: 100 })
  say('gone with the city', true)
  say('no errors', !errors.length, errors)
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e, errors); process.exit(1) })
