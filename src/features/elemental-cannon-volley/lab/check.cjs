// The volley in the running game (`npm run dev` first), one raid a run. PASS / FAIL.
// env: PORT (47321), FACTION (flame), PHONE=1 (844x390 touch) or PHONE=tall (390x844), QUALITY (low), OUT=<folder> (pictures)
const { chromium } = require('playwright')
const fs = require('fs')
const env = process.env
const faction = env.FACTION || 'flame'
const quality = env.QUALITY || 'low'
const size = env.PHONE === 'tall' ? { width: 390, height: 844 } : env.PHONE ? { width: 844, height: 390 } : { width: 1280, height: 800 }
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${faction} ${size.width}x${size.height}: ${what}`, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: size, serviceWorkers: 'block', ...(env.PHONE ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(200000)
  const errors = []
  let own = '/src/features/elemental-cannon-volley/register.ts'
  page.on('request', (r) => { if (r.url().includes('/elemental-cannon-volley/register.ts')) own = r.url() })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /cannon-volley|THREE\.WebGLProgram/.test(m.text())) errors.push(m.text().slice(0, 500)) })
  // the bursts' shader is the only one with `vRound`
  await page.addInitScript(() => {
    window.made = 0
    const gl = WebGL2RenderingContext.prototype
    const { shaderSource } = gl
    gl.shaderSource = function (sh, text) { if (/attribute vec4 iAxis/.test(text)) window.made++; return shaderSource.call(this, sh, text) }
  })
  await page.addInitScript(([f, q]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q, reduceMotion: false }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [faction, quality])
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async (a) => { window.cv = (await import(a)).default }, own)
  await page.evaluate((q) => window.__bastions.openCity(undefined, { quality: q, time: 'goldenHour' }), quality)
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 100 })
  await page.evaluate(() => window.__bastions.cityDefend(true))
  await page.waitForFunction(() => window.cv.now && !document.querySelector('.ebct-manning'), null, { polling: 50 })
  await page.evaluate(() => window.__bastions.cityHold(true))
  /** The city's own steps, and ours after each (the game's frame is not run while the city is held). */
  const run = (s, step = 1 / 60) => page.evaluate(([s, h]) => {
    for (let t = 0; t < s - 1e-6; t += h) { window.__bastions.cityRun(h, false); window.cv.now.update(h) }
    window.__bastions.cityRun(1e-4, true)
  }, [s, step])
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: `${env.OUT}/${faction}${env.PHONE ? `-phone${env.PHONE}` : ''}-${n}.png` })
  }
  // (the scouts' report of another feature holds the raid until it is read)
  await run(0.2)
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => /^To the walls/.test(b.textContent.trim())), null, { timeout: 8000, polling: 100 }).catch(() => {})
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /^To the walls/.test(b.textContent.trim()))?.click())
  await run(0.1)
  const before = await page.evaluate(() => window.made)

  // a gunner's shot, seen from beside the wall
  const fire = () => page.evaluate(() => {
    const w = window.__bastions.cityRaid().walls
    w.give('man-cannons')
    const guns = w.cannons.list.filter((c) => Math.abs(c.out) < 0.1).slice(0, 4)
    for (const c of guns) { c.gunner = 900; c.load = 0; c.pitch = -0.12; c.yaw = 0; w.cannons.fire(c) }
    const c = guns[1]
    window.__bastions.cityView([c.x + 7, c.y + 2.2, c.z + 6], [c.x, c.y + 0.3, c.z + 2.5])
    return { x: c.x, y: c.y, z: c.z, n: guns.length }
  })
  const gun = await fire()
  await run(1 / 30)
  await shot('flash')
  await run(0.3)
  await shot('ring')
  await run(0.7)
  await shot('plume')
  const s = await page.evaluate(() => ({ shots: window.cv.now.shots, calls: window.cv.now.group.children.length }))
  say('each gun\'s shot is seen, in two draw calls', s.shots === gun.n && s.calls === 2, JSON.stringify(s))

  // where its shell comes down
  await page.evaluate(() => { window.cv.now.fronts = 0 })
  await page.evaluate(() => {
    const b = window.__bastions
    const w = b.cityRaid().walls
    const v = window.cv.now
    let at = null
    for (let i = 0; i < 600 && !v.fronts; i++) {
      const f = w.shots.flying.find((q) => q.spec.source === 'cannon' && q.spec.look !== 'shard')
      if (f) at = [f.p.x, 0, f.p.z]
      else { const c = w.cannons.list.find((g) => Math.abs(g.out) < 0.1); c.gunner = 900; c.load = 0; c.pitch = -0.12; w.cannons.fire(c) }
      b.cityRun(1 / 60, false)
      v.update(1 / 60)
    }
    b.cityView([at[0] + 9, 6, at[2] + 11], at)
  })
  await run(0.1)
  await shot('front')
  await run(0.16)
  await shot('front-late')
  say('a front runs out where a shell came down', await page.evaluate(() => window.cv.now.fronts > 0))

  // at the player's own cannon
  await page.evaluate(() => { const b = window.__bastions; b.cityView(null); b.cityWarp(12, 42.6, 0, 7); b.cityRun(0.1); b.cityRaid().walls.useCannon() })
  await run(0.8, 1 / 20)
  const mine = await page.evaluate(() => { const n = window.cv.now.shots; const w = window.__bastions.cityRaid().walls; if (w.manning) w.manning.load = 0; return { n, ok: w.fire() } })
  await run(1 / 30)
  await shot('served')
  say('the player\'s own shot too', mine.ok && (await page.evaluate(() => window.cv.now.shots)) > mine.n)
  const after = await page.evaluate(() => window.made)
  say('our shader is there before the first shot, and made once', before === 1 && after === 1, `${before} -> ${after}`)

  await page.evaluate(() => { window.__bastions.cityRaid().walls.useCannon(); window.__bastions.cityHold(false); window.__bastions.cityDefend(false) })
  await page.waitForFunction(() => !window.cv.now, null, { timeout: 15000 }).catch(() => {})
  say('all of it goes with the raid', await page.evaluate(() => !window.cv.now))
  say('no errors', !errors.length, errors.join('\n'))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error('FAIL', e.message); process.exit(1) })
