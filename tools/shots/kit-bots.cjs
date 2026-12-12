// usage: node kit-bots.cjs <label> [seconds] [army]   -- 8.9 follow-up: bots using the skill button (walls,
// control moves, utilities) in a real match left to run. Prints, every 10 s, how many skill moves bots used,
// what the kit made, how many were up at once, and the sim time; then page errors.
const { chromium } = require('playwright')
const label = process.argv[2] || 'x'
const secs = +(process.argv[3] || 60)
const army = process.argv[4] || 'standard'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  const p = await b.newPage({ viewport: { width: 640, height: 400 } })
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()) })
  await p.addInitScript((army) => { try { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_match', JSON.stringify({ army })) } catch {} }, army)
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/`, { timeout: 180000 })
  await p.waitForFunction(() => window.__bastions, null, { timeout: 180000 })
  await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
  await p.click('#choices .choice[data-faction="fire"]', { timeout: 180000 })
  await p.click('.ebq-start', { timeout: 180000 })
  await p.evaluate(() => window.__bastions.skipIntro())
  await p.evaluate(() => window.__bastions.freezeSim(true))
  let maxLive = 0
  for (let t = 0; t < secs; t += 10) {
    const r = await p.evaluate(() => {
      const h = window.__bastions
      let live = 0
      const t0 = performance.now()
      for (let i = 0; i < 20; i++) {
        h.setHealth(1) // the player stands in the field; keep them up so the match runs
        h.advanceSim(0.5)
        live = Math.max(live, h.kitInfo().live)
      }
      const k = h.kitInfo()
      return { ms: performance.now() - t0, live, botKits: k.botKits, techs: h.sigInfo().tech.bots, made: k.made, state: h.snapshot().state }
    })
    maxLive = Math.max(maxLive, r.live)
    console.log(`${t + 10}s sim ${r.ms.toFixed(0)} ms, bot skill moves ${r.botKits} (techniques ${r.techs}), live max ${r.live}, made ${JSON.stringify(r.made)} ${r.state}`)
  }
  console.log(JSON.stringify({ label, maxLive, errors }))
  await b.close()
})()
