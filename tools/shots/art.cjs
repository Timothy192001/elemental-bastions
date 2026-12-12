// usage: node art.cjs <label> [elements]   -- MASTER_PLAN 6.5 pictures: each element's Art, from the button
// through the wind-up (warning ring, the first-time camera moment) to the hit. Same method as fire.cjs:
// the sim is stepped with advanceSim and frozen between pictures. Saves shots/art-<label>-<element>-<moment>.png.
const { chromium } = require('playwright')
const label = process.argv[2] || 'x'
const want = (process.argv[3] || 'fire,water,air,earth').split(',')
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  for (const el of want) {
    const p = await b.newPage({ viewport: { width: 960, height: 600 } })
    p.on('pageerror', (e) => errors.push(el + ' pageerror ' + e.message))
    p.on('console', (m) => { if (m.type() === 'error') errors.push(el + ' console ' + m.text()) })
    await p.addInitScript(() => { try { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium', damageNumbers: false, reduceMotion: false })) } catch {} })
    await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/`)
    await p.waitForFunction(() => window.__bastions)
    await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
    await p.click(`#choices .choice[data-faction="${el}"]`)
    await p.click('.ebq-start')
    await p.evaluate(() => window.__bastions.skipIntro())
    const frames = (n) => p.evaluate((n) => new Promise((res) => { let i = 0; const f = () => { if (++i >= n) res(); else requestAnimationFrame(f) }; requestAnimationFrame(f) }), n)
    await frames(10)
    await p.evaluate(() => window.__bastions.freezeSim(true))
    await p.addStyleTag({ content: '#hud, #touch, .ebc-feed, .ebm-radar, #eb-fps { visibility: hidden !important }' })
    const B = (fn, a) => p.evaluate(fn, a)
    const sim = (t) => B((t) => window.__bastions.advanceSim(t), t)
    const snap = async (name) => {
      await frames(3)
      if (process.env.DEBUG) console.log(el, name, JSON.stringify(await B(() => window.__bastions.artInfo())))
      await p.screenshot({ path: `shots/art-${label}-${el}-${name}.png` })
    }
    // a spot near the nearest foe, so the Art has someone to hit
    const foe = await B(() => window.__bastions.nearestFoe())
    const pl = (await B(() => window.__bastions.bendInfo())).player
    const tx = foe ? foe.x : pl.x * 0.45, tz = foe ? foe.z : pl.z * 0.45
    const yaw = Math.atan2(-tx, -tz)
    const s = { x: tx - Math.sin(yaw) * 3, z: tz - Math.cos(yaw) * 3, yaw }
    await B((s) => { window.__bastions.warp(s.x, s.z); window.__bastions.hold({ yaw: s.yaw }) }, s)
    await sim(0.3)
    await B(() => { window.__bastions.act('art'); window.__bastions.advanceSim(1 / 30) })
    await sim(0.12)
    await snap('a-windup')
    await sim(0.33)
    await snap('b-hit')
    await sim(0.3)
    await snap('c-after')
    await sim(0.6)
    await snap('d-back')
    await p.close()
  }
  console.log(JSON.stringify({ label, errors }))
  await b.close()
})()
