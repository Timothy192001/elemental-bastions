// The sparring captain in the running game (`npm run dev` first, freshly started): found on foot, all three lessons with
// keys or one finger, the page's boxes, the way out, the Giant City and Defend. PASS / FAIL.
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
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /THREE\.WebGLProgram|training-yard/i.test(m.text())) errors.push(m.text().slice(0, 500)) })
  await page.addInitScript(([f, q]) => {
    performance.setResourceTimingBufferSize(5000)
    // (the check draws what it needs itself: the page's own frames only take the software renderer's time)
    const raf = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (f) => (window.slowly ? window.setTimeout(() => raf(f), 700) : raf(f))
    // (every shader made from now on, by its material's name)
    window.made = []
    const { shaderSource } = WebGL2RenderingContext.prototype
    WebGL2RenderingContext.prototype.shaderSource = function (sh, text) {
      if (this.getShaderParameter(sh, this.SHADER_TYPE) === this.FRAGMENT_SHADER) window.made.push(`${/SHADER_TYPE (\S+)/.exec(text)?.[1]} ${/SHADER_NAME (\S+)/.exec(text)?.[1] ?? ''}`)
      return shaderSource.call(this, sh, text)
    }
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q, reduceMotion: false }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [faction, env.QUALITY || 'low'])
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async (f) => {
    // (the very module the game runs: the dev server gives an edited one another address)
    const url = performance.getEntriesByType('resource').map((r) => r.name).find((n) => n.includes('/training-yard-drills/register.ts'))
    window.ty = (await import(url ?? '/src/features/training-yard-drills/register.ts')).default
    window.__bastions.openCity(f)
  }, faction)
  await page.waitForFunction(() => window.__bastions.cityInfo()?.ready && window.ty.now?.yard.captain, null, { polling: 200 })
  await page.evaluate(() => { window.slowly = true; window.__bastions.cityHold(true) })

  const run = (s, draw = false) => page.evaluate(([s, d]) => window.__bastions.cityRun(s, d), [s, draw])
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await run(0.01, true)
    // (a picture takes longer than a word stays)
    await page.evaluate(() => { for (const a of document.getAnimations()) if (a.effect.target.classList.contains('ebyd-word')) { a.pause(); a.currentTime = 300 } })
    await page.screenshot({ path: `${env.OUT}/${faction}${env.PHONE || ''}-${n}.jpg`, type: 'jpeg', quality: 86 })
    await page.evaluate(() => { for (const a of document.getAnimations()) if (a.playState === 'paused') a.finish() })
  }
  const info = () => page.evaluate(() => {
    const d = window.ty.now.drill
    return d && { lesson: d.lesson, count: d.count, wind: d.wind, left: d.windLeft, level: d.hold.level, step: d.step, perfect: d.perfect }
  })
  const at = { x: Math.round(viewport.width * 0.3), y: Math.round(viewport.height * 0.6) }
  const cdp = await page.context().newCDPSession(page)
  /** One finger on the picture, or the lesson's own key. */
  const down = (key) => (touch ? cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] }) : page.keyboard.down(key))
  const up = (key) => (touch ? cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) : page.keyboard.up(key))
  const tap = async (key) => { await down(key); await up(key) }
  const label = async () => { const p = page.locator('.ebwk-prompt').first(); return (await p.isVisible()) ? p.innerText() : '' }
  const use = async () => {
    if (touch) return page.locator('.ebwk-prompt').first().tap()
    await page.keyboard.down('e')
    await run(0.1)
    await page.keyboard.up('e')
  }
  const walkUp = async () => {
    await page.evaluate(() => window.__bastions.cityWarp(16.2, -25, Math.PI / 2))
    await run(0.4, true)
  }

  const buttons = () => page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.className.includes('ebyd')).length)
  const near = await page.evaluate(() => {
    const b = window.__bastions
    b.cityWarp(18, -25, 0)
    b.cityRun(0.4, false)
    const { at } = b.cityInfo()
    return Math.hypot(at.x - 18, at.z + 25)
  })
  say('it is solid', near > 0.8, near)
  await walkUp()
  say('the walk\'s own prompt offers it', (await label()) === 'Spar with the Captain', await label())
  say('nothing of it on the page before a drill', !(await page.locator('.ebyd-layer').count()))
  await shot('walk')
  if (env.OUT) {
    await page.evaluate(() => window.__bastions.cityView([15.2, 1.7, -23.6], [18, 1.15, -25]))
    await shot('captain')
    await page.evaluate(() => window.__bastions.cityView(null))
  }
  await use()
  say('it opens a drill', (await info())?.lesson === 'combo', await info())
  await run(1, true)

  const fits = () => page.evaluate(() => {
    const wrong = []
    const shown = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).opacity !== '0'
    const parts = [...document.querySelectorAll('.ebyd-card, .ebyd-word, .ebwk-prompt, .ebch')].filter(shown)
    for (const e of parts) {
      const r = document.createRange()
      r.selectNodeContents(e)
      const a = e.className.startsWith('ebyd-word') ? r.getBoundingClientRect() : e.getBoundingClientRect()
      e.box = a
      if (a.left < 0 || a.top < 0 || a.right > innerWidth + 0.5 || a.bottom > innerHeight + 0.5) wrong.push(`${e.className} leaves the page`)
      if (e.tagName === 'BUTTON' && (a.width < 43.5 || a.height < 43.5)) wrong.push(`${e.className} is small`)
    }
    for (const e of parts) for (const o of parts) if (o !== e && e.box.left < o.box.right - 0.5 && o.box.left < e.box.right - 0.5 && e.box.top < o.box.bottom - 0.5 && o.box.top < e.box.bottom - 0.5) wrong.push(`${e.className} over ${o.className}`)
    for (const b of document.body.querySelectorAll('button:not(.ebwk-prompt)')) if (b.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true })) {
      const r = b.getBoundingClientRect()
      if (r.width && b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) wrong.push(`over the drill: ${b.className || b.textContent}`)
    }
    return wrong
  })
  say('the page fits', !(await fits()).length, await fits())
  say('the same prompt ends it, and there is no other button', (await label()) === 'End practice' && !(await buttons()), await label())
  await shot('combo')
  await page.evaluate(() => { window.made.length = 0 })

  /** Runs in small steps until `when`. */
  const until = async (when, most = 200) => { for (let i = 0; i < most; i++) { const d = await info(); if (!d || when(d)) return d; await run(0.034) } return info() }
  await tap('j')
  await until((d) => d.step < 0)
  await run(1)
  say('a chain left lying does not count', (await info()).count === 0, await info())
  for (let k = 0; k < 3; k++) {
    for (const s of [0, 1, 4]) {
      await tap('j')
      const d = await until((d) => d.step === s)
      if (d.step !== s) say(`blow ${s}`, false, d)
      // (the next press comes as this one has landed)
      await run(0.3)
      if (s === 4 && k === 0) { await until((d) => d.count > 0); say('three taps are a combo', (await info()).count === 1, await info()); say('its word fits', !(await fits()).length, await fits()); await shot('finisher') }
    }
    await run(0.9)
  }
  let d = await until((d) => d.lesson === 'parry')
  say('three combos, and the parry follows', d.lesson === 'parry', d)
  await run(1)
  await until((d) => d.wind > 0.7 && d.wind < 0.85)
  await shot('wind')
  // too early, held: a block
  await until((d) => d.wind < 0)
  await until((d) => d.wind > 0.3)
  await down('k')
  await until((d) => d.wind < 0)
  await up('k')
  say('too early is a block', (await info()).count === 0 && /Blocked/.test(await page.locator('.ebyd-word').innerText()), await info())
  for (let k = 0; k < 3; k++) {
    await until((d) => d.wind >= 0 && d.left < 0.12)
    await tap('k')
    await until((d) => d.wind < 0)
    if (k === 0) { say('a press in time parries', (await info()).count === 1, await info()); say('and that fits', !(await fits()).length, await fits()); await shot('parry') }
  }
  d = await until((d) => d.lesson === 'charge')
  say('three parries, and the charge follows', d.lesson === 'charge', d)
  await run(1)
  for (let k = 0; k < 2; k++) {
    await down('1')
    d = await until((d) => d.level >= 1)
    say('held, it charges to the full', d.level >= 1, d)
    if (k === 0) {
      // (the bar is another feature's, on the page's own frames)
      await page.waitForTimeout(1600)
      say('with the bar on the page it fits', !(await fits()).length, await fits())
      say('the game\'s own charge bar shows', await page.locator('.ebch.on').count() === 1)
      await shot('charge')
    }
    await up('1')
    await run(0.9)
    if (k === 0) await shot('release')
  }
  d = await until((d) => d.lesson === 'done', 60)
  say('and the drill is through', d?.lesson === 'done', d)
  say('its last word fits', !(await fits()).length, await fits())
  await shot('done')
  const made = await page.evaluate(() => window.made)
  say('the drill compiled no shader of its own', !made.some((n) => /training-captain/.test(n)), made)
  console.log('     shaders made meanwhile:', made.join(', ') || 'none')
  await run(3)
  await page.waitForFunction(() => !window.ty.now.drill, null, { polling: 100, timeout: 8000 }).catch(() => {})
  say('then the walk goes on by itself', !(await info()) && !(await page.locator('.ebyd-layer').count()), await info())
  await run(0.2, true)
  say('with its own page back', (await label()) === 'Spar with the Captain' && await page.locator('.ebct-top').isVisible())

  await use()
  await run(0.2)
  if (touch) await use()
  else await page.keyboard.press('Escape')
  say('it can be left at any time, and the walk is still there', !(await info()) && !!(await page.evaluate(() => window.__bastions.cityInfo())), await info())
  await run(0.1, true)
  const before = await page.evaluate(() => window.__bastions.cityInfo().at)
  if (!touch) {
    await page.keyboard.down('s')
    await run(0.6)
    await page.keyboard.up('s')
    const after = await page.evaluate(() => window.__bastions.cityInfo().at)
    say('and one can walk away', Math.hypot(after.x - before.x, after.z - before.z) > 0.5, [before, after])
  }
  // (another feature may keep that button in a menu)
  await page.evaluate(() => document.querySelector('.ebct-views [data-do="city"]').click())
  await page.waitForFunction(() => window.__bastions.cityInfo().view === 'city', null, { polling: 200 })
  await run(0.3)
  say('the Giant City has none', await page.evaluate(() => !window.ty.now.yard.captain.group.visible))
  await page.evaluate(() => window.__bastions.cityDefend(true))
  await page.waitForFunction(() => window.__bastions.cityInfo().view === 'defend', null, { polling: 200 })
  await run(0.1)
  say('away while the walls are held', await page.evaluate(() => !window.ty.now.yard.captain.group.visible))
  await page.evaluate(() => { window.__bastions.cityDefend(false); window.__bastions.closeCity() })
  await page.waitForFunction(() => !window.ty.now.yard.captain, null, { polling: 100 })
  say('gone with the city', true)
  say('no errors', !errors.length, errors)
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e, errors); process.exit(1) })
