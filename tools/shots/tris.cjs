// usage: node tris.cjs -- Fortress Siege 10.13: where a frame's triangles come from on the Long Road. Starts the
// road map, stands the player at each spot (SPOTS, default the border tower and the ford), and prints the hook's
// triInfo (triangles in view by scene part, shadow casters' share) and frameCost. PORT (default 47322), QUALITY
// (default high), TOUCH=1 an 844x390 touch phone, DEEP=1 one level further into each part.
const { chromium } = require('playwright')
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const touch = !!process.env.TOUCH
  const p = await b.newPage(touch ? { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 720 } })
  const errors = []
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  await p.addInitScript((q) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
  }, process.env.QUALITY || 'high')
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47322}/`, { timeout: 180000 })
  await p.waitForFunction(() => window.__bastions, null, { timeout: 180000 })
  const H = (name, ...a) => p.evaluate(([n, a]) => window.__bastions[n](...a), [name, a])
  const frames = (n) => p.evaluate((n) => new Promise((res) => { let i = 0; const f = () => { if (++i >= n) res(); else requestAnimationFrame(f) }; requestAnimationFrame(f) }), n)
  await H('fortressPreview', 'fire')
  await H('skipIntro')
  const spots = (process.env.SPOTS || 'border:40,-706;ford:30,-560').split(';').map((s) => { const [n, xz] = s.split(':'); const [x, z] = xz.split(',').map(Number); return { n, x, z } })
  for (const s of spots) {
    await H('warp', s.x, s.z)
    await H('advanceSim', 0.5)
    await frames(12)
    const cost = await p.evaluate(() => window.__bastions.frameCost(6, false))
    console.log(`== ${s.n} (${s.x}, ${s.z}) tris ${cost.tris} calls ${cost.calls} render ${cost.render} ms`)
    for (const [k, v] of await H('triInfo', !!process.env.DEEP)) console.log(`  ${k.padEnd(40)} ${String(v.tris).padStart(9)}  shadow ${String(v.shadow).padStart(9)}  meshes ${v.meshes}`)
  }
  console.log(errors.length ? errors.slice(0, 5).join('\n') : '0 errors')
  await b.close()
})()
