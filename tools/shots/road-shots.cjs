// usage: node road-shots.cjs [outDir] -- Fortress Siege 10.16: pictures of the Long Road, the five small bases up the
// valley before the citadel, from fixed cameras (pinCamera), plus the ground's levels and a frame's cost at each.
// QUALITY (default high), PORT (default 47322), W / H (default 1280 x 720).
const { chromium } = require('playwright')
const out = process.argv[2] || '/tmp'
// [from, to] per picture; the valley floor is about y 0 the whole way
const SPOTS = {
  'camp-up-the-valley': [[0, 22, -800], [30, 0, -640]],
  'border-tower': [[-30, 16, -722], [40, 4, -676]],
  'ford-stockade': [[20, 14, -640], [60, 2, -578]],
  'hill-forts': [[-30, 26, -530], [-30, 4, -455]],
  'walled-village': [[-80, 24, -440], [-45, -1, -380]],
  'vanguard-camp': [[-40, 20, -350], [10, 0, -292]],
  'citadel-from-the-road': [[0, 26, -270], [0, 8, -120]],
  'whole-road-from-the-air': [[0, 220, -880], [0, 0, -420]],
}
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  const p = await b.newPage({ viewport: { width: Number(process.env.W || 1280), height: Number(process.env.H || 720) } })
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()) })
  await p.addInitScript((q) => {
    try {
      localStorage.setItem('eb_tutorial_seen', '1')
      localStorage.setItem('eb_settings', JSON.stringify({ quality: q, damageNumbers: false }))
    } catch {}
  }, process.env.QUALITY || 'high')
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47322}/`, { timeout: 180000 })
  await p.waitForFunction(() => window.__bastions, null, { timeout: 180000 })
  const H = (name, ...a) => p.evaluate(([n, a]) => window.__bastions[n](...a), [name, a])
  const frames = (n) => p.evaluate((n) => new Promise((res) => { let i = 0; const f = () => { if (++i >= n) res(); else requestAnimationFrame(f) }; requestAnimationFrame(f) }), n)
  const t0 = Date.now()
  console.log('map', await H('fortressPreview', 'fire'), 'start ms', Date.now() - t0)
  await H('skipIntro')
  await H('advanceSim', 0.5)
  await H('stillFoes', 9999)
  for (const [name, [from, to]] of Object.entries(SPOTS)) {
    // the ground's levels follow the player, so stand them under the camera
    await H('warp', from[0], from[2])
    await H('pinCamera', from, to)
    await frames(8)
    const g = await H('groundInfo')
    console.log(`${name}: levels ${g.levels.join('/')} tris ${g.triangles} waiting ${g.waiting}`)
    await p.screenshot({ path: `${out}/10.16-${name}.png` })
  }
  await H('pinCamera', null)
  const cost = await p.evaluate(() => window.__bastions.frameCost?.(20, false))
  console.log('frame cost', JSON.stringify(cost))
  console.log(errors.length ? errors.slice(0, 10).join('\n') : '0 errors')
  await b.close()
})()
