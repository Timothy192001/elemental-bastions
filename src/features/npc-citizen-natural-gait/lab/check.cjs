// The walk in the running game (`npm run dev` first), one city a run: PASS / FAIL, and with OUT=<folder> strips of pictures
// of a citizen, a recruit and a guard from the side.
// env: PORT (47321), FACTION (tide), VIEW=city for the Giant City, PLAIN=1 the game without this feature, OUT
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { PORT = 47321, FACTION = 'tide', VIEW, PLAIN, OUT } = process.env
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 380, height: 460 } })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 400)) })
  if (PLAIN) await page.route('**/npc-citizen-natural-gait/live.ts*', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export const wearGait = () => () => {}' }))
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: false }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, FACTION)
  await page.goto(`http://127.0.0.1:${PORT}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async (f) => {
    window.crowds = (await import('/src/features/city-npc-crowds/register.ts')).default
    window.clearanceOf = (await import('/src/features/npc-citizen-natural-gait/lab/clearance.ts')).clearanceOf
    window.__bastions.openCity(f, { quality: 'medium', time: 'goldenHour' })
  }, FACTION)
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate((v) => {
    window.__bastions.cityHold(true)
    if (v) document.querySelector(`.ebct-top [data-do="${v}"]`).click()
    window.__bastions.cityRun(4)
  }, VIEW)

  // every arm of everybody who walks, on the real meshes, for some seconds
  const seen = await page.evaluate(() => {
    const { system } = window.crowds.town.bodies
    const by = new Map(system.figures.map((f) => [f.shown, f]))
    const measure = new Map()
    const out = {}
    const since = new Map()
    const { solver } = system
    const { solve } = solver
    let n = 0
    solver.solve = function (p, ...rest) {
      solve.call(this, p, ...rest)
      const f = by.get(p)
      // (while somebody is posed their `speed` reads 0: live.ts)
      if (!f) return
      if (Math.hypot(f.mind.vx, f.mind.vz) < 0.7) return void since.set(f, f.mind.clock)
      // (the first steps come out of the standing pose, which has its own arms)
      const setting = f.mind.clock - (since.get(f) ?? 0) < 0.4
      if (n++ % 9) return
      if (!measure.has(f)) measure.set(f, window.clearanceOf(f.mind.role, f.outfit.shown))
      const c = measure.get(f)(this)
      const o = (out[f.mind.role + (setting ? ' setting off' : '')] ??= { looks: 0, deep: 0, poke: 0 })
      o.looks++
      o.deep = Math.max(o.deep, ...c.deep)
      o.poke = Math.max(o.poke, ...c.poke)
    }
    for (let i = 0; i < 20; i++) window.__bastions.cityRun(1)
    delete solver.solve
    return out
  })
  for (const [role, o] of Object.entries(seen)) {
    if (role.endsWith('off')) console.log('    ', role, JSON.stringify(o))
    else say(`${role}: arms clear of body and clothes`, o.deep < 0.012 && o.poke < 0.03, JSON.stringify(o))
  }
  say('somebody walked', Object.keys(seen).length >= 2)

  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    await page.addStyleTag({ content: 'body *:not(canvas):not(:has(canvas)) { visibility: hidden !important }' })
    for (const role of ['villager', 'recruit', 'guard']) {
      const shots = []
      let who = -1
      for (let tries = 0; who < 0 && tries < 50; tries++) who = await page.evaluate((r) => {
        window.__bastions.cityRun(0.5)
        const f = window.crowds.town.bodies.system.figures.find((g) => g.mind.role === r && g.mind.speed > 0.9 && !(r === 'villager' && g.outfit.shown[19]))
        return f ? f.mind.id : -1
      }, role)
      if (who < 0) { console.log('nobody to picture:', role); continue }
      for (let i = 0; i < 8; i++) {
        await page.evaluate((id) => {
          window.__bastions.cityRun(0.14)
          const m = window.crowds.town.bodies.system.figures.find((f) => f.mind.id === id).mind
          const a = m.yaw + 1.15
          window.__bastions.cityView([m.x + Math.sin(a) * 2.9, 1.35, m.z + Math.cos(a) * 2.9], [m.x, 0.92, m.z])
          window.__bastions.cityRun(1 / 60, true)
        }, who)
        shots.push((await page.screenshot({ type: 'jpeg', quality: 85 })).toString('base64'))
      }
      const sheet = await browser.newPage({ viewport: { width: 1520, height: 920 } })
      await sheet.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(4,380px)">${shots.map((s) => `<img src="data:image/jpeg;base64,${s}">`).join('')}`)
      await sheet.screenshot({ path: path.join(OUT, `${FACTION}-${PLAIN ? 'before' : 'after'}-${role}.jpg`), type: 'jpeg', quality: 85 })
      await sheet.close()
    }
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
