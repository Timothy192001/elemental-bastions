// The shimmer in the running game (a fresh `npm run dev`: after an edit the page has two copies), one city or one match a
// run. PASS / FAIL: the surfaces are found, no shader fails, at most one more draw call, nothing new on the page, and
// nothing is left behind.
// env: PORT (47321), CITY (tide) or MODE (siege | duel | trial | trial2 ...) with MAP and SIDE (fire), SIZE (844x390),
// QUALITY (low), OUT=<folder> (pictures), PLAIN=1 (a match's pictures without the shimmer), ONLY=lava (one of a match's views), VIEWS=json of { name: [from, to] } for others than the usual ones
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { PORT = 47321, CITY = 'tide', MODE, MAP, SIDE = 'fire', SIZE = '844x390', QUALITY = 'low', OUT, VIEWS, PLAIN, ONLY } = process.env
const [width, height] = SIZE.split('x').map(Number)
const what = MODE ? `${MODE}${MAP ? `-${MAP}` : ''}` : CITY
let bad = 0
const say = (line, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, line, more) }

/** Where to look from in each city, and at what. */
const LOOK = {
  tide: { yard: [[-6, 2.2, 16], [0, 0, 4]], water: [[4, 2, 11], [0, 0.6, 6]] },
  flame: { yard: [[-5, 2.2, 17], [0, 0, 6]], rings: [[2, 2.4, 17], [0, 0, 9]] },
  stone: { yard: [[-6, 2.2, 18], [2, 0, 2]], floor: [[0, 1.5, 14], [0, 0, 9]] },
  gale: { yard: [[-4, 3, 20], [2, 5, -20]], walls: [[14, 9, 24], [48, 4, -10]] },
}

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const phone = width < 1000
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: phone, hasTouch: phone })).newPage()
  page.setDefaultTimeout(200000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /WebGLProgram|surface shimmer/.test(m.text())) errors.push(m.text().slice(0, 900)) })
  await page.addInitScript(([f, q]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q, reduceMotion: false }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [CITY, QUALITY])
  await page.goto(`http://127.0.0.1:${PORT}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async () => { window.fss = (await import('/src/features/faction-surface-shimmer/register.ts')).default })
  const shot = async (n) => {
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    await page.screenshot({ path: path.join(OUT, `${what}-${n}-${SIZE}.jpg`), type: 'jpeg', quality: 90 })
  }
  const views = VIEWS ? JSON.parse(VIEWS) : null

  if (MODE) {
    await page.evaluate(([side, mode, map]) => {
      const two = { siege: 0, duel: 1, trial: 1, trial2: 1 }[mode]
      return void window.__bastions.startMode(side, { mode, ...(map ? { map } : {}), ...(two ? { duel: { foe: side === 'water' ? 'earth' : 'water', rounds: 1, standoff: false, dojo: null } } : {}) })
    }, [SIDE, MODE, MAP])
    await page.waitForFunction(() => ['intro', 'play'].includes(window.__bastions.state) && document.getElementById('boot').hidden, null, { polling: 300 })
    await page.evaluate(() => { window.__bastions.skipIntro(); window.__bastions.stillFoes(60, true) })
    await page.waitForTimeout(1500)
    const got = await page.evaluate(() => ({ kinds: [...new Set(window.fss.field.surfaces.dressed.values())].sort().join(' '), count: window.fss.field.air.count, over: window.fss.field.surfaces.uniforms.fsTime.value }))
    say('the field is dressed, its clock runs', got.over > 0, JSON.stringify(got))
    const cost = await page.evaluate(() => {
      const { mesh } = window.fss.field.air
      const calls = () => window.__bastions.frameCost(2, false).calls
      const with1 = calls()
      mesh.visible = false
      const without = calls()
      mesh.visible = true
      return { with1, without }
    })
    say('at most one more draw call', cost.with1 - cost.without <= 1, JSON.stringify(cost))
    const spots = views || await page.evaluate(async () => {
      const T = await import('/src/game/terrain.ts')
      const { BASE_POS } = await import('/src/game/elements.ts')
      const at = (x, z, r, up) => { const y = T.heightAt(x, z); return [[x + r, y + up, z + r], [x, y, z]] }
      const { kinds } = { kinds: [...window.fss.field.surfaces.dressed.values()] }
      const out = {}
      const lava = T.HAZARDS.find((h) => h.kind === 'lava'), ice = T.HAZARDS.find((h) => h.kind === 'ice')
      if (kinds.includes('lava') && lava) out.lava = at(lava.x, lava.z, lava.r, 3)
      if (kinds.includes('ice') && ice) out.ice = at(ice.x, ice.z, ice.r, 3)
      if (kinds.includes('lagoon') && T.LAGOON.r) {
        // from over the moat along its shore
        const r = (T.LAGOON.r + T.LAGOON_DRY.r) / 2, p = (a) => [T.LAGOON.x + Math.sin(a) * r, T.LAGOON.z + Math.cos(a) * r]
        const [a, b] = [p(2.2), p(2.45)], y = T.heightAt(...b)
        out.lagoon = [[a[0], y + 3.5, a[1]], [b[0], y, b[1]]]
      }
      if (kinds.includes('gutter')) out.flame = at(BASE_POS.fire.x, BASE_POS.fire.z, 12, 6)
      if (kinds.includes('canal')) { out.tide = at(BASE_POS.water.x, BASE_POS.water.z, 12, 6); out.gale = at(BASE_POS.air.x, BASE_POS.air.z, 40, 9) }
      if (kinds.includes('court')) out.court = at(0, 0, 7, 2.4)
      return out
    })
    if (PLAIN) await page.evaluate(() => { const f = window.fss.field; f.dispose(); f.update = () => undefined })
    if (OUT) for (const [n, [from, to]] of Object.entries(spots)) {
      if (ONLY && !ONLY.split(',').includes(n)) continue
      await page.evaluate(([a, b]) => window.__bastions.pinCamera(a, b), [from, to])
      await page.waitForTimeout(1800)
      await shot(PLAIN ? `${n}-plain` : n)
    }
    await page.evaluate(() => window.__bastions.pinCamera(null))
  } else {
    await page.evaluate(([f, q]) => window.__bastions.openCity(f, { quality: q, time: 'goldenHour' }), [CITY, QUALITY])
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 300 })
    await page.evaluate(() => window.__bastions.cityHold(true))
    const run = (s) => page.evaluate((t) => { window.__bastions.cityRun(t, false); window.__bastions.cityRun(0.02, true) }, s)
    for (const view of ['outpost', 'city']) {
      if (view === 'city') await page.evaluate(() => { const { world } = window.fss.city; return world.switchView('city', { x: 0, z: 28 }) })
      const list = Object.entries(views || LOOK[CITY])
      for (const [n, [from, to]] of OUT ? list : list.slice(0, 1)) {
        await page.evaluate(([a, b]) => window.__bastions.cityView(a, b), [from, to])
        await run(6)
        // (the guide of a first visit is not what is looked at here)
        await page.evaluate(() => { for (const e of document.querySelectorAll('.ebct-hint, .ebgd-root')) e.style.visibility = 'hidden' })
        await shot(`${view}-${n}`)
      }
      const got = await page.evaluate(() => {
        const b = window.__bastions
        const { air, surfaces } = window.fss.city
        b.cityRun(0.01, true)
        const with1 = b.cityInfo().calls
        air.mesh.visible = false
        b.cityRun(0.01, true)
        const without = b.cityInfo().calls
        air.mesh.visible = true
        return { with1, without, cards: air.count, kinds: [...new Set(surfaces.dressed.values())].sort().join(' ') }
      })
      say(`${view}: dressed, at most one more draw call`, got.kinds && got.cards > 0 && got.with1 - got.without <= 1, JSON.stringify(got))
    }
    await page.evaluate(() => window.__bastions.cityDefend(true))
    await run(1)
    say('Defend: nothing drifts before what comes', await page.evaluate(() => window.fss.city.world.view !== 'defend' || window.fss.city.air.count === 0), await page.evaluate(() => window.fss.city.world.view))
    await shot('defend')
    await page.evaluate(() => window.__bastions.closeCity())
    await page.waitForTimeout(600)
    say('nothing is left after leaving', await page.evaluate(() => !window.fss.city || window.fss.city.over))
  }
  const running = await page.evaluate(async () => (await import('/src/features/registry.ts')).features.running.includes('faction-surface-shimmer'))
  say('the feature still runs', running)
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join('\n'))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(what, e.message); process.exit(1) })
