// The scatter in the running game (`npm run dev` first; a fresh one after an edit). PASS / FAIL: one draw call more and no
// button; the pool is filled anew as the eye moves; no error; gone with the city.
// env: PORT (47321), FACTION (stone), QUALITY (high; low = a phone's), OUT=<folder> (pictures with it and without it),
// VIEWS=a,b (only these), TIME (goldenHour), SIDE=city, PORTRAIT=1
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const env = process.env
const faction = env.FACTION || 'stone'
const VIEWS = {
  kerb: [[-3.6, 1.1, 62.5], [-7.6, 0, 65.4]],
  house: [[-17, 0.9, 36.6], [-19.5, 0.1, 39.6]],
  wall: [[-32, 1.5, 24], [-37, 0.1, 19]],
  street: [[1, 1.9, 21], [-1.5, 0, 13]],
  corner: [[31, 1.6, -30], [36.5, 0.1, -38]],
  foot: [[-35.2, 0.8, 21.5], [-36.9, 0.1, 20]],
  outer: [[2, 1.7, 55], [-5, 0, 61]],
  above: [[24, 14, 30], [2, 0, 6]],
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
  page.on('console', (m) => { if (m.type() === 'error' || /WebGLProgram|ground scatter/.test(m.text())) errors.push(m.text().slice(0, 900)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: false }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async () => { window.strewn = (await import('/src/features/city-ground-foliage-scatter/register.ts')).default })
  await page.evaluate(([f, q, time]) => window.__bastions.openCity(f, { quality: q, time }), [faction, env.QUALITY || 'high', env.TIME || 'goldenHour'])
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.cityHold(true))
  if (env.SIDE === 'city') await page.evaluate(() => document.querySelector('.ebct-top [data-do="city"]').click())
  const draw = () => page.evaluate(() => {
    window.__bastions.cityRun(0.04, true)
    const { calls, programs, triangles } = window.__bastions.cityInfo()
    const m = window.strewn.scatter?.mesh
    return { calls, programs, triangles, count: m?.count ?? 0, first: m ? [m.instanceMatrix.array[12], m.instanceMatrix.array[14]].join() : '' }
  })
  const buttons = () => page.evaluate(() => document.querySelectorAll('button').length)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.locator('.ebct-root canvas').first().evaluate((c) => { for (const e of document.querySelectorAll('.ebct-root > *, body > *')) if (!e.contains(c)) e.style.visibility = 'hidden' })
    await page.screenshot({ path: path.join(env.OUT, `${faction}-${n}.jpg`), type: 'jpeg', quality: 90 })
  }
  const views = env.VIEWS ? env.VIEWS.split(',') : Object.keys(VIEWS)
  const look = (n) => page.evaluate(([a, b]) => window.__bastions.cityView(a, b), VIEWS[n])

  const withIt = {}
  for (const n of views) {
    await look(n)
    withIt[n] = await draw()
    await shot(`${n}-with`)
  }
  const seen = Object.values(withIt)
  say('something lies about', seen.every((d) => d.count > 20), seen.map((d) => d.count).join())
  if (views.length > 1) say('the pool follows the eye', new Set(seen.map((d) => d.first)).size > 1)
  const before = await buttons()
  await page.evaluate(() => window.strewn.scatter.dispose())
  const without = {}
  for (const n of views) {
    await look(n)
    without[n] = await draw()
    await shot(`${n}-without`)
  }
  say('one draw call', views.every((n) => withIt[n].calls - without[n].calls <= 1), views.map((n) => `${n} ${withIt[n].calls}/${without[n].calls}`).join(' '))
  console.log('triangles', views.map((n) => `${n} ${withIt[n].triangles}/${without[n].triangles}`).join(' '), 'programs', seen.map((d) => d.programs).join())
  say('no button more', before === await buttons(), before)
  say('gone with the city', await page.evaluate(() => { window.__bastions.closeCity(); return window.strewn.scatter === null }))
  say('no errors', !errors.length, errors.join('\n').slice(0, 2500))
  await browser.close()
  process.exit(bad ? 1 : 0)
})()
