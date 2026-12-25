// The Chronicle in the running game (`npm run dev` first, freshly started): found on foot, its sheet, every page, the
// Coins, a second visit, both yards and Defend. PASS / FAIL.
// env: PORT (47321), FACTION (stone), PHONE=1 (844x390 touch) or PHONE=up (390x844), QUALITY (low), OUT=<folder> (pictures)
const { chromium } = require('playwright')
const fs = require('fs')
const env = process.env
const faction = env.FACTION || 'stone'
let bad = 0
const errors = []
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${faction}${env.PHONE ? ` phone ${env.PHONE}` : ''}: ${what}`, ok ? '' : JSON.stringify(more)) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const touch = !!env.PHONE
  const viewport = env.PHONE === 'up' ? { width: 390, height: 844 } : touch ? { width: 844, height: 390 } : { width: 960, height: 600 }
  const page = await (await browser.newContext({ viewport, serviceWorkers: 'block', ...(touch ? { isMobile: true, hasTouch: true } : {}) })).newPage()
  page.setDefaultTimeout(60000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /THREE\.WebGLProgram|city-tavern-lore/i.test(m.text())) errors.push(m.text().slice(0, 500)) })
  await page.addInitScript(([f, q]) => {
    performance.setResourceTimingBufferSize(5000)
    if (localStorage.getItem('eb_tutorial_seen')) return
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q, reduceMotion: false }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_progression_v1', JSON.stringify({ v: 1, coins: 40 }))
  }, [faction, env.QUALITY || 'low'])
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async (f) => {
    // (the very module the game runs: the dev server gives an edited one another address)
    const url = performance.getEntriesByType('resource').map((r) => r.name).find((n) => n.includes('/city-tavern-lore/register.ts'))
    window.lore = (await import(url ?? '/src/features/city-tavern-lore/register.ts')).default
    window.__bastions.openCity(f)
  }, faction)
  await page.waitForFunction(() => window.__bastions.cityInfo()?.ready && window.lore.running?.city.board, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.cityHold(true))

  const run = (s, draw = false) => page.evaluate(([s, d]) => window.__bastions.cityRun(s, d), [s, draw])
  const shot = async (n, from, to) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    if (from) await page.evaluate(([a, b]) => window.__bastions.cityView(a, b), [from, to])
    await run(0.05, true)
    await page.waitForTimeout(200)
    await page.screenshot({ path: `${env.OUT}/${faction}${env.PHONE || ''}-${n}.jpg`, type: 'jpeg', quality: 86 })
    if (from) await page.evaluate(() => window.__bastions.cityView(null))
  }
  const press = (sel) => page.locator(sel).first().click()
  const open = () => page.evaluate(() => !!window.lore.running.sheet)
  const coins = () => page.evaluate(() => JSON.parse(localStorage.getItem('eb_progression_v1')).coins)
  /** How near the board's middle one gets by running at it, a step from it on every side. */
  const near = () => page.evaluate(() => {
    const b = window.__bastions
    b.cityWarp(4.6, 16.6, Math.PI / 2)
    b.cityRun(0.1, false)
    b.cityWarp(7, 16.6, 0)
    b.cityRun(0.4, false)
    const { at } = b.cityInfo()
    return Math.hypot(at.x - 7, at.z - 16.6)
  })
  const walkUp = async () => {
    await page.evaluate(() => window.__bastions.cityWarp(5.2, 16.6, Math.PI / 2))
    await run(0.3, true)
  }
  const read = async () => {
    if (touch) return press('.ebwk-prompt')
    await page.keyboard.down('e')
    await run(0.1)
    await page.keyboard.up('e')
  }

  say('no prompt where one arrives', !/Chronicle/.test(await page.evaluate(() => document.querySelector('.ebwk-prompt:not([hidden])')?.textContent ?? '')))
  await shot('arrive')
  say('the board is solid', (await near()) > 0.6, await near())
  await walkUp()
  const prompt = await page.locator('.ebwk-prompt').innerText()
  say('its prompt shows', /The Chronicle/.test(prompt), prompt)
  // the feature adds one thing to the walk's page, its prompt: it must lie on nothing
  const under = await page.evaluate(() => {
    const p = document.querySelector('.ebwk-prompt').getBoundingClientRect()
    return [...document.querySelectorAll('.ebct-root button, .ebct-root [role=status], .ebct-root a')].filter((e) => {
      if (e.matches('.ebwk-prompt') || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || !e.textContent.trim()) return false
      const r = e.getBoundingClientRect()
      return r.width && r.left < p.right - 1 && p.left < r.right - 1 && r.top < p.bottom - 1 && p.top < r.bottom - 1
    }).map((e) => `${e.className} ${e.textContent.slice(0, 30)}`)
  })
  say('and covers nothing', !under.length, under)
  await shot('walk')
  await shot('board', [2.6, 1.9, 15], [7, 1.4, 16.6])
  await shot('road', [-1, 4.5, 25], [4, 1, 13])
  await read()
  say('it opens the sheet', await open())
  say('at the city\'s own chapter', (await page.locator('.eblr-tabs [aria-pressed=true]').innerText()).toLowerCase().includes(faction))

  const fits = () => page.evaluate(() => {
    const sheet = document.querySelector('.eblr-sheet')
    const r = sheet.getBoundingClientRect()
    const box = (e) => e.getBoundingClientRect()
    const wrong = []
    if (r.top < 0 || r.left < 0 || r.right > innerWidth || r.bottom > innerHeight) wrong.push('the sheet leaves the page')
    for (const b of sheet.querySelectorAll('button')) {
      const a = box(b)
      if (a.height < 43.5 || a.width < 43.5) wrong.push(`small: ${b.textContent} ${a.width}x${a.height}`)
      if (b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1) wrong.push(`cut: ${b.textContent}`)
    }
    const parts = [...sheet.querySelectorAll('button, h2, .eblr-coins, .eblr-page, .eblr-said')]
    for (const [i, b] of parts.entries()) {
      const a = box(b)
      if (a.left < r.left || a.right > r.right || a.top < r.top || a.bottom > r.bottom) wrong.push(`outside: ${b.textContent.slice(0, 30)}`)
      if (b.matches('.eblr-said') && b.scrollHeight > 44) wrong.push(`too long: ${b.textContent}`)
      for (const c of parts.slice(i + 1)) {
        const o = box(c)
        if (a.left < o.right - 1 && o.left < a.right - 1 && a.top < o.bottom - 1 && o.top < a.bottom - 1) wrong.push(`${b.textContent.slice(0, 20)} over ${c.textContent.slice(0, 20)}`)
      }
    }
    for (const e of document.querySelectorAll('.ebct-root > *:not(canvas):not(.eblr-layer)')) if (getComputedStyle(e).visibility !== 'hidden') wrong.push(`shows: ${e.className}`)
    const leaf = sheet.querySelector('.eblr-page')
    if (leaf.scrollHeight > leaf.clientHeight + 1) wrong.push(`scrolls by ${leaf.scrollHeight - leaf.clientHeight}: ${leaf.querySelector('h3').textContent}`)
    return wrong
  })
  await page.waitForTimeout(300) // (it comes in with a short move)
  await run(0.3)
  await shot('sheet')
  const wrong = new Set()
  let last = 40
  for (let i = 0; i < 16; i++) {
    for (const w of await fits()) wrong.add(w)
    await press('.eblr-main')
    const got = await coins()
    if (got !== last + 5 && got !== last + 15) wrong.add(`paid ${got - last}`)
    last = got
    for (const w of await fits()) wrong.add(w)
    if (i === 3) await shot('chapter')
    await page.locator('.eblr-main').dispatchEvent('click') // (a page found pays nothing more)
    if ((await coins()) !== got) wrong.add('paid twice')
    if (i < 15) await press('.eblr-turn >> nth=1')
  }
  say('every page fits without scrolling, nothing overlaps, each pays once', !wrong.size, [...wrong])
  say('120 Coins in all', last === 160, last)
  say('all chapters are whole', (await page.locator('.eblr-tabs small').allInnerTexts()).every((t) => t === 'All 4'))
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Tab')
  say('Tab stays in the sheet', await page.evaluate(() => !!document.activeElement.closest('.eblr-sheet')))
  await shot('done')
  await page.keyboard.press('Escape')
  say('Escape closes the sheet, not the city', !(await open()) && (await page.evaluate(() => !!window.__bastions.cityInfo())))
  say('nothing of it is left on the page', await page.evaluate(() => !document.querySelector('.eblr-layer, .eblr-on')))
  await page.keyboard.down('s')
  await run(0.8)
  await page.keyboard.up('s')
  say('one walks on', (await page.evaluate(() => window.__bastions.cityInfo().at.x)) < 4.6)
  await walkUp()
  await read()
  say('a second visit pays nothing', /Found/.test(await page.locator('.eblr-main').innerText()) && (await coins()) === 160)
  await press('.eblr-sheet header button')
  say('Close closes it', !(await open()))

  await press('.ebct-views [data-do="city"]')
  await page.waitForFunction(() => window.__bastions.cityInfo().view === 'city', null, { polling: 200 })
  await run(0.3, true)
  say('solid in the Giant City', (await near()) > 0.6, await near())
  await walkUp()
  say('and there to read', /The Chronicle/.test(await page.locator('.ebwk-prompt').innerText()))
  await shot('city-road', [-1, 4.5, 25], [4, 1, 13])
  console.log(`     ${faction}: the board`, JSON.stringify(await page.evaluate(() => {
    const out = { meshes: 0, triangles: 0, lights: 0 }
    window.lore.running.city.board.group.traverseVisible((o) => {
      if (o.isLight) out.lights++
      if (!o.isMesh) return
      out.meshes++
      out.triangles += (o.geometry.index ?? o.geometry.attributes.position).count / 3
    })
    const t = performance.now()
    for (let i = 0; i < 10000; i++) window.lore.update()
    return { ...out, usPerFrame: +((performance.now() - t) / 10).toFixed(3) }
  })))
  await page.evaluate(() => window.__bastions.cityDefend(true))
  await page.waitForFunction(() => window.__bastions.cityInfo().view === 'defend', null, { polling: 200 })
  await run(0.1, true)
  say('away while the walls are held', await page.evaluate(() => !window.lore.running.city.board.group.visible))
  await page.evaluate(() => { window.__bastions.cityDefend(false); window.__bastions.closeCity() })
  await page.waitForFunction(() => !window.lore.running.city.board, null, { polling: 100 })
  say('gone with the city', true)
  say('no errors', !errors.length, errors)
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e, errors); process.exit(1) })
