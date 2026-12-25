// The practice dummy in the running game (`npm run dev` first, freshly started): found on foot, a bout with keys or
// fingers, reactions, a record kept, the page's boxes, both yards and Defend. PASS / FAIL.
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
  const viewport = env.PHONE === 'up' ? { width: 390, height: 844 } : touch ? { width: 844, height: 390 } : { width: 1280, height: 800 }
  const page = await (await browser.newContext({ viewport, serviceWorkers: 'block', ...(touch ? { isMobile: true, hasTouch: true } : {}) })).newPage()
  page.setDefaultTimeout(120000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /THREE\.WebGLProgram|practice-dummy/i.test(m.text())) errors.push(m.text().slice(0, 500)) })
  await page.addInitScript(([f, q]) => {
    performance.setResourceTimingBufferSize(5000)
    // (the check draws what it needs itself: the page's own frames only take the software renderer's time)
    const raf = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (f) => (window.slowly ? window.setTimeout(() => raf(f), 700) : raf(f))
    if (localStorage.getItem('eb_tutorial_seen')) return
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q, reduceMotion: false }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [faction, env.QUALITY || 'low'])
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async (f) => {
    // (the very module the game runs: the dev server gives an edited one another address)
    const url = performance.getEntriesByType('resource').map((r) => r.name).find((n) => n.includes('/duel-practice-dummy/register.ts'))
    window.pd = (await import(url ?? '/src/features/duel-practice-dummy/register.ts')).default
    window.__bastions.openCity(f)
  }, faction)
  await page.waitForFunction(() => window.__bastions.cityInfo()?.ready && window.pd.running?.city.dummy, null, { polling: 200 })
  await page.evaluate(() => { window.slowly = true; window.__bastions.cityHold(true) })

  const run = (s, draw = false) => page.evaluate(([s, d]) => window.__bastions.cityRun(s, d), [s, draw])
  const shot = async (n, from, to) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    if (from) await page.evaluate(([a, b]) => window.__bastions.cityView(a, b), [from, to])
    await run(0.03, true)
    // (a picture takes longer than a number floats)
    await page.evaluate(() => { for (const a of document.getAnimations()) if (a.effect.target.classList.contains('ebpd-num')) { a.pause(); a.currentTime = 220 } })
    await page.screenshot({ path: `${env.OUT}/${faction}${env.PHONE || ''}-${n}.jpg`, type: 'jpeg', quality: 86 })
    await page.evaluate(() => { for (const a of document.getAnimations()) if (a.playState === 'paused') a.finish() })
    if (from) await page.evaluate(() => window.__bastions.cityView(null))
  }
  const info = () => page.evaluate(() => {
    const r = window.pd.running
    const b = r.bout
    return b && { phase: b.phase, left: b.left, total: b.total, wrap: b.wrap, aura: b.auraKind, frozen: b.frozen, reactions: b.reactions, best: b.count.best, held: b.held, look: r.city.dummy.info() }
  })
  const walkUp = async () => {
    await page.evaluate(() => window.__bastions.cityWarp(21.9, -15.4, Math.PI / 2))
    await run(0.3, true)
  }
  const begin = async () => {
    await walkUp()
    if (touch) await page.locator('.ebwk-prompt').first().click()
    else {
      await page.keyboard.down('e')
      await run(0.1)
      await page.keyboard.up('e')
    }
  }
  /** Finger or key on one of the bout's buttons. */
  const hand = async (what) => {
    const sel = { strike: '.ebpd-strike', burst: '.ebpd-burst', flame: '.ebpd-wraps button:nth-child(1)', tide: '.ebpd-wraps button:nth-child(2)', stone: '.ebpd-wraps button:nth-child(3)', gale: '.ebpd-wraps button:nth-child(4)' }[what]
    if (touch) await page.locator(sel).tap()
    else await page.keyboard.press({ strike: 'j', burst: 'k', flame: '1', tide: '2', stone: '3', gale: '4' }[what])
  }

  // solid, from the plaza's side
  const near = () => page.evaluate(() => {
    const b = window.__bastions
    b.cityWarp(23.6, -15.4, 0)
    b.cityRun(0.4, false)
    const { at } = b.cityInfo()
    return Math.hypot(at.x - 23.6, at.z + 15.4)
  })
  say('it is solid', (await near()) > 0.8, await near())
  await walkUp()
  const prompt = await page.locator('.ebwk-prompt').first().innerText()
  say('its prompt shows', /Practice Dummy/.test(prompt), prompt)
  await shot('walk')
  await shot('close', [21, 1.9, -13.6], [23.6, 1.1, -15.4])
  await shot('yard', [14, 6, -5], [24, 1, -17])
  const programs = () => page.evaluate(() => window.__bastions.cityInfo().programs)
  await begin()
  say('it opens a bout', !!(await info()), await info())
  await run(1.2, true)

  const fits = () => page.evaluate(() => {
    const layer = document.querySelector('.ebpd-layer')
    const wrong = []
    const parts = [...layer.querySelectorAll('button, .ebpd-board, .ebpd-best, .ebpd-tip')].filter((e) => e.getClientRects().length)
    const name = (e) => e.className || e.textContent
    for (const e of parts) {
      const a = e.getBoundingClientRect()
      if (a.left < 0 || a.top < 0 || a.right > innerWidth + 0.5 || a.bottom > innerHeight + 0.5) wrong.push(`${name(e)} leaves the page`)
      if (e.tagName === 'BUTTON' && (a.width < 43.5 || a.height < 43.5)) wrong.push(`${name(e)} is small`)
      if (e.scrollWidth > e.clientWidth + 1) wrong.push(`${name(e)} is cut`)
      for (const o of parts) if (o !== e) {
        const b = o.getBoundingClientRect()
        if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) wrong.push(`${name(e)} over ${name(o)}`)
      }
    }
    // the dummy itself is not under a box
    const r = window.pd.running
    const v = r.v.set(23.6, 1.3, -15.4).applyMatrix4(r.city.dummy.eye)
    const x = (v.x / 2 + 0.5) * innerWidth
    const y = (0.5 - v.y / 2) * innerHeight
    for (const e of parts) {
      const a = e.getBoundingClientRect()
      if (x > a.left && x < a.right && y > a.top && y < a.bottom) wrong.push(`${name(e)} over the dummy`)
    }
    for (const e of document.querySelectorAll('.ebct-root > *:not(canvas):not(.ebpd-layer)')) if (getComputedStyle(e).visibility !== 'hidden') wrong.push(`shows: ${e.className}`)
    for (const e of document.body.querySelectorAll('button')) if (!layer.contains(e) && e.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true })) {
      const b = e.getBoundingClientRect()
      if (b.width && e.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))) wrong.push(`over the bout: ${name(e)}`)
    }
    return wrong
  })
  say('the page fits', !(await fits()).length, await fits())
  await shot('ready')
  const compiled = await programs()

  await hand('strike')
  await run(0.5, true)
  say('a strike lands and starts the round', (await info()).phase === 'run' && (await info()).total > 0, await info())
  const off = await page.evaluate(() => {
    const { v, city } = window.pd.running
    const x = (v.set(23.3, 1.3, -15.4).applyMatrix4(city.dummy.eye).x / 2 + 0.5) * innerWidth
    return [...document.querySelectorAll('.ebpd-num')].filter((e) => e.textContent).map((e) => Math.abs(parseFloat(e.style.left) - x))
  })
  say('its number floats off the dummy', off.length > 0 && off.every((d) => d < 110), off)
  const own = (await info()).aura
  say('its element lies on the dummy', faction === 'gale' ? own === null : !!own, own)
  // all the reactions there are to be had by going round, with a picture of some
  await run(1)
  await hand('tide')
  await hand('strike')
  await run(0.45, true)
  await run(1.2)
  if (!(await info()).aura) { await hand('strike'); await run(0.45) }
  await hand('burst')
  // (the frame it lands in)
  for (let i = 0; i < 40 && !(await info()).frozen; i++) await run(0.03)
  say('Tide, then its Burst: frozen', (await info()).frozen && (await info()).look.shell, await info())
  await shot('freeze')
  await hand('stone')
  await run(0.3)
  await hand('strike')
  for (let i = 0; i < 30 && (await info()).frozen; i++) await run(0.03)
  say('Stone shatters it', (await info()).reactions >= 2 && !(await info()).frozen, await info())
  const tip = await page.locator('.ebpd-tip').innerText()
  say('and the line says so', /Shatter/.test(tip), tip)
  await shot('shatter')
  say('with a note up it still fits', !(await fits()).length, await fits())
  await run(1.2)
  await hand('flame')
  await hand('strike')
  await run(0.4)
  await shot('flame')
  await run(1)
  await hand('gale')
  await hand('strike')
  await run(0.3)
  await shot('gale')
  // held down to the end of the round
  if (touch) await page.evaluate(() => document.querySelector('.ebpd-strike').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 7, isPrimary: true })))
  else await page.keyboard.down('j')
  await run(2, true)
  await shot('chain')
  say('held down it goes on by itself', (await info()).best >= 4, await info())
  for (let i = 0; i < 30 && (await info()).phase === 'run'; i++) await run(1)
  await run(1.5, true)
  if (!touch) await page.keyboard.up('j')
  say('the round ends, and stays ended under a held button', (await info()).phase === 'done', await info())
  await shot('over')
  const said = await page.locator('.ebpd-tip').innerText()
  say('it says what was a record', /New record: DPS, combo and best hit/.test(said), said)
  say('the result fits', !(await fits()).length, await fits())
  const kept = await page.evaluate((f) => JSON.parse(localStorage.getItem('eb_practice_dummy_v1')).best[f], faction)
  const shown = await page.locator('.ebpd-best b').allInnerTexts()
  say('the record is kept and shown', kept.dps > 0 && shown.join() === [kept.dps, kept.combo, kept.hit].join(), [kept, shown])
  say('no shader was compiled in the bout', (await programs()) === compiled, [compiled, await programs()])

  await hand('strike')
  await run(0.4)
  say('another strike begins another round', (await info()).phase === 'run')
  const cost = await page.evaluate(() => {
    const { bout, city } = window.pd.running
    const s = {}
    window.pd.running.strike()
    const t = performance.now()
    for (let i = 0; i < 600; i++) window.pd.running.fight(1 / 60, s)
    const ms = (performance.now() - t) / 600
    const out = { meshes: 0, triangles: 0, lights: 0, msPerFrame: +ms.toFixed(3) }
    city.dummy.group.traverseVisible((o) => {
      if (o.isLight) out.lights++
      if (!o.isMesh) return
      out.meshes++
      out.triangles += (o.geometry.index ?? o.geometry.attributes.position).count / 3
    })
    return bout && out
  })
  console.log(`     ${faction}: the dummy`, JSON.stringify(cost))
  if (touch) await page.locator('.ebpd-leave').tap()
  else await page.keyboard.press('Escape')
  say('leaving ends the bout, not the walk', !(await info()) && (await page.evaluate(() => !!window.__bastions.cityInfo())) && !(await page.locator('.ebpd-layer').count()))
  await run(0.2, true)
  say('the walk\'s own page is back', await page.locator('.ebwk-prompt').first().isVisible())
  await shot('back')

  await page.locator('.ebct-views [data-do="city"]').click()
  await page.waitForFunction(() => window.__bastions.cityInfo().view === 'city', null, { polling: 200 })
  await run(0.3, true)
  say('solid in the Giant City', (await near()) > 0.8, await near())
  await begin()
  await run(0.8, true)
  say('a bout in the Giant City', !!(await info()) && !(await fits()).length, await fits())
  await shot('city')
  await page.evaluate(() => window.pd.running.close())
  await page.evaluate(() => window.__bastions.cityDefend(true))
  await page.waitForFunction(() => window.__bastions.cityInfo().view === 'defend', null, { polling: 200 })
  await run(0.1, true)
  say('away while the walls are held', await page.evaluate(() => !window.pd.running.city.dummy.group.visible))
  await page.evaluate(() => { window.__bastions.cityDefend(false); window.__bastions.closeCity() })
  await page.waitForFunction(() => !window.pd.running.city.dummy, null, { polling: 100 })
  say('gone with the city', true)
  say('no errors', !errors.length, errors)
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e, errors); process.exit(1) })
