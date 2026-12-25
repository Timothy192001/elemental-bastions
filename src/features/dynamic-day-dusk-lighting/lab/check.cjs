// The sun's day in the running game (a fresh `npm run dev`: after an edit the page has two copies of a plugin), one city a
// run. PASS / FAIL: the light leans while an hour lasts, no shader, light or draw call is added, the raid runs on to dusk,
// the page has no new button, nothing is left after leaving.
// env: PORT (47321), FACTION (stone), PORTRAIT=1 (390x844 instead of 844x390), QUALITY (low), OUT=<folder> (pictures, with
// the city's own light beside each)
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { PORT = 47321, FACTION: faction = 'stone', PORTRAIT, QUALITY: quality = 'low', OUT } = process.env
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: PORTRAIT ? { width: 390, height: 844 } : { width: 844, height: 390 }, serviceWorkers: 'block' })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /sun arc unavailable/.test(m.text())) errors.push(m.text().slice(0, 400)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${PORT}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async ([f, q]) => {
    window.sun = (await import('/src/features/dynamic-day-dusk-lighting/register.ts')).default
    window.__bastions.openCity(f, { quality: q, time: 'dawn' })
  }, [faction, quality])
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => { window.__bastions.cityHold(true); window.__bastions.cityWarp(0, 26, 0) })
  /** Lets the city's time pass, draws, and tells how things stand. */
  const pass = (seconds) => page.evaluate(async (s) => {
    const b = window.__bastions
    b.cityRun(s, true)
    await new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go)))
    const { calls, programs, time } = b.cityInfo()
    return { time, calls, programs, ...window.sun.arc?.info() }
  }, seconds)
  const shot = async (name) => {
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    await page.screenshot({ path: path.join(OUT, `${faction}-${PORTRAIT ? 'upright' : 'sideways'}-${name}.jpg`), type: 'jpeg', quality: 86 })
  }
  const turn = (hour) => page.evaluate((h) => window.__bastions.cityTime(h), hour)

  if (OUT) await page.addStyleTag({ content: '[class^="ebgd-"] { display: none !important }' })

  const first = await pass(0.1)
  say('the sun is on its path when the gates open', first.hour === 'dawn' && first.elevation < 12, JSON.stringify(first))
  let programs = 0
  for (const hour of ['dawn', 'midday', 'goldenHour', 'twilight']) {
    await turn(hour)
    const early = await pass(0.1)
    await shot(`${hour}-1`)
    const late = await pass(20)
    programs = Math.max(programs, early.programs, late.programs)
    say(`${hour}: the light goes on while it lasts`, late.leant > early.leant && late.azimuth !== early.azimuth && late.fire !== early.fire, `sun ${early.elevation.toFixed(1)} -> ${late.elevation.toFixed(1)}, braziers ${early.fire.toFixed(2)} -> ${late.fire.toFixed(2)}, lanterns ${early.lamps.toFixed(2)} -> ${late.lamps.toFixed(2)}`)
  }
  const dusk = await pass(16)
  await shot('twilight-2')
  say('late dusk: braziers and lanterns at their brightest', dusk.fire > 1.15 && dusk.lamps > 1, `${dusk.calls} draw calls`)
  if (OUT) {
    // the city's own light, for comparison
    await page.evaluate(() => { const { arc } = window.sun; window.kept = [arc.air.update, arc.air.setTimeOfDay]; Object.assign(arc.air, arc.was) })
    for (const hour of ['dawn', 'twilight']) { await turn(hour); await pass(0.1); await shot(`${hour}-0-without`) }
    await page.evaluate(() => { const { air } = window.sun.arc; [air.update, air.setTimeOfDay] = window.kept })
  }

  await turn('goldenHour')
  const buttons = () => page.evaluate(() => document.querySelectorAll('button').length)
  const had = await buttons()
  await pass(0.1)
  await page.evaluate(() => window.__bastions.cityDefend(true))
  await pass(0.1)
  await shot('defend-golden')
  await pass(6)
  const mid = await pass(1)
  say('on the walls the day runs on by itself', mid.hour === 'twilight' && mid.changing && mid.time === 'twilight', JSON.stringify(mid))
  // (the raid stands still while its light goes on, once what it brings along has been drawn: that has shaders of its own)
  let still = 0
  for (let calm = 0, i = 0; calm < 4 && i < 30; i++) {
    const n = (await pass(0.001)).programs
    calm = n === still ? calm + 1 : 0
    still = n
    await page.waitForTimeout(700)
  }
  await page.evaluate(() => { const { air } = window.sun.arc; for (let i = 0; i < 1500; i++) air.update(0.1, { x: 0, y: 3, z: 30 }) })
  const end = await pass(0.001)
  await shot('defend-dusk')
  say('and ends in torchlight', !end.changing && end.leant === 1 && end.fire > 1.15, JSON.stringify(end))
  // (one is the city's own: its sky reflection is made anew after every change of hour)
  say('no shader is made for it', end.programs <= still + 1 && programs <= first.programs, `city ${first.programs} -> ${programs}, walls ${still} -> ${end.programs}`)
  await page.evaluate(() => window.__bastions.cityDefend(false))
  await pass(0.1)
  say('no button is put on the page', (await buttons()) <= had, `${had}`)
  await page.evaluate(() => window.__bastions.closeCity())
  await page.waitForFunction(() => window.sun.arc === null, null, { polling: 100, timeout: 20000 }).catch(() => {})
  say('nothing is left after leaving', await page.evaluate(() => window.sun.arc === null))
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
