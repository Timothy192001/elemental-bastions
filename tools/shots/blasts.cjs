// usage: node blasts.cjs [label] -- the element blasts (impact-visuals.ts, Tim 13 Dec) side by side: all four set off in
// a row in front of a fixed camera on the dev server, pictures at T times (default 0.08,0.25,0.5 s). Saves
// shots/blasts-<label>-<n>.png. PORT (47321), SIZE (1.4), QUALITY (high), WARM_MS.
const { chromium } = require('playwright')
const label = process.argv[2] || 'x'
const T = (process.env.T || '0.08,0.25,0.5').split(',').map(Number)
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 1100, height: 520 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.addInitScript((q) => { try { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: q, damageNumbers: false })) } catch {} }, process.env.QUALITY || 'high')
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/`, { timeout: 180000 })
  await p.waitForFunction(() => window.__bastions && window.__bastions.warmed(), null, { timeout: Number(process.env.WARM_MS || 900000) })
  await p.waitForFunction(() => window.__bastions.menuSide('earth'), null, { timeout: 180000, polling: 200 })
  await p.click('.ebq-start', { timeout: 180000 })
  await p.evaluate(() => window.__bastions.skipIntro())
  await p.addStyleTag({ content: '#hud, #touch, #eb-fps, #topbar, #vitals { visibility: hidden !important }' })
  const frames = (n) => p.evaluate((n) => new Promise((res) => { let i = 0; const f = () => { if (++i >= n) res(); else requestAnimationFrame(f) }; requestAnimationFrame(f) }), n)
  await p.evaluate(() => { window.__bastions.clearFoes?.(); window.__bastions.stillFoes(60); window.__bastions.advanceSim(0.5) })
  // the open field by the Crossroads Shrine
  await p.evaluate(() => { window.__bastions.warp(-14, -26); window.__bastions.advanceSim(0.3) })
  const x0 = -14, z0 = -10
  const g = await p.evaluate(async (a) => (await import('/src/game/terrain.ts')).heightAt(a.x0, a.z0), { x0, z0 })
  await p.evaluate((a) => window.__bastions.pinCamera([a.x0, a.g + 5, a.z0 - 22], [a.x0, a.g + 3, a.z0]), { x0, z0, g })
  await p.evaluate(async (a) => {
    const m = await import('/src/game/impact-visuals.ts')
    const els = (a.els || 'fire,water,earth,air').split(',')
    els.forEach((el, i) => m.blast(el, a.x0 + (i - (els.length - 1) / 2) * 9, a.g + 1.2, a.z0, Number(a.size)))
  }, { x0, z0, g, size: process.env.SIZE || 1.4, els: process.env.ELS })
  let t = 0
  for (let i = 0; i < T.length; i++) {
    await p.evaluate((d) => window.__bastions.advanceSim(d), Math.max(1 / 60, T[i] - t))
    t = T[i]
    await frames(2)
    await p.screenshot({ path: `shots/blasts-${label}-${i + 1}.png` })
  }
  console.log(JSON.stringify({ label, errors }))
  await b.close()
})()
