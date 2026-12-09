// usage: node plain-play.cjs [map] -- plays 30 s of game time on a map (default ruined-plain) and prints the
// sim cost, fighters, conquest state and draw info; then shoots the first map from the air for a look-alike check.
const { chromium } = require('playwright')
const map = process.argv[2] || 'ruined-plain'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } })
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()) })
  await p.addInitScript((m) => {
    try {
      localStorage.setItem('eb_tutorial_seen', '1')
      localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium', damageNumbers: false }))
      localStorage.setItem('eb_match', JSON.stringify({ map: m, mode: 'conquest' }))
    } catch {}
  }, map)
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47322}/`, { timeout: 180000 })
  await p.waitForFunction(() => window.__bastions, null, { timeout: 180000 })
  await p.click('#choices .choice[data-faction="earth"]', { timeout: 180000 })
  await p.click('.ebq-start', { timeout: 600000 })
  await p.evaluate(() => window.__bastions.skipIntro())
  const t0 = Date.now()
  await p.evaluate(() => window.__bastions.advanceSim(30))
  console.log('sim ms for 30 s', Date.now() - t0)
  const s = await p.evaluate(() => {
    const h = window.__bastions
    const snap = h.snapshot()
    return { mode: snap.mode, fighters: (snap.units || snap.fighters || []).length, player: snap.player && { x: snap.player.x, z: snap.player.z, hp: snap.player.hp }, conquest: h.conquest && h.conquest(), draw: h.drawInfo && h.drawInfo(), map: h.mapInfo() }
  })
  console.log(JSON.stringify(s).slice(0, 1500))
  console.log('errors', errors.length, errors.slice(0, 6))
  await b.close()
})()
