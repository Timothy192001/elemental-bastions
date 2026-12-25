// The yard goods in the running game (`npm run dev` first; a fresh one after an edit). PASS / FAIL: goods in both views, at
// most five draw calls more, no button more, none in Defend, no shader error, all gone with the city.
// env: PORT (47321), FACTION (stone), QUALITY (high; low = a phone's), OUT=<folder> (pictures), TIME (goldenHour),
// SIDE=outpost or city (only that view), VIEWS=forge,... (only these), WITHOUT=1 (pictures without the goods as well), DEFEND=0 (without that part), PORTRAIT=1
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const env = process.env
const faction = env.FACTION || 'stone'
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', faction, what, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: env.PORTRAIT ? { width: 390, height: 844 } : { width: 844, height: 390 }, serviceWorkers: 'block' })
  const page = await ctx.newPage()
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /WebGLProgram|yard goods/.test(m.text())) errors.push(m.text().slice(0, 900)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async () => { window.goods = (await import('/src/features/city-blacksmith-market-props/register.ts')).default })
  await page.evaluate(([f, q, time]) => window.__bastions.openCity(f, { quality: q, time }), [faction, env.QUALITY || 'high', env.TIME || 'goldenHour'])
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.cityHold(true))
  const buttons = () => page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.offsetParent).length)
  const draw = () => page.evaluate(() => { window.__bastions.cityRun(0.04, true); return window.__bastions.cityInfo().calls })
  const showing = (on) => page.evaluate((v) => { window.goods.yards.goods.group.visible = v }, on)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.locator('.ebct-root canvas').first().evaluate((c) => { for (const e of document.querySelectorAll('.ebct-root > *, body > *')) if (!e.contains(c)) e.style.visibility = 'hidden' })
    await page.screenshot({ path: path.join(env.OUT, `${faction}-${n}.jpg`), type: 'jpeg', quality: 90 })
  }
  const clicks = (view) => page.evaluate((v) => document.querySelector(`.ebct-top [data-do="${v}"]`).click(), view)
  const count = await buttons()
  for (const view of env.SIDE ? [env.SIDE] : ['outpost', 'city']) {
    if (view === 'city') await clicks('city')
    // a camera for each yard, from what stands in it
    const { all, cams } = await page.evaluate(() => {
      const { goods } = window.goods.yards.now()
      const of = (yard, kinds) => goods.filter((g) => g.yard === yard && kinds.includes(g.kind))
      const cam = (list, dx, dz, up = 1.75) => {
        const x = list.reduce((n, g) => n + g.x, 0) / list.length
        const z = list.reduce((n, g) => n + g.z, 0) / list.length
        return [[x + dx, up, z + dz], [x, 0.5, z]]
      }
      const forge = goods.filter((g) => g.yard === 'forge').sort((a, b) => a.z - b.z)
      const yard = goods.filter((g) => g.yard === 'training').sort((a, b) => a.z - b.z)
      const bales = of('market', ['cloth', 'amphorae'])
      const near = bales.filter((g) => Math.hypot(g.x - bales[0].x, g.z - bales[0].z) < 3)
      const boxes = of('market', ['crates'])
      return {
        all: goods.length,
        cams: {
          forge: cam(forge.slice(0, 2), -0.3, -2.1, 1.7), back: cam(forge.filter((g) => g.z > forge[0].z + 3), 0.6, 3.9),
          rack: cam(yard.filter((g) => g.z > yard[0].z + 9 && Math.abs(g.x) < 26), 0.4, -3.6), bench: cam(yard.filter((g) => g.z < yard[0].z + 3 && Math.abs(g.x) > 26), 0, 4.4),
          cloth: cam(near, Math.abs(near[0].x) < 10 ? Math.sign(near[0].x) * 3 : 0.4, Math.abs(near[0].x) < 10 ? 0.7 : 2.7), crates: cam(boxes.slice(0, 1), -1.4, view(boxes[0])),
        },
      }
      function view(g) { return Math.cos(g.yaw) > 0 ? 3 : -3 }
    })
    say(`goods in the ${view}`, all >= 22, all)
    const calls = []
    for (const n of env.VIEWS ? env.VIEWS.split(',') : Object.keys(cams)) {
      await page.evaluate(([a, b]) => window.__bastions.cityView(a, b), cams[n])
      const a = await draw()
      await shot(`${view}-${n}`)
      await showing(false)
      const b = await draw()
      if (env.WITHOUT) await shot(`${view}-${n}-without`)
      await showing(true)
      calls.push(a - b)
    }
    say('at most five draw calls more', Math.max(...calls) <= 5, calls.join(' '))
  }
  if (env.DEFEND !== '0') {
    await page.evaluate(() => window.__bastions.cityDefend(true))
    say('none in Defend', await page.evaluate(() => !window.goods.yards.goods.group.visible && !window.goods.yards.now().solids.length))
    await page.evaluate(() => window.__bastions.cityDefend(false))
    say('back after it', await page.evaluate(() => window.goods.yards.goods.group.visible))
  }
  say('no button more', (await page.evaluate(() => { window.goods.yards.dispose(); return window.goods.yards })) === null && count > 0 && !(await page.locator('[class*="yard-goods"]').count()), count)
  await draw()
  await page.evaluate(() => window.__bastions.closeCity())
  say('no errors', !errors.length, errors.join('\n').slice(0, 2500))
  await browser.close()
  process.exit(bad ? 1 : 0)
})()
