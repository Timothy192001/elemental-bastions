// usage: node legion-bench.cjs -- MASTER_PLAN 9.4: the phone cost of the Hollow Legion at 40 / 60 / 100 alive
// (Last Stand wave 10 with the alive cap set by the test hook; Low quality, 844x390, lodScale(2)).
const { chromium } = require('playwright')
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  const p = await b.newPage({ viewport: { width: 844, height: 390 } })
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  await p.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', damageNumbers: false }))
    localStorage.setItem('eb_match', JSON.stringify({ map: 'ruined-plain', mode: 'stand' }))
  })
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47322}/`, { timeout: 180000 })
  await p.waitForFunction(() => window.__bastions && window.__bastions.warmed(), null, { timeout: 600000, polling: 1000 })
  await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
  await p.click('#choices .choice[data-faction="fire"]', { timeout: 180000 })
  await p.click('.ebq-start', { timeout: 600000 })
  await p.evaluate(() => window.__bastions.skipIntro())
  await p.evaluate(() => window.__bastions.lodScale(2))
  for (const n of [40, 60, 100]) {
    await p.evaluate((n) => window.__bastions.standWave(10, n), n)
    let foes = 0
    for (let i = 0; i < 40 && foes < n; i++) {
      await p.evaluate(() => { window.__bastions.setHealth(1); window.__bastions.advanceSim(1) })
      foes = await p.evaluate(() => Object.values(window.__bastions.standInfo().legion).reduce((a, b) => a + b, 0))
    }
    await p.evaluate(() => window.__bastions.frameCost(5))
    const c = await p.evaluate(() => window.__bastions.frameCost(20))
    console.log(`foes ${foes}`, JSON.stringify({ sim: c.sim, visuals: c.visuals, render: c.render, calls: c.calls, tris: c.tris, alive: c.alive, rigged: c.rigged }))
    await p.evaluate(() => window.__bastions.clearFoes())
  }
  console.log('errors', errors.length, errors.slice(0, 5))
  await b.close()
})()
