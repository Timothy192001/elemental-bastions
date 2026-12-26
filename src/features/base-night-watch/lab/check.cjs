// The night watch in the running game (`npm run dev` freshly started), one base a run. PASS / FAIL, and with OUT=<folder>
// pictures. env: PORT (47321), FACTION (stone), QUALITY (medium), PHONE=1 (held sideways) or up
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { env } = process
const faction = env.FACTION || 'stone'
const quality = env.PHONE ? 'low' : env.QUALITY || 'medium'
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: env.PHONE === 'up' ? { width: 390, height: 844 } : { width: 844, height: 390 }, hasTouch: !!env.PHONE, isMobile: !!env.PHONE })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /WebGLProgram|night watch/.test(m.text())) errors.push(m.text().slice(0, 600)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium', reduceMotion: false }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    // every shader made, by its name
    window.shaders = []
    const { shaderSource } = WebGL2RenderingContext.prototype
    WebGL2RenderingContext.prototype.shaderSource = function (o, text) {
      window.shaders.push(/SHADER_NAME (.*)/.exec(text)?.[1] ?? '?')
      shaderSource.call(this, o, text)
    }
  }, faction)
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async ([f, q]) => {
    window.night = (await import('/src/features/base-night-watch/register.ts')).default
    window.__bastions.openCity(f, { quality: q, time: 'midday' })
  }, [faction, quality])
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.cityHold(true))
  const run = (s, draw = false) => page.evaluate(([s, d]) => {
    window.__bastions.cityRun(s, d)
    const { calls, triangles, programs, view } = window.__bastions.cityInfo()
    return { ...window.night.watch?.info(), calls, triangles, programs, view }
  }, [s, draw])
  const buttons = () => page.evaluate(() => document.querySelectorAll('.ebct-root button').length)

  if (env.OUT) {
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.addStyleTag({ content: '.ebgd-root { visibility: hidden }' })
  }
  const shot = async (name, from, to) => {
    if (!env.OUT) return
    if (from) await page.evaluate(([a, b]) => window.__bastions.cityView(a, b), [from, to])
    await run(0.03, true)
    await page.screenshot({ path: path.join(env.OUT, `${faction}-${env.PHONE || quality}-${name}.jpg`), type: 'jpeg', quality: 88 })
  }

  const day = await run(1, true)
  say('nobody by day', day.duty === false && day.out.length === 0 && day.visible === false)
  const had = await buttons()
  const made = await page.evaluate(() => window.shaders.length)
  await shot('day')
  await page.evaluate(() => window.__bastions.cityTime('night'))
  // (the hour takes a while to turn, and then the watch comes where nobody looks)
  let info = await run(1)
  for (let i = 0; i < 30 && info.out.length < 2; i++) info = await run(1)
  say('two guards with lit lanterns at night', info.out.length === 2 && info.lanterns.every((l) => l > 0.8), JSON.stringify(info))
  for (const g of info.out) {
    await page.evaluate(([a, b]) => window.__bastions.cityView(a, b), [[g.x * 0.7, 3, g.z * 0.7], [g.x, 1, g.z]])
    await run(0.03, true)
  }
  // (the sky's light is worked out anew for the hour, watch or no watch)
  const more = (await page.evaluate((n) => window.shaders.slice(n), made)).filter((n) => n !== 'SphericalGaussianBlur')
  say('no shader is made at dusk', !more.length, more.join(' '))
  await page.evaluate(() => window.__bastions.cityView(null))
  await run(4)
  await shot('night')
  for (const k of [0, 1]) {
    const g = (await run(0.5)).out[k]
    const s = Math.sin(g.yaw), c = Math.cos(g.yaw)
    // from before them, to the yard's side
    const side = Math.sign(-g.x) * Math.sign(c || 1)
    await shot(`guard-${k}`, [g.x + s * 2.6 + c * 1.5 * side, 1.7, g.z + c * 2.6 - s * 1.5 * side], [g.x, 1.05, g.z])
    await shot(`wide-${k}`, [g.x + s * 9 + c * 4 * side, 3, g.z + c * 9 - s * 4 * side], [g.x, 1, g.z])
    if (env.OUT) for (let n = 0; n < 4; n++) {
      const w = (await run(0.25)).out[k]
      const d = Math.sign(-w.x)
      await shot(`step-${k}-${n}`, [w.x + d * 3, 1.2, w.z], [w.x, 0.95, w.z])
    }
  }
  const drawn = await page.evaluate(() => {
    const { watch } = window.night
    const g = watch.posts[0].sentry
    window.__bastions.cityView([g.x * 0.8, 2, g.z + 6], [g.x, 1, g.z])
    const count = () => { window.__bastions.cityRun(0, true); const { calls, triangles } = window.__bastions.cityInfo(); return { calls, triangles } }
    const on = count()
    const parent = watch.group.parent
    parent.remove(watch.group)
    const off = count()
    parent.add(watch.group)
    return { calls: on.calls - off.calls, triangles: on.triangles - off.triangles, of: off.calls }
  })
  say('few draw calls', drawn.calls > 0 && drawn.calls <= 8, JSON.stringify(drawn))
  const later = await run(20)
  say('they walk', later.out.some((g, i) => Math.hypot(g.x - info.out[i].x, g.z - info.out[i].z) > 3))
  say('no new button on the page', (await buttons()) === had, `${had}`)
  await page.evaluate(() => window.__bastions.closeCity())
  await page.waitForTimeout(300)
  say('gone with the base', await page.evaluate(() => window.night.watch === null))
  say('no errors', !errors.length, errors.slice(0, 4).join('\n'))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
