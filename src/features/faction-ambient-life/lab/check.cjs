// The plugin in the running game (`npm run dev` first), one city a run: PASS / FAIL, and with OUT=<folder> pictures too.
// env: PORT (47321), FACTION (tide), TIME (goldenHour), QUALITY (medium), PHONE=1 (sideways) or up, OUT, AIMED=1 (only the pictures before its own things)
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { env } = process
const faction = env.FACTION || 'tide'
const time = env.TIME || 'goldenHour'
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', faction, what, more) }
/** camera from .. to */
const SPOTS = {
  outpost: { yard: [[0, 2.6, 24], [0, 5, -10]], sky: [[0, 2.4, 10], [30, 24, -40]], outside: [[4, 3, 50], [-14, 6, 78]], far: [[0, 14, 30], [-60, 20, 160]] },
  city: { wall: [[20, 3, -8], [37, 9, -14]], plaza: [[1.2, 2.5, 28], [0, 7, -10]] },
}

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: env.PHONE === 'up' ? { width: 390, height: 844 } : { width: 844, height: 390 }, hasTouch: !!env.PHONE, isMobile: !!env.PHONE })
  page.setDefaultTimeout(150000)
  const errors = new Set()
  page.on('pageerror', (e) => errors.add(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /ambient life|WebGLProgram/.test(m.text())) errors.add(m.text().slice(0, 600)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: false }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async ([f, t, quality]) => {
    window.fal = (await import('/src/features/faction-ambient-life/register.ts')).default
    window.drawer = (await import('/src/bases/city-expansion/graphics-settings-menu/index.ts')).baseSettings
    window.__bastions.openCity(f, { quality, time: t })
  }, [faction, time, env.QUALITY || 'medium'])
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => { window.__bastions.cityHold(true); window.__bastions.cityRun(2, true) })
  await page.addStyleTag({ content: '.ebct-root > *:not(canvas), body > div:not(.ebct-root) { opacity: 0 !important }' })

  /** Drawn with it and without it, from one spot. */
  const cost = () => page.evaluate(() => {
    const b = window.__bastions
    const { life } = window.fal
    const one = () => { b.cityRun(0, true); const { calls, triangles, programs } = b.cityInfo(); return { calls, triangles, programs } }
    const on = one()
    const was = life.meshes.map((m) => m.visible)
    for (const m of life.meshes) m.visible = false
    const off = one()
    life.meshes.forEach((m, i) => { m.visible = was[i] })
    return { calls: on.calls - off.calls, triangles: on.triangles - off.triangles, whole: on.calls, programs: on.programs, ...life.info().parts }
  })
  if (env.OUT) fs.mkdirSync(env.OUT, { recursive: true })
  let programs = 0
  /** Right before what the plugin itself made, with it and without it. */
  const aimed = async (view) => {
    const at = await page.evaluate(() => {
      const { meshes } = window.fal.life
      const shown = (o) => !o || (o.visible && shown(o.parent))
      const vent = meshes[0].geometry.attributes.aVent
      const out = { column: [[0, 17, 20], [vent.getX(vent.count - 1), 26, vent.getZ(vent.count - 1)]] }
      for (const m of meshes) {
        const at = m.geometry.attributes[m.material.name === 'ambient-streamers' ? 'aFoot' : 'aHome']
        if (!shown(m) || !at || m.material.name === 'ambient-birds') continue
        // the one nearest the yard's middle (not the forge's flue: a roof is in the way), from a few steps nearer still
        let i = 0
        const far = (k) => Math.hypot(at.getX(k), at.getZ(k)) + (m.material.name === 'ambient-ember' && at.getW(k) ? 99 : 0)
        for (let k = 1; k < at.count; k++) if (far(k) < far(i)) i = k
        const [x, y, z, r] = [at.getX(i), at.getY(i), at.getZ(i), far(i)]
        const near = y > 4 ? 14 : 6
        out[m.material.name.slice(8)] = [[x * (1 - near / r), 2.2, z * (1 - near / r)], [x, Math.max(y, 1.4) + 1, z]]
      }
      return out
    })
    // (the same moment twice: the clock stands still for the second)
    for (const [name, [a, b]] of Object.entries(at)) for (const on of [true, false]) {
      await page.evaluate(([from, to, show]) => {
        for (const m of window.fal.life.meshes) m.visible = show
        window.__bastions.cityView(from, to)
        window.__bastions.cityRun(show ? 0.1 : 0, true)
      }, [a, b, on])
      await page.screenshot({ path: path.join(env.OUT, `${faction}-${time}-${view}-${name}-${on ? 'with' : 'without'}.jpg`), type: 'jpeg', quality: 88 })
    }
    await page.evaluate(() => { for (const m of window.fal.life.meshes) m.visible = true })
  }
  for (const [view, spots] of Object.entries(SPOTS).slice(0, env.AIMED ? 1 : 2)) {
    await page.evaluate((v) => document.querySelector(`.ebct-views [data-do="${v}"]`).click(), view)
    for (const [name, at] of env.AIMED ? [] : Object.entries(spots)) {
      await page.evaluate(([a, b]) => { window.__bastions.cityView(a, b); window.__bastions.cityRun(0.2, true) }, at)
      if (env.OUT) await page.screenshot({ path: path.join(env.OUT, `${faction}-${time}-${name}.jpg`), type: 'jpeg', quality: 88 })
    }
    if (env.OUT) await aimed(view)
    const c = await cost()
    say(`${view}: at most 6 draw calls`, c.calls > 0 && c.calls <= 6, JSON.stringify(c))
    programs = c.programs
  }
  const few = await page.evaluate(() => {
    const count = () => window.fal.life.meshes.filter((m) => m.name === 'city-smoke' || m.name === 'city-motes').map((m) => m.geometry.instanceCount)
    window.__bastions.cityRun(0, true)
    const full = count()
    window.drawer.set({ particles: 'few' })
    window.__bastions.cityRun(0, true)
    const less = count()
    window.drawer.set({ particles: 'full' })
    return { full, less, programs: window.__bastions.cityInfo().programs }
  })
  say('Particles few: about a third, no shader made', few.less.every((n, i) => Math.abs(n - few.full[i] * 0.35) <= 1) && few.programs === programs, JSON.stringify(few))
  await page.evaluate(() => window.__bastions.closeCity())
  await page.waitForTimeout(400)
  const after = await page.evaluate(async () => ({ life: window.fal.life, running: (await import('/src/features/registry.ts')).features.running.includes('faction-ambient-life') }))
  say('gone with the city, and still running', after.life === null && after.running)
  say('no errors', !errors.size, [...errors].slice(0, 5).join('\n'))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
