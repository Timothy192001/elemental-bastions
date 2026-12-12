// usage: node tools/shots/battle.cjs <armySize> [seconds] [mode]   (TEAMS=ffa|duo|solo; 5 = Standard)  -- MASTER_PLAN 8.3: a real match with the
// "Army size" setup (5 / 25 / 50 / 100 a team), played for `seconds` of game time. Prints, every 10 s, the
// fighters alive, crowd / full counts and the sim ms per game second; pictures (SHOT=1) from the player's
// camera and from above the middle of the field: shots/battle-<size>-<t>.png and -air-<t>.png.
const { chromium } = require('playwright')
const size = Number(process.argv[2] || 100)
const secs = Number(process.argv[3] || 60)
const mode = process.argv[4] || 'siege'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 844, height: 390 }, deviceScaleFactor: Number(process.env.DPR || 1) })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.addInitScript(([size, mode, q, process_teams]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    localStorage.setItem('eb_match', JSON.stringify({ mode, teams: process_teams, army: size === 5 ? 'standard' : size }))
  }, [size, mode, process.env.Q || 'medium', process.env.TEAMS || 'ffa'])
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/`)
  await p.waitForFunction(() => window.__bastions)
  await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
  await p.click('#choices .choice[data-faction="fire"]', { timeout: 180000 })
  await p.click('.ebq-start', { timeout: 180000 })
  await p.evaluate(() => { window.__bastions.skipIntro(); window.__bastions.freezeSim(true) })
  for (let i = 0; i < 200; i++) {
    const c = await p.evaluate(() => window.__bastions.crowdInfo())
    if (c.baked.length === 4) break
    await p.waitForTimeout(500)
  }
  for (let t = 0; t <= secs; t += 10) {
    if (t > 0) {
      // timed inside the page: between evaluate calls the page also draws its own frames
      let ms = 0
      for (let k = 0; k < 10; k++) {
        ms += await p.evaluate(() => { const t0 = performance.now(); window.__bastions.advanceSim(1); return performance.now() - t0 })
        await p.evaluate(() => window.__bastions.frameCost(1, false))
      }
      var simMs = +(ms / 10).toFixed(1)
    }
    const c = await p.evaluate(() => window.__bastions.frameCost(5, false))
    const snap = await p.evaluate(() => { const s = window.__bastions.snapshot(); return { state: s.state, player: s.player && { hp: s.player.hp, alive: s.player.alive } } })
    console.log(JSON.stringify({ t, simMsPerGameSecond: simMs ?? 0, simMsPerTick: +((simMs ?? 0) / 30).toFixed(2), alive: c.alive, full: c.rigged, crowd: c.crowd.drawn, near: c.crowd.near, far: c.crowd.far, calls: c.calls, tris: c.tris, render: c.render, state: snap.state }))
    if (process.env.SHOT && (t === 0 || t % 20 === 0)) {
      await p.screenshot({ path: `shots/battle-${size}-${t}.png` })
      await p.evaluate(() => window.__bastions.pinCamera([0, 70, -95], [0, 0, 20]))
      await p.evaluate(() => window.__bastions.frameCost(2, false))
      await p.screenshot({ path: `shots/battle-${size}-air-${t}.png` })
      await p.evaluate(() => window.__bastions.pinCamera(null))
      await p.evaluate(() => window.__bastions.frameCost(1, false))
    }
  }
  // the fight itself (CLASH=1): from just behind the busiest meeting of armies, at the player's eye height
  if (process.env.CLASH) {
    const c = await p.evaluate(() => window.__bastions.clash())
    console.log(JSON.stringify({ clash: c }))
    if (c.n > 0) {
      const d = Math.hypot(c.x, c.z) || 1
      const ux = -c.x / d, uz = -c.z / d // toward the middle of the field
      for (const [name, back, up] of [['eye', 14, 3.2], ['high', 30, 16]]) {
        await p.evaluate(([f, t]) => window.__bastions.pinCamera(f, t), [[c.x - ux * back, up, c.z - uz * back], [c.x + ux * 4, 1, c.z + uz * 4]])
        await p.evaluate(() => window.__bastions.frameCost(3, false))
        await p.screenshot({ path: `shots/battle-${size}-clash-${name}.png` })
      }
    }
  }
  console.log(JSON.stringify({ size, errors }))
  await b.close()
})()
