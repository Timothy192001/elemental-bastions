// The plugin in the running game (`npm run dev` first), one city a run. PASS / FAIL, or with OUT=<folder> pictures.
// env: PORT (47321), FACTION (tide), TIME (goldenHour), PHONE=1, OUT
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const env = process.env
const faction = env.FACTION || 'tide'
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: !!env.PHONE, isMobile: !!env.PHONE })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /not compiled|WebGLProgram/.test(m.text())) errors.push(m.text().slice(0, 600)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium', reduceMotion: false }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  const open = async () => {
    await page.evaluate(async ([f, time, quality]) => {
      window.cwb = (await import('/src/features/city-wildlife-banners/register.ts')).default
      window.set = (await import('/src/bases/city-expansion/graphics-settings-menu/index.ts')).baseSettings
      window.__bastions.openCity(f, { quality, time })
    }, [faction, env.TIME || 'goldenHour', env.PHONE ? 'low' : 'medium'])
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await page.evaluate(() => { window.__bastions.cityHold(true); window.__bastions.cityRun(0.1, true) })
    await page.waitForFunction(() => { if (!window.cwb.life) window.__bastions.cityRun(0, true); return !!window.cwb.life }, null, { polling: 300 })
    await page.evaluate(() => window.__bastions.cityRun(0, true))
    await page.waitForFunction(() => window.cwb.life.ready, null, { polling: 100 })
    await page.evaluate(() => { for (const e of document.querySelectorAll('.ebct-hint, .ebgd-root')) e.style.visibility = 'hidden' })
  }
  await open()
  const look = (from, to) => page.evaluate(([a, b]) => { window.__bastions.cityView(a, b); window.__bastions.cityRun(1 / 30, true); return { ...window.cwb.life.info(), calls: window.__bastions.cityInfo().calls, programs: window.__bastions.cityInfo().programs } }, [from, to])

  if (env.OUT) {
    fs.mkdirSync(env.OUT, { recursive: true })
    const shot = async (n, from, to) => {
      await look(from, to)
      await page.screenshot({ path: path.join(env.OUT, `${faction}-${env.TIME || 'goldenHour'}-${n}.jpg`), type: 'jpeg', quality: 86 })
    }
    await shot('plaza', [0, 2.6, 21], [0, 2.8, 0])
    await shot('wall', [22, 2.4, -14], [37, 3, -20])
    await shot('birds', [0, 2, 20], [6, 24, -20])
    await page.evaluate(() => document.querySelector('.ebct-top [data-do="city"]').click())
    await shot('city', [20, 3, -10], [37, 5, -6])
    console.log(JSON.stringify(await look(null)), errors.join('\n'))
    await browser.close()
    return
  }
  const i = await look([0, 2.6, 21], [0, 2.8, 0])
  say('banners, particles and birds are there', i.banners['banners-plaza'] === 4 && i.banners['banners-outpost'] >= 10 && i.banners['banners-city'] >= 10 && i.particles > 0 && i.birds > 0, JSON.stringify(i))
  // what it costs: the same picture without it
  const cost = await page.evaluate(() => {
    const l = window.cwb.life
    const b = window.__bastions
    const mine = [...l.banners, l.drift, l.birds]
    b.cityRun(0, true)
    const on = b.cityInfo()
    for (const m of mine) m.visible = false
    b.cityRun(0, true)
    const off = b.cityInfo()
    for (const m of mine) m.visible = true
    return { calls: on.calls - off.calls, triangles: on.triangles - off.triangles }
  })
  say('at most four draw calls and 8000 triangles', cost.calls > 0 && cost.calls <= 4 && cost.triangles <= 8000, JSON.stringify(cost))
  await page.evaluate(() => window.set.set({ particles: 'few' }))
  const few = await look([0, 2.6, 21], [0, 2.8, 0])
  say('Particles few: about a third, no shader made', Math.abs(few.particles - i.particles * 0.35) <= 1 && few.programs === i.programs, `${i.particles} -> ${few.particles}, programs ${i.programs} -> ${few.programs}`)
  await page.evaluate(() => window.set.set({ particles: 'full' }))
  const left = () => page.evaluate(async () => {
    const { features } = await import('/src/features/registry.ts')
    const proto = Object.getPrototypeOf(features.ctx.scene)
    return !window.cwb.life && !window.cwb.seeking && ['updateMatrixWorld', 'onBeforeRender', 'onAfterRender'].every((k) => !Object.hasOwn(proto, k)) && features.running.length
  })
  await page.evaluate(() => window.__bastions.closeCity())
  await page.waitForTimeout(500)
  const running = await left()
  say('nothing left behind after leaving, every feature still runs', running >= 7, String(running))
  await open()
  say('there again the second time', (await look(null)).particles === i.particles)
  await page.evaluate(() => window.__bastions.closeCity())
  await page.waitForTimeout(500)
  say('and gone again', !!(await left()))
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
