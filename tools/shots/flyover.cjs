// usage: node flyover.cjs [outDir] -- Fortress Siege 10.12: the intro flyover up the Long Road, a picture every
// `EVERY` frames (default 40) until play starts, then the line call and the end screen's record line by the hook.
// PORT (default 47322), QUALITY (default high).
const { chromium } = require('playwright')
const out = process.argv[2] || '/tmp'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } })
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()) })
  await p.addInitScript((q) => {
    try {
      localStorage.setItem('eb_tutorial_seen', '1')
      localStorage.setItem('eb_settings', JSON.stringify({ quality: q, damageNumbers: false, reduceMotion: false }))
    } catch {}
  }, process.env.QUALITY || 'high')
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47322}/`, { timeout: 180000 })
  await p.waitForFunction(() => window.__bastions, null, { timeout: 180000 })
  const H = (name, ...a) => p.evaluate(([n, a]) => window.__bastions[n](...a), [name, a])
  const frames = (n) => p.evaluate((n) => new Promise((res) => { let i = 0; const f = () => { if (++i >= n) res(); else requestAnimationFrame(f) }; requestAnimationFrame(f) }), n)
  await H('fortressPreview', 'fire')
  const every = Number(process.env.EVERY || 40)
  for (let k = 0; k < 20; k++) {
    const phase = await p.evaluate(() => document.body.dataset.state)
    console.log('shot', k, phase)
    await p.screenshot({ path: `${out}/10.12-fly-${String(k).padStart(2, '0')}.png` })
    if (phase !== 'intro') break
    await frames(every)
  }
  await H('assaultLineTo', 1)
  await H('advanceSim', 0.5)
  await frames(3)
  await p.screenshot({ path: `${out}/10.12-call.png` })
  console.log(errors.length ? errors.slice(0, 10).join('\n') : '0 errors')
  await b.close()
})()
