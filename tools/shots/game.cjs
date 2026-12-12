// usage: node game.cjs <label>   -- smoke test + busy-fight timing + close-up screenshots
const { chromium } = require('playwright')
const label = process.argv[2] || 'x'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } })
  const errors = []
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()) })
  await p.addInitScript(() => { try { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' })) } catch {} })
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/`)
  await p.waitForFunction(() => window.__bastions)
  await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
  await p.click('#choices .choice[data-faction="fire"]')
  await p.click('.ebq-start')
  await p.evaluate(() => window.__bastions.skipIntro())
  const frames = (n) => p.evaluate((n) => new Promise((res) => { let i = 0; const t0 = performance.now(); const f = () => { if (++i >= n) res(performance.now() - t0); else requestAnimationFrame(f) }; requestAnimationFrame(f) }), n)
  await frames(30)
  // send everyone to fight for a while (sim only, fast)
  await p.evaluate(() => window.__bastions.advanceSim(70))
  // time the sim step (bots + captain animators), 10 s at 30 Hz
  const sims = []; for (let r = 0; r < 3; r++) sims.push(await p.evaluate(() => { const t0 = performance.now(); window.__bastions.advanceSim(10); return performance.now() - t0 })); const sim = sims.sort((a, b) => a - b)[1]
  const ms = await frames(120)
  const snap = await p.evaluate(() => window.__bastions.snapshot())
  const alive = snap.soldiers.filter(s => s.alive).length
  // close-up of the player captain in a kamae, then holding block
  await p.evaluate(() => { window.__bastions.camClose(1.6, 0.08) })
  await frames(40)
  await p.screenshot({ path: `shots/game-${label}-idle.png` })
  await p.evaluate(() => window.__bastions.hold({ block: true }))
  await frames(40)
  await p.screenshot({ path: `shots/game-${label}-block.png` })
  await p.evaluate(() => window.__bastions.hold({ attack: true }))
  await frames(8)
  await p.screenshot({ path: `shots/game-${label}-attack.png` })
  await p.evaluate(() => window.__bastions.release())
  console.log(JSON.stringify({ label, simMsPer10s: Math.round(sim), msPerFrame: +(ms / 119).toFixed(1), aliveBots: alive, state: snap.state, errors }))
  await b.close()
})()
