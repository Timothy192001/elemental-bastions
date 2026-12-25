// The worn floors in the running game (`npm run dev` first; a fresh one after an edit). PASS / FAIL: every floor is dressed,
// also in Defend; no draw call and no button more; no error; all gone again.
// env: PORT (47321), FACTION (stone), QUALITY (high; low = a phone's), OUT=<folder> (pictures with it and without it),
// VIEWS=a,b (only these), TIME (goldenHour), SIDE=city, DEFEND=0 (without that part), PORTRAIT=1
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const env = process.env
const faction = env.FACTION || 'stone'
const quality = env.QUALITY || 'high'
const VIEWS = {
  street: [[1, 1.9, 21], [-1.5, 0, 13]],
  yard: [[9, 2.4, 14], [15, 0, 4]],
  wall: [[-22, 2, 27], [-33, 0.4, 33]],
  pit: [[14, 3, -7], [25, 0, -17]],
  above: [[24, 22, 34], [-2, 0, 0]],
  outer: [[2, 2.6, 47], [-6, 0, 58]],
}
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', faction, what, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: env.PORTRAIT ? { width: 390, height: 844 } : { width: 844, height: 390 }, serviceWorkers: 'block' })
  const page = await ctx.newPage()
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /WebGLProgram|city paving detail/.test(m.text())) errors.push(m.text().slice(0, 900)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async () => { window.pave = (await import('/src/features/city-paving-stone-detail/register.ts')).default })
  await page.evaluate(([f, q, time]) => window.__bastions.openCity(f, { quality: q, time }), [faction, quality, env.TIME || 'goldenHour'])
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.cityHold(true))
  if (env.SIDE === 'city') await page.evaluate(() => document.querySelector('.ebct-top [data-do="city"]').click())
  const draw = () => page.evaluate(() => {
    window.__bastions.cityRun(0.04, true)
    const { calls, programs, failed } = window.__bastions.cityInfo()
    return { calls, programs, failed }
  })
  const kinds = () => page.evaluate(() => [...(window.pave.floor?.worn.values() ?? [])].sort().join())
  const buttons = () => page.evaluate(() => document.querySelectorAll('.ebct-root button').length)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.locator('.ebct-root canvas').first().evaluate((c) => { for (const e of document.querySelectorAll('.ebct-root > *, body > *')) if (!e.contains(c)) e.style.visibility = 'hidden' })
    await page.screenshot({ path: path.join(env.OUT, `${faction}-${n}.jpg`), type: 'jpeg', quality: 88 })
  }
  const views = env.VIEWS ? env.VIEWS.split(',') : Object.keys(VIEWS)
  const look = (n) => page.evaluate(([a, b]) => window.__bastions.cityView(a, b), VIEWS[n])

  const worn = await kinds()
  say('the floors are dressed', /court/.test(worn) && /earth/.test(worn) && /road/.test(worn), worn)
  const first = {}
  await look(views[0])
  const opened = await draw()
  for (const n of views) {
    await look(n)
    first[n] = await draw()
    await shot(`${n}-with`)
  }
  const before = await buttons()

  if (env.DEFEND !== '0') {
    await page.evaluate(() => window.__bastions.cityDefend(true))
    say('and the field of Defend', (await kinds()).split(',').length > worn.split(',').length, await kinds())
    await draw()
    await page.evaluate(() => window.__bastions.cityDefend(false))
  }

  await page.evaluate(() => window.pave.floor.dispose())
  const after = {}
  for (const n of views) {
    await look(n)
    after[n] = await draw()
    await shot(`${n}-without`)
  }
  say('no draw call more', views.every((n) => first[n].calls <= after[n].calls), views.map((n) => `${n} ${first[n].calls}/${after[n].calls}`).join(' '))
  say('no button more', before === await buttons(), before)
  const gone = await page.evaluate(() => { window.__bastions.closeCity(); return window.pave.floor === null })
  say('gone with the city', gone)
  say('no errors', !errors.length, errors.join('\n').slice(0, 2500))
  console.log('programs', opened.programs, first[views.at(-1)].programs)
  await browser.close()
  process.exit(bad ? 1 : 0)
})()
