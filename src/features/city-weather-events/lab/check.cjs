// The weather in the running game (a fresh `npm run dev`: after an edit the page has two copies), one city and one phone
// screen a run. PASS / FAIL: it comes, costs little, makes no shader; the switch in both settings works, is a thumb's size
// and lies over nothing; nothing is left behind.
// env: PORT (47321), FACTION (tide), PORTRAIT=1 (390x844 instead of 844x390), TIME (goldenHour), OUT=<folder> (pictures; WIDE=1 for a computer's)
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const env = process.env
const faction = env.FACTION || 'tide'
const quality = env.WIDE ? 'high' : 'low'
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const size = env.WIDE ? { width: 1280, height: 720 } : env.PORTRAIT ? { width: 390, height: 844 } : { width: 844, height: 390 }
  const ctx = await browser.newContext({ viewport: size, serviceWorkers: 'block', isMobile: !env.WIDE, hasTouch: !env.WIDE })
  const page = await ctx.newPage()
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /WebGLProgram/.test(m.text())) errors.push(m.text().slice(0, 500)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: false }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async () => { window.cwe = (await import('/src/features/city-weather-events/register.ts')).default })
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${faction}-${env.WIDE ? 'wide' : env.PORTRAIT ? 'upright' : 'sideways'}-${n}.jpg`), type: 'jpeg', quality: 86 })
  }
  const press = (sel) => page.evaluate((q) => document.querySelector(q).click(), sel)
  const stored = () => page.evaluate(() => localStorage.getItem('elemental-bases-city-weather-v1'))
  /** Pairs of things to press that lie over each other, and those that stick out of the page. */
  const clashes = (root, sel) => page.evaluate(([r, s]) => {
    const boxes = [...document.querySelectorAll(r)].flatMap((e) => [...e.querySelectorAll(s)]).filter((e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
      .map((e) => ({ n: (e.textContent.trim() || e.ariaLabel || e.className).slice(0, 24), b: e.getBoundingClientRect() })).filter(({ b }) => b.width && b.height)
    const out = boxes.filter(({ b }) => b.left < -1 || b.right > innerWidth + 1).map(({ n }) => `${n} sticks out`)
    boxes.forEach((p, i) => boxes.slice(i + 1).forEach((q) => {
      if (Math.min(p.b.right, q.b.right) - Math.max(p.b.left, q.b.left) > 1 && Math.min(p.b.bottom, q.b.bottom) - Math.max(p.b.top, q.b.top) > 1) out.push(`${p.n} / ${q.n}`)
    }))
    return out
  }, [root, sel])

  // ---- the panel, from the menu
  const row = '#ebs-settings-overlay [data-feature="city-weather-events"]'
  await page.evaluate(() => window.__bastions.openSettings())
  await press('.ebs-tab[data-tab="display"]')
  const box = await page.evaluate((r) => { const e = document.querySelector(r); e.scrollIntoView({ block: 'nearest' }); const b = e.getBoundingClientRect(); return { h: b.height, in: b.top >= 0 && b.bottom <= innerHeight, on: e.querySelector('input').checked } }, row)
  say('the switch is in Settings, Display, and on', box.on && box.in && box.h >= 44, JSON.stringify(box))
  let over = await clashes('#ebs-settings-overlay', 'button, label')
  say('it lies over nothing there', !over.length, over.join(', '))
  await shot('settings')
  await press(`${row} input`)
  say('off is kept', await stored() === 'off')
  await press('#ebs-settings-overlay .ebs-reset')
  say('Reset to defaults puts it on again', await stored() === 'on')
  await press('#ebs-settings-overlay .ebs-action-primary')

  // ---- the city
  const open = async () => {
    await page.evaluate(([f, q, time]) => window.__bastions.openCity(f, { quality: q, time }), [faction, quality, env.TIME || 'goldenHour'])
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await page.evaluate(() => { window.__bastions.cityHold(true); window.__bastions.cityView([0, 2.6, 21], [0, 3.4, 0]) })
  }
  /** The city's time goes on without a picture, then one is drawn. */
  const run = (seconds) => page.evaluate((s) => {
    const b = window.__bastions
    b.cityRun(s, false)
    b.cityRun(0.01, true)
    // (the guide of a first visit is not what is looked at here)
    for (const e of document.querySelectorAll('.ebct-hint, .ebgd-root')) e.style.visibility = 'hidden'
    const { calls, triangles, programs } = b.cityInfo()
    return { ...window.cwe.weather.info(), calls, triangles, programs }
  }, seconds)
  const page0 = '.ebct-root, .ebcs-root, .ebcu-root'
  await open()
  // the city's renderer, seen in passing; other features make shaders of their own at times, so whose they are is asked
  await page.evaluate(() => {
    const { scene } = window.cwe.weather
    scene.onBeforeRender = function (...a) { window.R = a[0]; delete scene.onBeforeRender; scene.onBeforeRender(...a) }
  })
  const start = await run(0.1)
  const own = () => page.evaluate(() => {
    const at = (m) => { const p = window.R.properties.get(m.material); return [p.programs?.size ?? 0, p.currentProgram?.id ?? -1].join() }
    return [window.cwe.weather.flakes, window.cwe.weather.veils].map(at).join(' ')
  })
  const ready = await own()
  say('a visit begins with clear air', start.phase === 'clear' && !start.flakes, JSON.stringify(start))
  const before = await clashes(page0, 'button')
  if (before.length) console.log('NOTE already so in clear air:', before.join(', '))
  await shot('clear')
  const half = await run(14)
  say('it builds', half.phase === 'build' && half.level > 0.05 && half.level < 0.95 && half.flakes > 0, JSON.stringify(half))
  // (a step of the checks is 1/30 s, which is a slow frame to the keeper: full share is set by hand, once it is there)
  const full = () => page.evaluate(() => { window.cwe.weather.keeper.share = 1 })
  await full()
  await run(6.5)
  await full()
  const there = await run(1)
  const most = env.WIDE ? 800 : 260
  say('it is there, within its budget', there.level === 1 && there.flakes > most * 0.6 && there.flakes <= most, JSON.stringify(there))
  await shot(there.mood.replace(' ', '-'))
  const cost = await page.evaluate(() => {
    const b = window.__bastions
    const mine = [window.cwe.weather.flakes, window.cwe.weather.veils]
    const count = (on) => { for (const m of mine) m.layers.set(on ? 0 : 31); b.cityRun(0, true); return b.cityInfo() }
    const off = count(false)
    const on = count(true)
    return { calls: on.calls - off.calls, triangles: on.triangles - off.triangles }
  })
  say('two draw calls, a few hundred triangles', cost.calls === 2 && cost.triangles <= most * 2 + 28, JSON.stringify(cost))
  say('its shaders were there before it came, and are the same', !ready.includes('-1') && await own() === ready, `${ready} (in all ${start.programs} -> ${there.programs})`)
  over = (await clashes(page0, 'button')).filter((c) => !before.includes(c))
  say('no button over another', !over.length, over.join(', '))
  if (env.OUT) {
    // the other mood, and the Giant City
    await page.evaluate(() => { const { clock } = window.cwe.weather; clock.mood = clock.mood ? 0 : 1; window.cwe.weather.event = -1; window.cwe.weather.keeper.share = 1 })
    await run(3)
    await full()
    await shot((await run(1.5)).mood.replace(' ', '-'))
    await press('.ebct-top [data-do="city"]')
    await full()
    await run(0.5)
    await shot('giant-city')
    await press('.ebct-top [data-do="outpost"]')
  }

  // ---- the city's own drawer
  await press('.ebcs-open')
  await press('.ebcs-drawer [data-station="settings"]')
  const mine = '.ebgq-root [data-feature="city-weather-events"]'
  await page.waitForSelector(mine, { state: 'attached' })
  await page.waitForFunction(() => document.querySelector('.ebgq-root').getAnimations({ subtree: true }).every((a) => a.playState === 'finished'), null, { polling: 100 })
  const drawer = await page.evaluate((r) => { document.querySelector('.ebgq-root [data-tab="graphics"]').click(); const e = document.querySelector(r); e.scrollIntoView({ block: 'end' }); const b = e.getBoundingClientRect(); const p = document.querySelector('.ebgq-body').getBoundingClientRect(); return { h: b.height, in: b.top >= p.top - 1 && b.bottom <= p.bottom + 1 } }, mine)
  over = await clashes('#ebgq-graphics', 'button, label')
  say('the switch is in the city\'s settings too, a thumb high, over nothing', drawer.h >= 44 && drawer.in && !over.length, JSON.stringify(drawer) + over.join(', '))
  await shot('drawer')
  await press(`${mine} input`)
  await press('.ebgq-root .ebgq-done')
  const off = await run(2)
  say('off: it blows away', !off.on && !off.flakes && off.phase === 'clear', JSON.stringify(off))
  say('and stays away', (await run(20)).events === off.events)

  const left = () => page.evaluate(async () => {
    const { features } = await import('/src/features/registry.ts')
    return !window.cwe.weather && features.running.includes('city-weather-events')
  })
  await page.evaluate(() => window.__bastions.closeCity())
  await page.waitForTimeout(500)
  say('nothing is left after leaving, and the feature still runs', await left())
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 6).join('\n'))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
