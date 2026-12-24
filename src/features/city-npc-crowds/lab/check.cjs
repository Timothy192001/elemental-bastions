// The crowd in the running game (`npm run dev` first), one city a run. PASS / FAIL, or with OUT=<folder> pictures.
// env: PORT (47321), FACTION (tide), TIME (goldenHour), PHONE=1 (held sideways) or up, OUT
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const env = process.env
const faction = env.FACTION || 'tide'
const quality = env.PHONE ? 'low' : 'medium'
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: env.PHONE === 'up' ? { width: 390, height: 844 } : { width: 844, height: 390 }, hasTouch: !!env.PHONE, isMobile: !!env.PHONE })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /WebGLProgram/.test(m.text())) errors.push(m.text().slice(0, 600)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium', reduceMotion: false }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  const open = async () => {
    await page.evaluate(async ([f, time, q]) => {
      window.crowds = (await import('/src/features/city-npc-crowds/register.ts')).default
      window.__bastions.openCity(f, { quality: q, time })
    }, [faction, env.TIME || 'goldenHour', quality])
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await page.evaluate(() => window.__bastions.cityHold(true))
  }
  await open()
  const run = (seconds, draw = false) => page.evaluate(([s, d]) => { window.__bastions.cityRun(s, d); return { ...window.crowds.town?.info(), programs: window.__bastions.cityInfo().programs } }, [seconds, draw])
  const view = (v) => page.evaluate((v) => document.querySelector(`.ebct-top [data-do="${v}"]`).click(), v)

  if (env.OUT) {
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.addStyleTag({ content: '.ebct-hint, .ebgd-root { visibility: hidden }' })
    const shot = async (n) => {
      await run(1 / 30, true)
      await page.screenshot({ path: path.join(env.OUT, `${faction}-${env.PHONE ? 'phone-' + env.PHONE + '-' : ''}${env.TIME || 'goldenHour'}-${n}.jpg`), type: 'jpeg', quality: 86 })
    }
    // a fixed camera beside something of the crowd's: a ring, a patrol
    const beside = (what) => page.evaluate((what) => {
      const c = window.crowds.town.crowd
      const at = what === 'ring'
        ? c.places.filter((p) => p.kind === 'talk').sort((a, b) => b.taken.filter((t) => t >= 0 && !c.people[t].way.length).length - a.taken.filter((t) => t >= 0 && !c.people[t].way.length).length)[0]
        : c.squads[0].people[0].body
      const l = Math.hypot(at.x, at.z - 2) || 1
      window.__bastions.cityView([at.x - (at.x / l) * 4.6, 2, at.z - ((at.z - 2) / l) * 4.6], [at.x, 1, at.z])
    }, what)
    await run(8)
    await shot('spawn')
    await beside('ring'); await shot('ring')
    await beside('file'); await shot('file')
    await page.evaluate(() => window.__bastions.cityView(null))
    await view('city')
    await run(12)
    await shot('city')
    await beside('ring'); await shot('city-ring')
    await page.evaluate(() => window.__bastions.cityView([0, 14, 27], [0, 0, 0])); await shot('city-above')
    console.log(JSON.stringify(await run(0)), [...new Set(errors)].join('\n'))
    await browser.close()
    return
  }

  const first = await run(2, true)
  say('the crowd is there from the first step', first.people >= 14 && first.visible, JSON.stringify(first))
  const cost = await page.evaluate(() => {
    const { town } = window.crowds
    const b = window.__bastions
    b.cityRun(0, true)
    const on = b.cityInfo()
    town.bodies.group.visible = false
    b.cityRun(0, true)
    const off = b.cityInfo()
    town.bodies.group.visible = true
    // what a frame of it takes on this machine: rules and figures, no picture
    const at = { x: 0, z: 15, yaw: 0, speed: 0 }
    const cam = { position: { x: 0, z: 19 } }
    const shapes = town.shapes
    const spans = []
    for (let i = 0; i < 400; i++) { const t = performance.now(); town.update(1 / 60, at, cam, shapes); spans.push(performance.now() - t) }
    spans.sort((x, y) => x - y)
    return { calls: on.calls - off.calls, triangles: on.triangles - off.triangles, of: [off.calls, off.triangles], ms: +spans[200].toFixed(2), slow: +spans[395].toFixed(2) }
  })
  say('few draw calls and triangles', cost.calls <= (quality === 'low' ? 4 : 12) && cost.triangles <= (quality === 'low' ? 75000 : 300000), JSON.stringify(cost))
  const later = await run(20, true)
  say('they talk and they walk', later.talking >= 2 && later.walking >= 2, JSON.stringify(later))
  say('no shader is made while one walks', later.programs === first.programs, `${first.programs} -> ${later.programs}`)
  const walls = () => page.evaluate(() => {
    const { crowd } = window.crowds.town
    return crowd.people.filter((p) => !crowd.grid.free(p.body.x, p.body.z)).length
  })
  say('nobody stands in a wall', !(await walls()))
  // walk up to somebody
  const met = await page.evaluate(() => {
    const { crowd } = window.crowds.town
    const p = crowd.people.find((q) => !q.squad && !q.way.length)
    window.__bastions.cityWarp(p.body.x + 1.5, p.body.z, 0)
    window.__bastions.cityRun(1)
    return crowd.info().greeting
  })
  say('somebody greets the player', met >= 1, String(met))
  await view('city')
  const giant = await run(15, true)
  say('the Giant City has them too', giant.view === 'city' && giant.people === first.people && giant.programs <= later.programs + 40 && !(await walls()), JSON.stringify(giant))
  const again = await run(5, true)
  say('no shader is made there either', again.programs === giant.programs)
  await page.evaluate(() => window.__bastions.cityDefend(true))
  say('nobody walks about while the walls are held', !(await run(0.2)).visible)
  await page.evaluate(() => window.__bastions.cityDefend(false))
  say('and they are back afterwards', (await run(0.2)).visible)
  await page.evaluate(() => window.__bastions.closeCity())
  await page.waitForTimeout(500)
  say('gone after leaving', await page.evaluate(() => !window.crowds.town))
  await open()
  await run(1, true)
  say('there again the second time', (await run(0)).people === first.people)
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
