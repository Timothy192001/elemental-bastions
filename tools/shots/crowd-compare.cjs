// usage: node tools/shots/crowd-compare.cjs [element]  -- MASTER_PLAN 8.3: the same soldiers drawn as full captains
// (top) and by the crowd (bottom), at 6 to 40 m, to check the crowd soldier looks the same. Writes
// shots/crowd-<element>-full.png and -crowd.png (844x390, the phone size).
const { chromium } = require('playwright')
const el = process.argv[2] || 'fire'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 844, height: 390 }, deviceScaleFactor: Number(process.env.DPR || 1) })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.addInitScript((q) => { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: q })) }, process.env.Q || 'medium')
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/`)
  await p.waitForFunction(() => window.__bastions)
  await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
  await p.click(`#choices .choice[data-faction="${el}"]`, { timeout: 180000 })
  await p.click('.ebq-start', { timeout: 180000 })
  await p.evaluate(() => { window.__bastions.skipIntro(); window.__bastions.freezeSim(true) })
  await p.evaluate(() => window.__bastions.army(8))
  for (let i = 0; i < 120; i++) {
    const c = await p.evaluate(() => window.__bastions.crowdInfo())
    if (c.baked.length === 4) break
    await p.waitForTimeout(500)
  }
  // a line of soldiers off to the side of the field, facing the camera, at 6..40 m
  const x0 = Number(process.env.X || 0), z0 = Number(process.env.Z || -40)
  const dists = [6, 9, 13, 18, 25, 32, 40]
  const spots = dists.map((d, i) => [x0 + (i % 2 ? 1.6 : -1.6), z0 + d, Math.PI])
  await p.evaluate(([el, s]) => window.__bastions.placeBots(el, s), [el, spots])
  await p.evaluate(([x, z]) => { window.__bastions.warp(x + 30, z - 30); window.__bastions.pinCamera([x, 1.7, z - 2], [x, 1.2, z + 20]) }, [x0, z0])
  for (const [name, n] of [['full', 99], ['crowd', 0]]) {
    await p.evaluate((n) => window.__bastions.fullCaptains(n), n)
    for (let i = 0; i < 40; i++) {
      await p.evaluate(() => window.__bastions.frameCost(1, false))
      await p.waitForTimeout(150)
    }
    await p.screenshot({ path: `shots/crowd-${el}-${name}.png` })
  }
  console.log(JSON.stringify({ el, errors, crowd: await p.evaluate(() => window.__bastions.crowdInfo()) }))
  await b.close()
})()
