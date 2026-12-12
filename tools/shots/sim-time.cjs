// usage: node tools/shots/sim-time.cjs   (dev server on 47321) — sim ms per 10 s of game time, a Siege match on Low.
const { chromium } = require('playwright')
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 640, height: 360 } })
  await p.addInitScript(() => { try { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' })) } catch {} })
  await p.goto('http://127.0.0.1:47321/')
  await p.waitForFunction(() => window.__bastions)
  await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
  await p.click('#choices .choice[data-faction="earth"]', { timeout: 180000 })
  await p.click('.ebq-start', { timeout: 180000 })
  await p.evaluate(() => window.__bastions.skipIntro())
  const runs = await p.evaluate(() => {
    window.__bastions.advanceSim(10)
    const out = []
    for (let i = 0; i < 5; i++) {
      const t0 = performance.now()
      window.__bastions.advanceSim(10)
      out.push(Math.round(performance.now() - t0))
    }
    return out
  })
  console.log('sim ms per 10 s:', runs.join(' '))
  await b.close()
})()
