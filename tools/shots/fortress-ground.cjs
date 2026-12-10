// usage: node fortress-ground.cjs [outDir] [spots] -- MASTER_PLAN 10.2 pictures of the Hollow Citadel's ground (the
// trenches, the moat, the inner ward's rock and ramp road, the valley's cliffs), before the castle is drawn (10.4).
// Uses the hook fortressPreview(). QUALITY (default high), PORT (default 47322).
const { chromium } = require('playwright')
const out = process.argv[2] || '/tmp'
const SPOTS = {
  trench: [[-40, 3.2, -162], [-30, -1, -150]],
  crossing: [[8, 3, -166], [0, -0.5, -148]],
  zigzag: [[-50, 4, -112], [-20, -1, -94]],
  moat: [[30, 4, 12], [10, -1, 28]],
  ramp: [[24, 9, 86], [0, 4, 112]],
  rock: [[60, 12, 100], [0, 6, 160]],
  cliffs: [[120, 6, 20], [190, 15, 80]],
  valley: [[0, 14, -232], [0, 0, 60]],
}
const want = (process.argv[3] || Object.keys(SPOTS).join(',')).split(',')
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } })
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()) })
  await p.addInitScript((q) => {
    try {
      localStorage.setItem('eb_tutorial_seen', '1')
      localStorage.setItem('eb_settings', JSON.stringify({ quality: q, damageNumbers: false }))
    } catch {}
  }, process.env.QUALITY || 'high')
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47322}/`, { timeout: 180000 })
  await p.waitForFunction(() => window.__bastions, null, { timeout: 180000 })
  console.log('map', await p.evaluate(() => window.__bastions.fortressPreview('fire')))
  await p.evaluate(() => window.__bastions.skipIntro())
  await p.evaluate(() => { window.__bastions.clearFoes && window.__bastions.clearFoes(); window.__bastions.freezeSim(true) })
  const frames = (n) => p.evaluate((n) => new Promise((res) => { let i = 0; const f = () => { if (++i >= n) res(); else requestAnimationFrame(f) }; requestAnimationFrame(f) }), n)
  // let the full-size ground paint finish (it paints in slices between frames)
  await frames(240)
  await p.addStyleTag({ content: '#hud, #touch, .ebc-feed, .ebm-radar, #eb-fps, #ebx-brief { visibility: hidden !important }' })
  for (const name of want) {
    const [from, to] = SPOTS[name]
    await p.evaluate((a) => { window.__bastions.warp(a[0][0], a[0][2]); window.__bastions.pinCamera(a[0], a[1]) }, [from, to])
    await frames(10)
    await p.screenshot({ path: `${out}/10.2-${name}.png` })
  }
  console.log('errors', errors.length, errors.slice(0, 6))
  await b.close()
})()
