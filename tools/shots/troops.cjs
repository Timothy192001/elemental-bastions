// Dev-only (MASTER_PLAN 5.3): runs a match headless and logs squads, flanks, post holders and tower shots.
// node troops.cjs [siege|conquest] [ffa|duo]
const { chromium } = require('playwright')
;(async () => {
  const mode = process.argv[2] || 'siege'
  const teams = process.argv[3] || 'ffa'
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 844, height: 390 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await p.addInitScript(() => { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' })) })
  await p.goto('http://127.0.0.1:47321/')
  await p.waitForFunction(() => window.__bastions)
  await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
  await p.click('#choices .choice[data-faction="water"]')
  await p.click(`.ebq-opt[data-key="mode:${mode}"]`)
  await p.click(`.ebq-opt[data-key="teams:${teams}"]`)
  await p.click('.ebq-start')
  await p.evaluate(() => window.__bastions.skipIntro())
  const tot = { squads: 0, flanking: 0, inFormation: 0, holding: 0, windups: 0, lobs: 0, bolts: 0, marks: 0, n: 0 }
  const secs = +(process.argv[4] || 120)
  for (let k = 0; k < secs; k++) {
    const r = await p.evaluate(() => {
      for (let i = 0; i < 20; i++) window.__bastions.advanceSim(0.05)
      const t = window.__bastions.troops()
      const s = window.__bastions.snapshot()
      return { t, phase: s.phase ?? s.state, cores: s.cores }
    })
    const t = r.t
    tot.squads += t.squads; tot.flanking += t.flanking; tot.inFormation += t.inFormation; tot.holding += t.holding
    tot.windups += t.towers.filter((w) => w.phase === 'windup').length
    tot.lobs += t.shots.filter((s) => s.lob).length; tot.bolts += t.shots.filter((s) => !s.lob).length
    tot.marks += t.marks; tot.n++
    if (k % 60 === 0) console.log(`t=${k}`, JSON.stringify(t.why), 'squads', t.squads, 'flank', t.flanking, 'inForm', t.inFormation, 'hold', t.holding, 'towers', t.towers.length, 'shots', t.shots.length, 'marks', t.marks, r.phase)
  }
  const avg = Object.fromEntries(Object.entries(tot).filter(([k]) => k !== 'n').map(([k, v]) => [k, +(v / tot.n).toFixed(2)]))
  console.log('average per second', JSON.stringify(avg))
  console.log('cores', JSON.stringify(await p.evaluate(() => window.__bastions.snapshot().cores)))
  console.log('errors', errors.slice(0, 5))
  await b.close()
})()
