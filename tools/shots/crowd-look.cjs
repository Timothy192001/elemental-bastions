// usage: node crowd-look.cjs  -- the same soldiers at full detail, then forced to the crowd level, close and far
const { chromium } = require('playwright')
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 640, height: 400 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await p.addInitScript(() => { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' })) })
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/`)
  await p.waitForFunction(() => window.__bastions)
  await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
  await p.click('#choices .choice[data-faction="fire"]'); await p.click('.ebq-start')
  await p.evaluate(() => window.__bastions.skipIntro())
  const frames = (k) => p.evaluate((k) => new Promise((res) => { let i = 0; const f = () => { if (++i >= k) res(); else requestAnimationFrame(f) }; requestAnimationFrame(f) }), k)
  await frames(10)
  await p.evaluate(() => window.__bastions.crowd(8))
  await frames(20); await p.waitForFunction(() => window.__bastions.warmed(), null, { timeout: 120000 }).catch(() => {}); await frames(10)
  await p.evaluate(() => window.__bastions.advanceSim(1.5))
  const foe = await p.evaluate(() => { const s = window.__bastions.snapshot().soldiers.filter((s) => s.alive && s.faction === 'fire'); return s[1] || s[0] })
  await p.evaluate(() => window.__bastions.freezeSim?.(true))
  for (const [name, d] of [['near', 4.5], ['far', +(process.env.FAR || 28)]]) {
    await p.evaluate(([x, z, d]) => window.__bastions.pinCamera([x + d * 0.7, 1.6 + d * (d > 10 ? 0.35 : 0.12), z + d * 0.7], [x, 1.0, z]), [foe.x, foe.z, d])
    for (const lvl of [0, 4]) {
      await p.evaluate((l) => window.__bastions.forceLod(l), lvl)
      await frames(6)
      await p.screenshot({ path: `shots/crowd-look-${name}-${lvl}.png` })
    }
  }
  console.log(JSON.stringify({ foe, errors, info: await p.evaluate(() => window.__bastions.perfInfo().captainCalls) }))
  await b.close()
})()
