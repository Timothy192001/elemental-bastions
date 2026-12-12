// usage: node tools/shots/army.cjs <label> [sizes] [quality]   -- MASTER_PLAN 8.3: frame cost with N bots a team.
// For each size: a fresh Siege match, every team filled to N (`army` hook), the models loaded, 2 s of fight
// played, then `frameCost` (ms per frame for the sim, the visuals (animation) and the render; draw calls and
// triangles). The software renderer here is far slower than a phone's GPU, so read render ms as relative and
// draw calls / triangles as the GPU load. Optional picture: shots/army-<label>-<size>.png.
const { chromium } = require('playwright')
const label = process.argv[2] || 'x'
const sizes = (process.argv[3] || '5,25,50,100').split(',').map(Number)
const quality = process.argv[4] || 'low'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const rows = []
  const errors = []
  for (const n of sizes) {
    const p = await b.newPage({ viewport: { width: 844, height: 390 } })
    p.on('pageerror', (e) => errors.push(n + ' ' + e.message))
    await p.addInitScript((q) => { try { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: q })) } catch {} }, quality)
    await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/`)
    await p.waitForFunction(() => window.__bastions)
    await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
    await p.click('#choices .choice[data-faction="fire"]', { timeout: 180000 })
    await p.click('.ebq-start', { timeout: 180000 })
    await p.evaluate(() => window.__bastions.skipIntro())
    await p.evaluate(() => window.__bastions.freezeSim(true))
    const t0 = Date.now()
    await p.evaluate((n) => window.__bastions.army(n), n)
    // wait for every model to load
    // (8.3: the crowd baked for all four elements, and the lent captains loaded: no change for 3 polls)
    let same = 0, last = -1
    for (let i = 0; i < 240; i++) {
      const c = await p.evaluate(() => window.__bastions.frameCost(1))
      const done = c.crowd ? c.crowd.baked.length === 4 && c.making === 0 : c.rigged >= c.alive - 1
      same = done && c.rigged === last ? same + 1 : 0
      last = c.rigged
      if (same >= 3) break
      await p.waitForTimeout(500)
    }
    const loadS = (Date.now() - t0) / 1000
    await p.evaluate(() => window.__bastions.advanceSim(2))
    const c = await p.evaluate(() => window.__bastions.frameCost(20))
    const mem = await p.evaluate(() => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null))
    rows.push({ perTeam: n, ...c, loadS: +loadS.toFixed(1), heapMB: mem })
    console.log(JSON.stringify(rows[rows.length - 1]))
    if (process.env.SHOT) await p.screenshot({ path: `shots/army-${label}-${n}.png` })
    await p.close()
  }
  console.log(JSON.stringify({ label, quality, errors }))
  await b.close()
})()
