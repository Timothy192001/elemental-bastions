// usage: node plain.cjs <label> [spots]  -- MASTER_PLAN 8.8 pictures of the Ruined Plain: ruins up close,
// the plain from a fighter's height and the great earth city on the horizon. Saves shots/plain-<label>-<n>.png.
// QUALITY=low|medium|high (default high).
const { chromium } = require('playwright')
const label = process.argv[2] || 'x'
const SPOTS = {
  // name: [camera from, camera to]
  // ruins on the two-sided layout (cities at ±56, ±82)
  hall: [[-14, 5, -4], [-28.5, 1, 6.3]],
  house: [[30, 3.2, -11], [20.6, 0.8, -2.7]],
  gate: [[103, 3.5, 37], [114.5, 1.2, 48.6]],
  tower: [[14, 4, -41], [3.5, 1.5, -31.1]],
  wall: [[66, 3.5, -25], [76.4, 1, -13.4]],
  plain: [[-30, 3.2, -60], [10, 2, 20]],
  north: [[0, 4, -40], [0, 30, 300]],
  city: [[10, 6, 60], [0, 40, 390]],
  air: [[0, 110, -200], [0, 0, 20]],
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
      localStorage.setItem('eb_match', JSON.stringify({ map: 'ruined-plain' }))
    } catch {}
  }, process.env.QUALITY || 'high')
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47322}/`, { timeout: 180000 })
  await p.waitForFunction(() => window.__bastions, null, { timeout: 180000 })
  await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
  await p.click('#choices .choice[data-faction="earth"]', { timeout: 180000 })
  const t0 = Date.now()
  await p.click('.ebq-start', { timeout: 600000 })
  await p.evaluate(() => window.__bastions.skipIntro())
  console.log('start ms', Date.now() - t0, JSON.stringify(await p.evaluate(() => window.__bastions.mapInfo())))
  const frames = (n) => p.evaluate((n) => new Promise((res) => { let i = 0; const f = () => { if (++i >= n) res(); else requestAnimationFrame(f) }; requestAnimationFrame(f) }), n)
  await p.evaluate(() => window.__bastions.freezeSim(true))
  await p.addStyleTag({ content: '#hud, #touch, .ebc-feed, .ebm-radar, #eb-fps { visibility: hidden !important }' })
  for (const name of want) {
    const [from, to] = SPOTS[name]
    await p.evaluate((a) => { window.__bastions.warp(a[1][0], a[1][2] - 6); window.__bastions.pinCamera(a[0], a[1]) }, [from, to])
    await frames(12)
    await p.screenshot({ path: `shots/plain-${label}-${name}.png` })
  }
  console.log('errors', errors.length, errors.slice(0, 6))
  await b.close()
})()
