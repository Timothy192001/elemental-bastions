// The festival in the running game (`npm run dev` first): a raid is held, the city celebrates, the chest opens and pays once.
// PASS / FAIL for each, on a phone held both ways or on a computer; nothing of ours may lie over anything of the page.
// env: PORT (47321), FACTION (flame), SIZE=844x390 / 390x844 / 1280x800 (the first two with touch), QUALITY (low), TIME (goldenHour),
// OUT=<folder> (pictures; LOOK=1 takes more of them). One run is one faction on one screen: they can run side by side.
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { env } = process
const faction = env.FACTION || 'flame'
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const phone = Math.min(width, height) < 500
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', ...(phone ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 400)) })
  await page.addInitScript(([f, q]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [faction, env.QUALITY || 'low'])
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${n}-${faction}-${width}.jpg`), type: 'jpeg', quality: 85 })
  }
  const run = (s, draw = false) => page.evaluate(([s, draw]) => window.__bastions.cityRun(s, draw), [s, draw])
  const info = () => page.evaluate(() => window.fest.fair.info())
  const cost = () => page.evaluate(() => { window.__bastions.cityRun(0.05, true); const { calls, triangles, programs } = window.__bastions.cityInfo(); return { calls, triangles, programs } })
  const vault = () => page.evaluate(async () => (await import('/src/bases/integration/stage2/index.ts')).stage2.load().wallet)
  const ready = () => page.waitForFunction(() => { window.__bastions.cityRun(0.05, true); return window.fest.fair.festival?.ready }, null, { polling: 100 })
  const view = async (v) => { await page.evaluate((v) => document.querySelector(`.ebct-views [data-do="${v}"]`).click(), v); await run(0.1) }
  /** Where our line lies, and whatever it lies over. */
  const line = () => page.evaluate(() => {
    const e = document.querySelector('.ebfx-say')
    if (!e?.classList.contains('on')) return null
    const r = e.getBoundingClientRect()
    const over = [...document.querySelectorAll('body *')].filter((o) => {
      if (o === e || !o.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false
      if (o.tagName !== 'BUTTON' && ![...o.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim())) return false
      const b = o.getBoundingClientRect()
      return b.width && b.height && b.x < r.right && r.x < b.right && b.y < r.bottom && r.y < b.bottom
    }).map((o) => o.className || o.tagName)
    return { text: e.textContent, box: [r.x, r.y, r.width, r.height].map(Math.round), over, inside: r.x >= 0 && r.y >= 0 && r.right <= innerWidth && r.bottom <= innerHeight }
  })

  await page.evaluate(async () => { window.fest = (await import('/src/features/city-festival-events/register.ts')).default })
  await page.evaluate(([f, q, t]) => window.__bastions.openCity(f, { quality: q, time: t }), [faction, env.QUALITY || 'low', env.TIME || 'goldenHour'])
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.cityHold(true))
  await run(0.3)
  if (await page.evaluate(() => window.__bastions.cityInfo().failed)) throw new Error('the city did not open: ' + errors.join(' | '))
  say('no festival before a win', !(await info()).chest)
  const before = await cost()
  await page.evaluate(() => window.__bastions.cityDefend(true))
  await page.waitForFunction(() => window.__bastions.cityRaid(), null, { polling: 100 })
  await run(0.3)
  await page.waitForFunction(() => window.fest.fair.info().raid === 'fighting', null, { polling: 100 })
  await page.evaluate(() => window.__bastions.cityRaid().raid.enter('held'))
  await page.waitForFunction(() => window.fest.fair.info().raid === 'held', null, { polling: 100 })
  await ready()
  await run(1.5, true)
  const walls = await info()
  say('held raid: a festival over the walls', walls.party && walls.page.left === 240 && walls.confetti > 0, JSON.stringify(walls.page))
  await shot('1-walls')
  await page.evaluate(() => window.__bastions.cityDefend(false))
  await run(1)
  await page.waitForFunction(() => !document.querySelector('.ebct-veil:not(.gone)'))
  await page.evaluate(() => window.__bastions.cityWarp(0, 13.5, Math.PI))
  await run(1.9)
  await run(0.1, true)
  let i = await info()
  say('outpost: crowd, poles, lanterns, chest', i.shows === 'outpost' && i.crowd?.people >= 6 && i.poles >= 4 && i.confetti > 0 && !!i.chest, JSON.stringify({ seats: i.seats, poles: i.poles, lanterns: i.lanterns, joy: +i.joy.toFixed(2) }))
  await page.waitForTimeout(700)
  const hello = await line()
  say('welcome line: read, free, on the page', !!hello && !hello.over.length && hello.inside, JSON.stringify(hello))
  await shot('2-outpost')
  const after = await cost()
  say('cost', after.calls - before.calls <= 24 && after.triangles - before.triangles < 90000, `${JSON.stringify(before)} -> ${JSON.stringify(after)}`)
  if (env.LOOK) {
    const bare = await page.addStyleTag({ content: '.ebct-root>:not(canvas),body>:not(#game,.ebct-root,script,style){visibility:hidden!important}' })
    for (const [n, from, to] of [['chest', [2.2, 2.1, 11.6], [0, 0.7, 7.2]], ['crowd', [6.5, 3.4, 13.5], [-1, 1.2, 6]], ['over', [0, 26, 24], [0, 0, 6]]]) {
      await page.evaluate(([a, b]) => { window.__bastions.cityView(a, b); window.__bastions.cityRun(0.8, true) }, [from, to])
      await shot(`3-${n}`)
    }
    await page.evaluate(() => window.__bastions.cityView(null))
    await bare.evaluate((e) => e.remove())
  }
  // the chest: walked up to, a prompt, a press
  const { chest } = i
  await page.evaluate(([x, z]) => window.__bastions.cityWarp(x, z + 2.4, Math.PI), [chest.x, chest.z])
  await run(0.4, true)
  const prompt = await page.evaluate(() => { const e = document.querySelector('.ebwk-prompt'); const r = e.getBoundingClientRect(); return { text: e.textContent, w: r.width, h: r.height } })
  say('prompt at the chest', /victory chest/i.test(prompt.text) && prompt.h >= 44, JSON.stringify(prompt))
  await shot('4-prompt')
  const poor = await vault()
  const { page: due } = i
  await page.evaluate(() => document.querySelector('.ebwk-prompt').click())
  await run(0.5, true)
  await page.waitForTimeout(500)
  const rich = await vault()
  const took = await line()
  i = await info()
  say('opened: paid into the vault', rich.gold - poor.gold + i.page.gold === due.gold && rich.gold > poor.gold && i.opened === (i.page.gold + i.page.essence === 0), JSON.stringify({ due, poor: poor.gold, rich: rich.gold, left: i.page }))
  say('its line lies over nothing', !!took && !took.over.length && took.inside, JSON.stringify(took))
  say('nothing else has opened', await page.evaluate(() => !document.querySelector('.ebst-root:not([hidden])') && window.__bastions.cityInfo() !== null))
  await shot('5-opened')
  await run(1)
  say('no prompt at an empty chest', !(await page.evaluate(() => { const e = document.querySelector('.ebwk-prompt'); return e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && /victory/i.test(e.textContent) })))
  // solid, and the city beyond
  const stood = await page.evaluate(([x, z]) => { const b = window.__bastions; b.cityWarp(x, z + 0.2, 0); b.cityRun(0.2); const { at } = b.cityInfo(); return Math.hypot(at.x - x, at.z - z) }, [chest.x, chest.z])
  say('nobody stands in the chest', stood > 0.8, stood.toFixed(2))
  if (await page.evaluate(() => !!document.querySelector('.ebct-views [data-do="city"]'))) {
    await view('city')
    await page.evaluate(() => window.__bastions.cityWarp(0, 19, Math.PI))
    await run(1.5, true)
    i = await info()
    say('the great city celebrates too', i.view === 'city' && i.crowd.people >= 6 && i.poles >= 4, JSON.stringify({ seats: i.seats, poles: i.poles, chest: i.chest }))
    await shot('6-city')
    await view('outpost')
  }
  // it ends; a lost raid ends it at once
  await run(120)
  const half = (await info()).page.left
  await page.evaluate(() => window.__bastions.closeCity())
  await page.waitForFunction(() => !window.fest.fair.info().shows, null, { polling: 100 })
  const kept = await page.evaluate((f) => JSON.parse(localStorage.getItem('elemental-bases-festival-v1')).pages[f].left, faction)
  say('it is remembered how much is left', Math.abs(kept - half) < 1 && half < 120, `${half.toFixed(1)} ${kept.toFixed(1)}`)
  say('gone with the city', !(await info()).chest)
  say('no errors', !errors.length, errors.join(' | '))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

