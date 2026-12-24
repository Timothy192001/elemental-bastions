// The day in the running game (a fresh `npm run dev`: after an edit the page has two copies), one city and one phone screen a run. PASS / FAIL: the hours turn by
// themselves and the Time button follows; torches and panes light at night without a shader made; the switch in both
// settings works, is a thumb's size and lies over nothing; buttons of the city do not overlap at any hour; nothing is left.
// env: PORT (47321), FACTION (tide), PORTRAIT=1 (390x844 instead of 844x390), OUT=<folder> (pictures)
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const env = process.env
const faction = env.FACTION || 'tide'
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const size = env.PORTRAIT ? { width: 390, height: 844 } : { width: 844, height: 390 }
  const ctx = await browser.newContext({ viewport: size, serviceWorkers: 'block', isMobile: true, hasTouch: true })
  const page = await ctx.newPage()
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 400)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${faction}-${env.PORTRAIT ? 'upright' : 'sideways'}-${n}.jpg`), type: 'jpeg', quality: 85 })
  }
  const press = (sel) => page.evaluate((q) => document.querySelector(q).click(), sel)
  /** Pairs of things to press that lie over each other, and those that stick out of the page. */
  const clashes = (root, sel = 'button, label') => page.evaluate(([r, s]) => {
    const boxes = [...document.querySelectorAll(r)].flatMap((e) => [...e.querySelectorAll(s)]).filter((e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
      .map((e) => ({ n: (e.textContent.trim() || e.ariaLabel || e.className).slice(0, 24), b: e.getBoundingClientRect() })).filter(({ b }) => b.width && b.height)
    const out = boxes.filter(({ b }) => b.left < -1 || b.right > innerWidth + 1).map(({ n }) => `${n} sticks out`)
    boxes.forEach((p, i) => boxes.slice(i + 1).forEach((q) => {
      if (Math.min(p.b.right, q.b.right) - Math.max(p.b.left, q.b.left) > 1 && Math.min(p.b.bottom, q.b.bottom) - Math.max(p.b.top, q.b.top) > 1) out.push(`${p.n} / ${q.n}`)
    }))
    return out
  }, [root, sel])
  await page.evaluate(async () => { window.dn = (await import('/src/features/day-night-cycle/register.ts')).default })
  const info = () => page.evaluate(() => window.dn.day?.info() ?? null)

  // ---- the panel, from the menu
  await page.evaluate(() => window.__bastions.openSettings())
  await press('.ebs-tab[data-tab="display"]')
  const row = '#ebs-settings-overlay [data-feature="day-night-cycle"]'
  const box = await page.evaluate((r) => { const e = document.querySelector(r); e.scrollIntoView({ block: 'nearest' }); const b = e.getBoundingClientRect(); return { h: b.height, w: b.width, in: b.top >= 0 && b.bottom <= innerHeight, on: e.querySelector('input').checked } }, row)
  say('the switch is in Settings, Display, and on', box.on && box.in && box.h >= 44, JSON.stringify(box))
  say('it lies over nothing there', !(await clashes('#ebs-settings-panel')).length, (await clashes('#ebs-settings-panel')).join(', '))
  await shot('settings')
  await press(`${row} input`)
  say('off is kept', await page.evaluate(() => localStorage.getItem('elemental-bases-day-cycle-v1')) === 'off')
  await press('#ebs-settings-overlay .ebs-reset')
  say('Reset to defaults puts it on again', await page.evaluate(() => localStorage.getItem('elemental-bases-day-cycle-v1')) === 'on')
  await press('#ebs-settings-overlay .ebs-action-primary')

  // ---- the city
  await page.evaluate((f) => window.__bastions.openCity(f, { quality: 'low' }), faction)
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => { window.__bastions.cityHold(true); window.__bastions.cityWarp(0, 48, 0); window.__bastions.cityView([0, 3, 48], [0, 2.4, 68]) })
  // a frame of the city, then one of the game's own, in which the plugin hears of it
  const frame = async (seconds = 0.05) => {
    await page.evaluate((s) => new Promise((done) => { window.__bastions.cityRun(s, true); requestAnimationFrame(() => requestAnimationFrame(done)) }), seconds)
    return page.evaluate(() => { const c = window.__bastions.cityInfo(); return { time: c.time, label: document.querySelector('.ebct-top [data-do="time"]').textContent, calls: c.calls, programs: c.programs, ...window.dn.day.info() } })
  }
  await frame()
  const start = await frame()
  say('the visit begins in the golden hour, no torch lit', start.hour === 'goldenHour' && start.dusk === 0 && start.on, JSON.stringify(start))
  // (what lies over what before the hour first turns is not this feature's doing: it puts nothing on the city's page)
  const page0 = '.ebct-root, .ebcs-root, .ebcu-root'
  const before = await clashes(page0, 'button')
  if (before.length) console.log('NOTE already so without this feature:', before.join(', '))
  const seen = []
  let most = 0
  let night = null
  let share = -1
  for (let i = 0; i < 5; i++) {
    await page.evaluate(() => { window.dn.day.clock.left = 0 })
    const turned = await frame()
    // (halfway there: the fires catch one after another)
    if (turned.hour === 'twilight') {
      const half = (await frame(15), await frame())
      say('the change is slow', half.dusk > 0.2 && half.dusk < 0.8, `dusk ${half.dusk.toFixed(2)} after half of it`)
      await shot('dusk')
    }
    await frame(31)
    const there = await frame()
    seen.push(there.label)
    most = Math.max(most, there.programs)
    const over = (await clashes(page0, 'button')).filter((c) => !before.includes(c))
    say(`${there.label}: the hour puts no button over another`, !over.length, over.join(', '))
    if (there.hour === 'night') {
      night = there
      await shot('night')
      // (the city lights lamps of its own at night: what is counted is this feature's share)
      share = await page.evaluate(() => {
        const { group } = window.dn.day.torches
        const calls = (on) => { group.visible = on; window.__bastions.cityRun(0.001, true); return window.__bastions.cityInfo().calls }
        const without = calls(false)
        return calls(true) - without
      })
    }
  }
  say('the hours turn by themselves, and the Time button says so', seen.join() === 'Twilight,Night,Dawn,Midday,Golden hour', seen.join())
  say('at night the torches and panes are lit', night.dusk === 1 && night.pane > 1.5 && night.panes > 0 && night.torches >= 20, JSON.stringify(night))
  say('for two draw calls at most', share > 0 && share <= 2, `${share} of ${night.calls}`)
  say('no shader is made on the way round', most === start.programs, `${start.programs} -> ${most}`)
  await press('.ebct-top [data-do="time"]')
  say('the button still turns the hour, and the clock goes on from there', (await frame()).hour === 'twilight' && (await info()).left > 40, JSON.stringify(await info()))

  // ---- the city's own drawer
  await page.evaluate(() => window.__bastions.cityTime('night'))
  await frame()
  await press('.ebcs-open')
  await press('.ebcs-drawer [data-station="settings"]')
  const mine = '.ebgq-root [data-feature="day-night-cycle"]'
  await page.waitForSelector(mine, { state: 'attached' })
  await page.waitForFunction(() => document.querySelector('.ebgq-root').getAnimations({ subtree: true }).every((a) => a.playState === 'finished'), null, { polling: 100 })
  const drawer = await page.evaluate((r) => { document.querySelector('.ebgq-root [data-tab="graphics"]').click(); const e = document.querySelector(r); e.scrollIntoView({ block: 'end' }); const b = e.getBoundingClientRect(); const p = document.querySelector('.ebgq-body').getBoundingClientRect(); return { h: b.height, in: b.top >= p.top - 1 && b.bottom <= p.bottom + 1 } }, mine)
  const over = await clashes('#ebgq-graphics', 'button, label')
  say('the switch is in the city\'s settings too, a thumb high, over nothing', drawer.h >= 44 && drawer.in && !over.length, JSON.stringify(drawer) + over.join(', '))
  await shot('drawer')
  await press(`${mine} input`)
  await press('.ebgq-root .ebgq-done')
  const off = (await frame(), await frame())
  say('off: no torch, the panes as they were, the hour stays', !off.on && off.pane === 1 && off.time === 'night' && await page.evaluate(() => !window.dn.day.torches.group.visible))

  await page.evaluate(() => window.__bastions.closeCity())
  await page.waitForTimeout(400)
  say('nothing is left after leaving', await info() === null)
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 6).join('\n'))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
